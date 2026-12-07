import { beforeEach, describe, expect, it } from "vitest";
import { redis } from "../common/redis";
import { env } from "../config/env";
import { JobModel } from "../jobs/job.model";
import { enqueue, registerJob, runDue } from "../jobs/jobs";
import { asOrg, newId } from "../../test/ctx";
import { WhatsAppSendError } from "../whatsapp/client";
import { NoApiKeyError } from "../assistant/llm";
import { activeOutages, clearOutage, outageCause, reportOutage } from "./outage";

const apiError = (status: number, type: string | undefined, code: string | null) => Object.assign(new Error(`${status} error`), { status, type, code });
const alerts = () => JobModel.find({ type: "mail.send", "payload.subject": /^VeenBot/ }).lean();

beforeEach(async () => {
  env.OPS_ALERT_EMAIL = "ops@x.my, second@x.my";
  await redis.del("outage-mailed:whatsapp", "outage-mailed:ai"); // shared by the whole install, so left over from earlier runs
  await JobModel.deleteMany({ type: "mail.send" });
});

describe("outageCause", () => {
  it("names the outages no retry fixes", () => {
    expect(outageCause(new WhatsAppSendError("WhatsApp 401: expired", 401))).toBe("whatsapp");
    expect(outageCause(new WhatsAppSendError("WhatsApp 403: denied", 403))).toBe("whatsapp");
    expect(outageCause(apiError(429, "insufficient_quota", "insufficient_quota"))).toBe("ai");
    expect(outageCause(new NoApiKeyError("OPENAI_API_KEY is not set"))).toBe("ai");
  });

  it("ignores what a retry can fix", () => {
    expect(outageCause(new WhatsAppSendError("WhatsApp 400: bad button", 400))).toBeNull();
    expect(outageCause(new WhatsAppSendError("WhatsApp 503: down", 503))).toBeNull();
    expect(outageCause(apiError(429, "requests", "rate_limit_exceeded"))).toBeNull();
    expect(outageCause(new Error("timeout"))).toBeNull();
  });
});

describe("reportOutage", () => {
  it("emails the install's operators once a day and shows the banner until a call succeeds", async () => {
    const org = newId(), other = newId();
    await asOrg(org, () => reportOutage("whatsapp"));
    expect((await alerts()).map((m) => (m.payload as { to: string }).to).sort()).toEqual(["ops@x.my", "second@x.my"]);
    expect((await asOrg(org, () => activeOutages())).map((o) => o.cause)).toEqual(["whatsapp"]);

    // Another organisation hits the same outage: its own banner, no second email.
    await asOrg(other, () => reportOutage("whatsapp"));
    expect((await asOrg(other, () => activeOutages())).map((o) => o.cause)).toEqual(["whatsapp"]);
    expect(await alerts()).toHaveLength(2);

    await asOrg(org, () => clearOutage("whatsapp"));
    expect(await asOrg(org, () => activeOutages())).toEqual([]);

    // Back the same day: the banner returns, nobody is emailed again.
    await asOrg(org, () => reportOutage("whatsapp"));
    expect((await asOrg(org, () => activeOutages())).map((o) => o.cause)).toEqual(["whatsapp"]);
    expect(await alerts()).toHaveLength(2);
  });

  it("only logs when no operator address is set", async () => {
    env.OPS_ALERT_EMAIL = "";
    await asOrg(newId(), () => reportOutage("ai"));
    expect(await alerts()).toHaveLength(0);
  });

  it("is raised by any job that gives up on an outage", async () => {
    const org = newId();
    registerJob("assistant.reminder", async () => { throw new WhatsAppSendError("WhatsApp 401: expired", 401); }, { maxAttempts: 1 });
    await asOrg(org, () => enqueue("assistant.reminder", { taskId: "t" }));
    await runDue();
    expect((await asOrg(org, () => activeOutages())).map((o) => o.cause)).toEqual(["whatsapp"]);
  });
});
