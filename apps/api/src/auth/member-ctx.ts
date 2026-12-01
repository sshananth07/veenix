import mongoose, { Types } from "mongoose";
import { isProjectScoped, type Role } from "@veenix/shared";
import { runWithCtx, type RequestContext } from "../common/context";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel } from "../orgs/org.model";

/** Project ids where this user is an assignee. The raw driver is used because no tenant context exists yet. */
export async function assignedProjectIds(orgId: Types.ObjectId, userId: Types.ObjectId): Promise<Types.ObjectId[]> {
  const ids = await mongoose.connection.collection("projects").distinct("_id", { orgId, "assignees.userId": userId });
  return ids as Types.ObjectId[];
}

/** Why someone can't act in an organization: no active membership, or the organization is suspended or being deleted. */
export type NotMember = "not_a_member" | "org_inactive";

/**
 * The context a member acts in, read fresh: role and project scope as they are now. The only place an organization's
 * status is checked, so the app, VeenBot, WhatsApp and reminders all stop together when it isn't active.
 */
export async function memberCtx(orgId: Types.ObjectId, userId: Types.ObjectId): Promise<RequestContext | NotMember> {
  const [membership, inactive] = await Promise.all([
    MembershipModel.findOne({ orgId, userId, status: "active" }).lean(),
    OrgModel.exists({ _id: orgId, status: { $ne: "active" } }),
  ]);
  if (!membership) return "not_a_member";
  if (inactive) return "org_inactive";
  const role = membership.role as Role;
  return { userId, orgId, role, projectScope: isProjectScoped(role) ? await assignedProjectIds(orgId, userId) : "all", inTx: false, afterCommit: [] };
}

/** Runs background work as the member who asked for it, so it can do only what they could do in the app. */
export async function runAsMember<T>(orgId: Types.ObjectId, userId: Types.ObjectId, fn: () => Promise<T>): Promise<T | NotMember> {
  const c = await memberCtx(orgId, userId);
  return typeof c === "string" ? c : runWithCtx(c, fn);
}
