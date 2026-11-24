import type { ProjectCore } from "./dto";
import { splitSstInclusive, type Sen } from "./money";
import { quotationTotals } from "./quotation";

export type JobProfit = { contract: Sen; revenue: Sen; cost: Sen; profit: Sen; marginPct: number };

/**
 * One profit figure per job, shared by the project Overview and Reports. Before SST: the signed quotation net of its
 * discount plus every signed VO's price, less what that work costs (an awarded PO's amount where there is one, else
 * the estimate the line was quoted at) and each signed VO's cost. Null until a quotation is signed.
 */
export function jobProfit(project: Pick<ProjectCore, "contractValue" | "quotations" | "bomItems" | "variationOrders">): JobProfit | null {
  const signed = project.quotations.find((q) => q.status === "ACCEPTED");
  if (!signed) return null;
  const totals = quotationTotals(signed.lineItems, signed.sstBps, signed.discount);
  const awarded = new Map(project.bomItems.filter((b) => b.awarded).map((b) => [b.id, b.awarded!.amount]));
  const vos = project.variationOrders.filter((v) => v.status === "ACCEPTED");
  const revenue = totals.subtotal - totals.discount + vos.reduce((s, v) => s + (v.price ?? splitSstInclusive(v.amount, signed.sstBps).exSst), 0);
  const cost =
    signed.lineItems.reduce((s, l) => s + (l.bomItemId && awarded.has(l.bomItemId) ? awarded.get(l.bomItemId)! : l.bomCost), 0) +
    vos.reduce((s, v) => s + (v.cost ?? 0), 0);
  const profit = revenue - cost;
  return { contract: project.contractValue, revenue, cost, profit, marginPct: revenue > 0 ? (profit / revenue) * 100 : 0 };
}
