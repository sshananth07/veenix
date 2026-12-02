import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Controller, Get, Post, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ClsModule } from "nestjs-cls";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { AccessGuard } from "../src/auth/access.guard";
import { ErrorFilter } from "../src/common/error.filter";
import { Can } from "../src/common/decorators";
import { ctx } from "../src/common/context";
import { redis } from "../src/common/redis";
import { useJwksForTests } from "../src/auth/identity";
import { MembershipModel } from "../src/orgs/membership.model";
import { OrgModel } from "../src/orgs/org.model";
import { PlatformAuditModel } from "../src/platform/platform-audit.model";
import { PlatformViewAsController } from "../src/platform/view-as.controller";
import { UserModel } from "../src/users/user.model";
import { VendorModel } from "../src/vendors/vendor.model";
import { env } from "../src/config/env";
import { newId } from "./ctx";

@Controller()
class FirmProbe {
  @Can("project:read") @Get("probe") read() { const c = ctx(); return { role: c.role, scope: c.projectScope, readOnly: !!c.readOnly }; }
  @Can("vendor:write") @Post("probe") write() { return { wrote: true }; }
  // A GET that writes: the plugin must stop it even though the guard let a GET through.
  @Can("project:read") @Get("sneaky-write") async sneaky() { await VendorModel.create([{ name: "Should not exist" }]); return { wrote: true }; }
  @Can() @Post("live/ticket") ticket() { return { ticket: "t" }; }
}

let app: INestApplication;
let token: (sub: string, email: string) => Promise<string>;
const firm = newId(), other = newId(), mine = newId();
let operatorId: import("mongoose").Types.ObjectId;
const http = () => request(app.getHttpServer());
const as = async (sub: string, email: string, org: import("mongoose").Types.ObjectId) => ({ authorization: `Bearer ${await token(sub, email)}`, "x-org-id": String(org) });

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  useJwksForTests(createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "t", alg: "EdDSA" }] }));
  token = (sub, email) =>
    new SignJWT({ email, name: sub, ev: true, mfa: true, sct: Date.now() })
      .setProtectedHeader({ alg: "EdDSA", kid: "t" }).setSubject(sub).setIssuer(env.AUTH_ISSUER).setAudience(env.AUTH_AUDIENCE).setExpirationTime("10m").sign(privateKey);
  const mod = await Test.createTestingModule({
    imports: [ClsModule.forRoot({ global: true, middleware: { mount: true } })],
    controllers: [FirmProbe, PlatformViewAsController],
    providers: [{ provide: APP_GUARD, useClass: AccessGuard }, { provide: APP_FILTER, useClass: ErrorFilter }],
  }).compile();
  app = mod.createNestApplication();
  await app.init();

  await OrgModel.create([
    { _id: firm, companyName: "Viewed Reno", createdBy: newId() },
    { _id: other, companyName: "Other Reno", createdBy: newId() },
    { _id: mine, companyName: "Operator's Own Reno", createdBy: newId() },
  ]);
  // First request creates the user; then make them the operator, and a member of one firm only.
  await http().get("/probe").set(await as("sub-op", "op@veenix.my", firm));
  const op = await UserModel.findOneAndUpdate({ authSubject: "sub-op" }, { $set: { platformRole: "superadmin" } }, { new: true }).lean();
  operatorId = op!._id;
  await MembershipModel.create([{ orgId: mine, userId: operatorId, role: "owner" }]);
});

describe("read-only view-as", () => {
  it("starts a one-hour session, audited against the firm; unknown firm is 404", async () => {
    const op = await as("sub-op", "op@veenix.my", firm);
    expect((await http().post(`/platform/firms/${firm}/view-as`).set(op)).status).toBe(201);
    expect(await redis.get(`viewas:${operatorId}`)).toBe(String(firm));
    const ttl = await redis.ttl(`viewas:${operatorId}`);
    expect(ttl).toBeGreaterThan(3500);
    expect(ttl).toBeLessThanOrEqual(3600);
    expect(await PlatformAuditModel.findOne({ actorId: operatorId, method: "POST", orgId: firm }).lean()).toMatchObject({ path: `/platform/firms/${firm}/view-as` });
    expect((await http().post(`/platform/firms/${newId()}/view-as`).set(op)).status).toBe(404);
  });

  it("reads as the owner with every project, read-only", async () => {
    const res = await http().get("/probe").set(await as("sub-op", "op@veenix.my", firm));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ role: "owner", scope: "all", readOnly: true });
  });

  it("refuses every change: at the guard, and in the data layer for a GET that writes; the live ticket still works", async () => {
    const op = await as("sub-op", "op@veenix.my", firm);
    const post = await http().post("/probe").set(op);
    expect(post.status).toBe(403);
    expect(post.body.error).toMatchObject({ code: "READ_ONLY", message: "This is a read-only view. Changes are turned off." });
    expect((await http().patch("/probe").set(op)).body.error?.code).not.toBe(undefined);
    const sneaky = await http().get("/sneaky-write").set(op);
    expect(sneaky.status).toBe(403);
    expect(sneaky.body.error.code).toBe("READ_ONLY");
    expect(await VendorModel.collection.countDocuments({ name: "Should not exist" })).toBe(0);
    expect((await http().post("/live/ticket").set(op)).status).toBe(201);
  });

  it("only the firm in the session, and only for a superadmin", async () => {
    expect((await http().get("/probe").set(await as("sub-op", "op@veenix.my", other))).status).toBe(403);
    await http().get("/probe").set(await as("sub-staff", "staff@x.my", firm));
    const staff = await UserModel.findOne({ authSubject: "sub-staff" }).lean();
    await redis.set(`viewas:${staff!._id}`, String(firm), "EX", 60);
    const res = await http().get("/probe").set(await as("sub-staff", "staff@x.my", firm));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe("You are not a member of this organization");
    await redis.del(`viewas:${staff!._id}`);
  });

  it("a membership wins over a session for the same firm", async () => {
    const op = await as("sub-op", "op@veenix.my", mine);
    await http().post(`/platform/firms/${mine}/view-as`).set(op);
    expect((await http().get("/probe").set(op)).body).toEqual({ role: "owner", scope: "all", readOnly: false });
    expect((await http().post("/probe").set(op)).status).toBe(201);
  });

  it("ending the session refuses the firm again", async () => {
    const op = await as("sub-op", "op@veenix.my", firm);
    await http().post(`/platform/firms/${firm}/view-as`).set(op);
    expect((await http().get("/probe").set(op)).status).toBe(200);
    expect((await http().delete(`/platform/firms/${firm}/view-as`).set(op)).status).toBe(200);
    expect(await redis.get(`viewas:${operatorId}`)).toBeNull();
    expect((await http().get("/probe").set(op)).status).toBe(403);
  });
});
