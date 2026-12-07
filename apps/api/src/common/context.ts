import { ClsServiceManager } from "nestjs-cls";
import { Types } from "mongoose";
import type { Role } from "@veenix/shared";

export type ProjectScope = "all" | Types.ObjectId[];

export interface RequestContext {
  userId: Types.ObjectId | null; // null for system work (jobs, migration)
  orgId: Types.ObjectId;
  role: Role | "system";
  projectScope: ProjectScope;
  inTx: boolean;
  afterCommit: (() => unknown)[];
  /** The platform operator's view-as session: firm data can be read, never written (AD-5). */
  readOnly?: boolean;
}

export interface CurrentUser {
  id: Types.ObjectId;
  email: string;
  name: string;
  platformRole: "superadmin" | null;
}

const CTX = "veenix:ctx";
const USER = "veenix:user";
const cls = () => ClsServiceManager.getClsService();

export function getCtx(): RequestContext | undefined {
  return cls().isActive() ? cls().get(CTX) : undefined;
}

export function ctx(): RequestContext {
  const c = getCtx();
  if (!c) throw new Error("No request context");
  return c;
}

export function setCtx(c: RequestContext) {
  cls().set(CTX, c);
}

export function setUser(u: CurrentUser) {
  cls().set(USER, u);
}

/** The signed-in user, or undefined for work with only a member context (a WhatsApp tap, a job). */
export function getUser(): CurrentUser | undefined {
  return cls().isActive() ? (cls().get(USER) as CurrentUser | undefined) : undefined;
}

export function currentUser(): CurrentUser {
  const u = getUser();
  if (!u) throw new Error("No signed-in user");
  return u;
}

export function runWithCtx<T>(c: RequestContext, fn: () => Promise<T>): Promise<T> {
  // Awaited inside run() so a lazy thenable (a Mongoose Query) executes with the context.
  return cls().run(async () => {
    setCtx(c);
    return await fn();
  });
}

export function systemCtx(orgId: Types.ObjectId): RequestContext {
  return { userId: null, orgId, role: "system", projectScope: "all", inTx: false, afterCommit: [] };
}
