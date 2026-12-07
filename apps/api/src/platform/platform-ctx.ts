import type { Types } from "mongoose";
import { currentUser, runWithCtx } from "../common/context";

/**
 * Runs fn inside one firm as the platform operator, so tenantPlugin still scopes every query to that firm.
 * Cross-firm screens call it once per firm and merge; nothing on the platform reads tenant data any other way.
 */
export function asPlatform<T>(orgId: Types.ObjectId, fn: () => Promise<T>): Promise<T> {
  return runWithCtx({ userId: currentUser().id, orgId, role: "system", projectScope: "all", inTx: false, afterCommit: [] }, fn);
}
