import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { createApp } from "./app.factory";
import { env } from "./config/env";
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

async function bootstrap() {
  const app = await createApp();
  await app.listen(env.PORT);
  void readySearch();
}
void bootstrap();
