import { afterEach, describe, expect, it, vi } from "vitest";
import { redis } from "../common/redis";
import { JobModel } from "../jobs/job.model";
import { mailReady } from "../mail/mail";
import { HealthController } from "../health.controller";
import { OrgModel } from "../orgs/org.model";
import { asOrg, newId } from "../../test/ctx";
import { checkServices, REQUIRED } from "./health";
import { clearOutage, reportOutage } from "./outage";

vi.mock("../mail/mail", async (original) => ({ ...(await original<typeof import("../mail/mail")>()), mailReady: vi.fn(async () => true) }));

const HOUR = 3_600_000;
const row = async (service: string) => (await checkServices()).find((s) => s.service === service)!;
const publicHealth = async () => {
  const res = { status: vi.fn() };
  const body = await new HealthController().get(res as never);
  return { body, status: res.status.mock.calls.at(-1)?.[0] ?? 200 };
};

afterEach(() => vi.restoreAllMocks());

describe("checkServices", () => {
  it("checks every service, marks the required ones, and /health is 200 with no detail", async () => {
    const all = await checkServices();
    expect(all.map((s) => s.service)).toEqual(["mongo", "valkey", "storage", "mail", "jobs", "cron", "search", "openai", "whatsapp"]);
    expect(all.filter((s) => s.required).map((s) => s.service)).toEqual([...REQUIRED]);
    for (const s of all) expect(s).toEqual({ service: s.service, up: expect.any(Boolean), required: expect.any(Boolean), detail: expect.any(String) });
    expect(all.filter((s) => s.required).every((s) => s.up)).toBe(true);
    expect(await publicHealth()).toEqual({ body: { ok: true }, status: 200 });
  });

  it("a hung Valkey is down within the timeout, and /health is 503", async () => {
    vi.spyOn(redis, "ping").mockImplementation(() => new Promise(() => {}) as never);
    const started = Date.now();
    expect(await row("valkey")).toMatchObject({ up: false, detail: "No answer in 2s" });
    expect(Date.now() - started).toBeLessThan(3_000);
    expect(await publicHealth()).toEqual({ body: { ok: false }, status: 503 });
  });

  it("an optional service down shows its error but /health stays 200", async () => {
    vi.mocked(mailReady).mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:1025\n    at stack"));
    expect(await row("mail")).toMatchObject({ up: false, required: false, detail: "connect ECONNREFUSED 127.0.0.1:1025" });
    vi.mocked(mailReady).mockRejectedValueOnce(new Error("down"));
    expect((await publicHealth()).status).toBe(200);
  });

  it("the job queue shows pending jobs and the last day's failures", async () => {
    const orgId = newId();
    await JobModel.create([
      ...[1, 2, 3].map(() => ({ orgId, type: "mail.send", status: "pending" })),
      ...[1, 2].map(() => ({ orgId, type: "mail.send", status: "failed", updatedAt: new Date() })),
      { orgId, type: "mail.send", status: "failed", updatedAt: new Date(Date.now() - 30 * HOUR) },
    ], { timestamps: false });
    expect(await row("jobs")).toMatchObject({ up: true, detail: "3 pending, 2 failed in the last 24 hours" });
    await JobModel.deleteMany({ orgId });
  });

  it("cron is down when it hasn't run for 26 hours or ever", async () => {
    const before = await redis.get("cron:last"); // Valkey is shared with the dev server: put its value back
    try {
      await redis.set("cron:last", new Date(Date.now() - 27 * HOUR).toISOString());
      expect(await row("cron")).toMatchObject({ up: false, detail: "Last ran 27 hours ago" });
      await redis.del("cron:last");
      expect(await row("cron")).toMatchObject({ up: false, detail: "Never ran" });
      await redis.set("cron:last", new Date(Date.now() - HOUR).toISOString());
      expect(await row("cron")).toMatchObject({ up: true, detail: "Last ran 1 hour ago" });
    } finally {
      await (before ? redis.set("cron:last", before) : redis.del("cron:last"));
    }
  });

  it("OpenAI and WhatsApp follow the account-refused outage any firm saw", async () => {
    const org = newId();
    await OrgModel.create([{ _id: org, companyName: "Outage Reno", createdBy: newId() }, { _id: newId(), companyName: "Calm Reno", createdBy: newId() }]);
    await asOrg(org, () => reportOutage("ai"));
    try {
      expect(await row("openai")).toMatchObject({ up: false, detail: expect.stringMatching(/^OpenAI refused the account since /) });
      expect(await row("whatsapp")).toMatchObject({ up: true });
    } finally {
      await asOrg(org, () => clearOutage("ai"));
    }
    expect(await row("openai")).toMatchObject({ up: true });
  });
});
