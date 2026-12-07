import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { connectDb } from "./common/db";
import { env } from "./config/env";
import { sweepIfIdle } from "./jobs/jobs";
import { ensureSearchReady } from "./search/reindex";

const log = new Logger("Search");

/** Indexes and search, repaired after startup. A local search engine can still be starting, so it tries a few times. */
async function readySearch(attempt = 1): Promise<void> {
  try {
    for (const fix of await ensureSearchReady()) log.log(fix);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (attempt >= 5) return void log.error(`Search isn't ready, so every search returns nothing: ${why}. The next cron run tries again.`);
    log.warn(`Search setup failed (try ${attempt} of 5), retrying in 30 s: ${why}`);
    setTimeout(() => void readySearch(attempt + 1), 30_000);
  }
}

// Vercel finds the NestJS entrypoint by this file importing @nestjs/core itself, so the app is built here.
async function bootstrap() {
  await connectDb();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true }); // req.rawBody: the WhatsApp signature covers the exact bytes
  app.setGlobalPrefix("v1");
  app.use(helmet());
  app.use((_req: unknown, _res: unknown, next: () => void) => {
    sweepIfIdle();
    next();
  });
  app.useBodyParser("json", { limit: "1mb" });
  // The browser calls the API directly only for the SSE stream.
  app.enableCors({ origin: env.WEB_ORIGIN, methods: ["GET"] });
  app.enableShutdownHooks();
  await app.listen(env.PORT);
  void readySearch();
}
void bootstrap();
