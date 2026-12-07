import { timingSafeEqual } from "node:crypto";
import { Controller, Get, Headers, Logger } from "@nestjs/common";
import { Public } from "../common/decorators";
import { unauthenticated } from "../common/errors";
import { env } from "../config/env";
import { redis } from "../common/redis";
import { purgeOldAudio, scheduleDaily } from "../assistant/proactive";
import { ensureSearchReady } from "../search/reindex";
import { purgeDueFirms } from "../platform/firm-data";
import { runDue } from "./jobs";

const log = new Logger("Cron");
const logError = (e: unknown) => log.error(e instanceof Error ? e.stack : String(e));

@Controller("internal/jobs")
export class JobsController {
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>".
  @Public() @Get("run")
  async run(@Headers("authorization") header = "") {
    const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
    const given = Buffer.from(header);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw unauthenticated();
    // The health page says when this last ran. No expiry: a missing key means it never has.
    await redis.set("cron:last", new Date().toISOString()).catch(logError);
    // Logged, not thrown: a failure here mustn't stop due jobs from running.
    // Serverless has no long-lived startup, so the cron run repairs missing indexes and search too.
    for (const fix of await ensureSearchReady().catch((e) => (logError(e), []))) log.log(fix);
    await scheduleDaily().catch(logError);
    await purgeOldAudio().catch(logError);
    await purgeDueFirms().catch(logError);
    return { ran: await runDue(100) };
  }
}
