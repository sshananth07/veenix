import { Schema, Types } from "mongoose";
import { ctx } from "./context";
import { forbidden, readOnly } from "./errors";

export const orgIdField = { type: Schema.Types.ObjectId, required: true, immutable: true } as const;

const isSen = (v: unknown) => v == null || Number.isSafeInteger(v);
const senValidator = { validator: isSen, message: "{PATH} must be a whole number of sen" };

/** A required money field in sen, default 0. */
export const sen = () => ({ type: Number, required: true, default: 0, validate: senValidator }) as const;
/** An optional money field in sen. */
export const senOrNull = () => ({ type: Number, default: null, validate: senValidator }) as const;

/** Finds an embedded subdocument by id. */
export function findSub<T extends { _id?: unknown }>(items: T[], id: Types.ObjectId | string): T | undefined {
  const target = String(id);
  return items.find((i) => String(i._id) === target);
}

const WRITE_OPS = [
  "deleteMany", "deleteOne", "findOneAndDelete", "findOneAndReplace", "findOneAndUpdate", "replaceOne", "updateMany", "updateOne",
] as const;

const QUERY_OPS = [
  "countDocuments", "deleteMany", "deleteOne", "distinct", "find", "findOne", "findOneAndDelete",
  "findOneAndReplace", "findOneAndUpdate", "replaceOne", "updateMany", "updateOne",
] as const;

/**
 * Scopes every query on a tenant collection to the request's organization and,
 * for project managers and site staff, to their assigned projects. Throws
 * without a request context so a forgotten context never becomes an
 * unscoped query.
 */
/** Every schema the plugin scopes: the tenant half of the firm data inventory (AD-9), so a new model is never missed. */
export const tenantSchemas = new Set<Schema>();

export function tenantPlugin(schema: Schema, opts: { projectField?: "_id" | "projectId" } = {}) {
  tenantSchemas.add(schema);
  const scope = () => {
    const c = ctx();
    const filter: Record<string, unknown> = { orgId: c.orgId };
    if (opts.projectField && c.projectScope !== "all") filter[opts.projectField] = { $in: c.projectScope };
    return filter;
  };

  // A view-as session must never change firm data, whichever code path tries (AD-5). The guard refuses non-GET
  // requests first; this catches a read handler that writes.
  const refuseInReadOnly = () => {
    if (ctx().readOnly) throw readOnly();
  };
  schema.pre([...WRITE_OPS], refuseInReadOnly);
  schema.pre("deleteOne", { document: true, query: false }, refuseInReadOnly);
  schema.pre("save", refuseInReadOnly);

  schema.pre([...QUERY_OPS], function () {
    this.and([scope()]);
  });

  schema.pre("aggregate", function () {
    const pipeline = this.pipeline();
    const first = pipeline[0];
    // $search must stay the first stage; filter right after it.
    if (first && "$search" in first) pipeline.splice(1, 0, { $match: scope() });
    else pipeline.unshift({ $match: scope() });
  });

  schema.pre("validate", function () {
    if (this.isNew && this.get("orgId") == null) this.set("orgId", ctx().orgId);
  });

  schema.pre("save", function () {
    const c = ctx();
    if (!c.orgId.equals(this.get("orgId") as Types.ObjectId)) throw new Error("Cross-tenant write blocked");
    if (opts.projectField && c.projectScope !== "all") {
      const projectId = this.get(opts.projectField) as Types.ObjectId;
      if (!c.projectScope.some((id) => id.equals(projectId))) throw forbidden("This project is not assigned to you");
    }
  });

  const refuse = (name: string) => () => {
    throw new Error(`${name} is not allowed on tenant models; use Model.create([...]) or filtered updates`);
  };
  schema.pre("insertMany", refuse("insertMany"));
  schema.pre("estimatedDocumentCount", refuse("estimatedDocumentCount"));
  schema.pre("bulkWrite" as "insertMany", refuse("bulkWrite"));
}
