"use client";

import { createContext, useContext } from "react";
import { can, type Permission, type Role } from "@veenix/shared";

// The signed-in member's role, so buttons a role can't use stay hidden (the API refuses them anyway).
const RoleContext = createContext<Role | null>(null);

export function RoleProvider({ role, children }: { role: Role; children: React.ReactNode }) {
  return <RoleContext.Provider value={role}>{children}</RoleContext.Provider>;
}

/** True when the signed-in role has the permission, or when no permission is asked for. */
export function useCan(perm?: Permission) {
  const role = useContext(RoleContext);
  return !perm || (role !== null && can(role, perm));
}

/** Renders its children only for roles with the permission. */
export function Can({ perm, children }: { perm: Permission; children: React.ReactNode }) {
  return useCan(perm) ? <>{children}</> : null;
}
