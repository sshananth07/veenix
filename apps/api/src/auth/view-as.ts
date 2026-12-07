import type { Types } from "mongoose";
import { redis } from "../common/redis";
import { OrgModel } from "../orgs/org.model";

/** Valkey key for the operator's view-as session: the one firm they may read, for an hour (AD-5). */
export const viewAsKey = (userId: unknown) => `viewas:${userId}`;
export const VIEW_AS_SECONDS = 3_600;

/** The operator's live session, for the web's banner and org choice; null when there's none. */
export async function viewAsOf(userId: Types.ObjectId): Promise<{ orgId: string; companyName: string; expiresAt: Date } | null> {
  const key = viewAsKey(userId);
  const [orgId, ttl] = await Promise.all([redis.get(key), redis.ttl(key)]);
  if (!orgId || ttl <= 0) return null;
  const org = await OrgModel.findById(orgId).select("companyName").lean();
  return org ? { orgId, companyName: org.companyName, expiresAt: new Date(Date.now() + ttl * 1000) } : null;
}
