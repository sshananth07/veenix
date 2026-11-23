import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { createApp } from "./app.factory";
import { env } from "./config/env";
import { searchIndexMissing } from "./search/search";

async function bootstrap() {
  const app = await createApp();
  await app.listen(env.PORT);
  try {
    if (await searchIndexMissing()) {
      Logger.error("The search_entries search index is missing, so every search returns nothing. Run: pnpm --filter api db:indexes && pnpm --filter api search:rebuild", "Search");
    }
  } catch (e) {
    Logger.error(`Couldn't check the search index: ${e instanceof Error ? e.message : e}`, "Search");
  }
}
void bootstrap();
