import mongoose from "mongoose";
import "../src/models";
import { connectDb } from "../src/common/db";
import { runWithCtx, systemCtx } from "../src/common/context";
import { OrgModel } from "../src/orgs/org.model";
import { QuotationModel } from "../src/quotations/quotation.model";
import { InvoiceModel } from "../src/billing/invoice.model";

// One-off: quotations and invoices made before they stored their SST rate get the firm's current rate.
// Safe to re-run; it only touches records without one.
async function main() {
  await connectDb();
  for (const org of await OrgModel.find().select("_id sstBps").lean()) {
    await runWithCtx(systemCtx(org._id), async () => {
      const missing = { sstBps: { $exists: false } };
      const q = await QuotationModel.updateMany(missing, { $set: { sstBps: org.sstBps } });
      const i = await InvoiceModel.updateMany(missing, { $set: { sstBps: org.sstBps } });
      console.log(`${org._id}: ${q.modifiedCount} quotation(s), ${i.modifiedCount} invoice(s) set to ${org.sstBps / 100}%`);
    });
  }
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
