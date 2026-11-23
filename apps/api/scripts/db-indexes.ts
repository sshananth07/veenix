import mongoose from "mongoose";
import "../src/models";
import { connectDb } from "../src/common/db";
import { ensureSearchIndex } from "../src/search/search";

async function main() {
  await connectDb();
  for (const name of mongoose.modelNames()) {
    await mongoose.model(name).syncIndexes();
    console.log(`indexes ok: ${name}`);
  }
  await ensureSearchIndex();
  console.log("search index ok");
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
