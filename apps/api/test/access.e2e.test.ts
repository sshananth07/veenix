import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Controller, Get, Param, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ClsModule } from "nestjs-cls";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { AccessGuard } from "../src/auth/access.guard";
import { ErrorFilter } from "../src/common/error.filter";
import { Can, Platform } from "../src/common/decorators";
import { ctx } from "../src/common/context";
import { useJwksForTests } from "../src/auth/identity";
import { MembershipModel } from "../src/orgs/membership.model";
import { OrgModel } from "../src/orgs/org.model";
import { PlatformAuditModel } from "../src/platform/platform-audit.model";
import { UserModel } from "../src/users/user.model";
import { env } from "../src/config/env";
import { newId } from "./ctx";

@Controller()
class ProbeController {
  @Can("bom:write") @Get("probe") probe() { return { role: ctx().role }; }
  @Get("unguarded") unguarded() { return { ok: true }; }
}

@Controller("platform")
class PlatformProbeController {
  @Platform() @Get("probe") probe() { return { ok: true }; }
  @Platform() @Get("firms/:orgId/probe") firm(@Param("orgId") id: string) { return { id }; }
}

let app: INestApplication;
let token: (claims?: Record<string, unknown>) => Promise<string>;
const orgId = newId();

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  useJwksForTests(createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "t", alg: "EdDSA" }] }));
  token = (claims = {}) =>
    new SignJWT({ email: "pm@x.my", name: "PM", ev: true, mfa: true, sct: Date.now(), ...claims })
      .setProtectedHeader({ alg: "EdDSA", kid: "t" }).setSubject("sub-pm").setIssuer(env.AUTH_ISSUER).setAudience(env.AUTH_AUDIENCE).setExpirationTime("10m").sign(privateKey);

  const mod = await Test.createTestingModule({
    imports: [ClsModule.forRoot({ global: true, middleware: { mount: true } })],
    controllers: [ProbeController, PlatformProbeController],
    providers: [{ provide: APP_GUARD, useClass: AccessGuard }, { provide: APP_FILTER, useClass: ErrorFilter }],
  }).compile();
  app = mod.createNestApplication();
  await app.init();
});

describe("AccessGuard", () => {
  it("requires MFA", async () => {
    const res = await request(app.getHttpServer()).get("/probe").set("authorization", `Bearer ${await token({ mfa: false })}`).set("x-org-id", String(orgId));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("MFA_REQUIRED");
  });

  it("checks the membership on every request and applies the matrix", async () => {
    const auth = { authorization: `Bearer ${await token()}`, "x-org-id": String(orgId) };
    expect((await request(app.getHttpServer()).get("/probe").set(auth)).status).toBe(403); // not a member yet

    const user = await UserModel.findOne({ authSubject: "sub-pm" }).lean();
    await MembershipModel.create([{ orgId, userId: user!._id, role: "project_manager" }]);
    const ok = await request(app.getHttpServer()).get("/probe").set(auth);
    expect(ok.status).toBe(200);
    expect(ok.body.role).toBe("project_manager");

    await MembershipModel.updateOne({ orgId, userId: user!._id }, { status: "removed" });
    expect((await request(app.getHttpServer()).get("/probe").set(auth)).status).toBe(403);
  });

  it("refuses org routes that forgot @Can", async () => {
    const res = await request(app.getHttpServer()).get("/unguarded").set("authorization", `Bearer ${await token()}`).set("x-org-id", String(orgId));
    expect(res.status).toBe(500);
  });

  it("refuses members of a suspended or deleting firm with ORG_INACTIVE, and lets them back on reactivation", async () => {
    const firm = newId();
    const auth = { authorization: `Bearer ${await token({ email: "s@x.my" })}`, "x-org-id": String(firm) };
    await request(app.getHttpServer()).get("/probe").set(auth); // creates the user
    const user = await UserModel.findOne({ authSubject: "sub-pm" }).lean();
    await OrgModel.create({ _id: firm, companyName: "Paused Sdn Bhd", createdBy: user!._id, status: "suspended" });
    await MembershipModel.create([{ orgId: firm, userId: user!._id, role: "owner" }]);
    for (const status of ["suspended", "deleting"]) {
      await OrgModel.updateOne({ _id: firm }, { $set: { status } });
      const res = await request(app.getHttpServer()).get("/probe").set(auth);
      expect(res.status).toBe(403);
      expect(res.body.error).toMatchObject({ code: "ORG_INACTIVE", message: "This organization is suspended" });
    }
    await OrgModel.updateOne({ _id: firm }, { $set: { status: "active" } });
    expect((await request(app.getHttpServer()).get("/probe").set(auth)).status).toBe(200);
  });
});

describe("@Platform()", () => {
  const server = () => app.getHttpServer();

  it("refuses non-superadmins without writing an audit row", async () => {
    const res = await request(server()).get("/platform/probe").set("authorization", `Bearer ${await token()}`);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe("Platform administrators only");
    expect(await PlatformAuditModel.countDocuments()).toBe(0);
  });

  it("lets the superadmin in without a firm and audits every request", async () => {
    const auth = `Bearer ${await token()}`;
    await request(server()).get("/platform/probe").set("authorization", auth); // creates the user
    const user = await UserModel.findOneAndUpdate({ authSubject: "sub-pm" }, { $set: { platformRole: "superadmin" } }, { new: true }).lean();
    await PlatformAuditModel.deleteMany({});

    expect((await request(server()).get("/platform/probe").set("authorization", auth)).status).toBe(200);
    const firm = newId();
    expect((await request(server()).get(`/platform/firms/${firm}/probe`).set("authorization", auth)).status).toBe(200);
    await request(server()).get("/platform/firms/not-an-id/probe").set("authorization", auth);

    const rows = await PlatformAuditModel.find().sort({ at: 1 }).lean();
    expect(rows.map((r) => [r.method, r.path, r.orgId ? String(r.orgId) : null])).toEqual([
      ["GET", "/platform/probe", null],
      ["GET", `/platform/firms/${firm}/probe`, String(firm)],
      ["GET", "/platform/firms/not-an-id/probe", null],
    ]);
    expect(rows.every((r) => r.actorId.equals(user!._id))).toBe(true);
    await UserModel.updateOne({ _id: user!._id }, { $set: { platformRole: null } });
  });
});
