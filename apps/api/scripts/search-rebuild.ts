import { parseArgs } from "node:util";
import mongoose, { Types } from "mongoose";
import "../src/models";
import { connectDb } from "../src/common/db";
import { runWithCtx, systemCtx } from "../src/common/context";
import { reindexOrg } from "../src/search/reindex";
import { OrgModel } from "../src/orgs/org.model";

// pnpm 10 forwards a literal "--", so drop it.
const { values } = parseArgs({ args: process.argv.slice(2).filter((a) => a !== "--"), options: { org: { type: "string" } } });

async function main() {
  await connectDb();
  // Every organisation unless --org names one.
  const orgIds = values.org ? [new Types.ObjectId(values.org)] : (await OrgModel.find().select("_id").lean()).map((o) => o._id);
  for (const orgId of orgIds) await runWithCtx(systemCtx(orgId), reindexOrg);
  await new Promise((r) => setTimeout(r, 2000)); // after-commit hooks run outside a transaction, in the background
  console.log(`search entries rebuilt for ${orgIds.length} organisation(s)`);
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
