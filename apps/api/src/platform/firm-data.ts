import { basename } from "node:path";
import { gzipSync } from "node:zlib";
import { Logger } from "@nestjs/common";
import mongoose, { type Model, type Types } from "mongoose";
import { toDateInput, type FirmExportDto } from "@veenix/shared";
import "../models";
import { AnnouncementModel } from "../announcements/announcement.model";
import { ctx, runWithCtx, systemCtx } from "../common/context";
import { notFound, rule } from "../common/errors";
import { redis } from "../common/redis";
import { tenantSchemas } from "../common/tenant.plugin";
import { CounterModel } from "../counters/counters";
import { JobModel } from "../jobs/job.model";
import { enqueue, registerJob } from "../jobs/jobs";
import { InvitationModel } from "../orgs/invitation.model";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel } from "../orgs/org.model";
import { copyObject, deletePrefix, downloadUrl, listKeys, putObject } from "../storage/storage";
import { UserModel } from "../users/user.model";
import { WhatsAppEventModel } from "../whatsapp/event.model";
import { WhatsAppLinkModel } from "../whatsapp/link.model";
import { PlatformAuditModel } from "./platform-audit.model";
import { asPlatform } from "./platform-ctx";

const log = new Logger("FirmData");
const DAY_MS = 86_400_000;
export const DELETE_AFTER_DAYS = 30;

/** Org-keyed collections the platform keeps on purpose: platform_audit records platform actions and outlives a firm. */
export const KEPT = ["PlatformAudit"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModel = Model<any>;
/** A non-tenant collection holding a firm's data: how to find it, and whether the purge deletes it or only unsets the link. */
type Listed = { model: AnyModel; filter: (orgId: Types.ObjectId) => object; unset?: string };

/**
 * Every place a firm's data lives (AD-9). Export and purge both read this, so they can't cover different sets, and
 * firm-data.test fails when a schema with an org field is in none of the lists.
 */
export function firmData() {
  const tenant = mongoose.modelNames().map((n) => mongoose.model(n)).filter((m) => tenantSchemas.has(m.schema));
  const nonTenant: Listed[] = [
    { model: JobModel, filter: (orgId) => ({ orgId }) },
    { model: InvitationModel, filter: (orgId) => ({ orgId }) },
    { model: MembershipModel, filter: (orgId) => ({ orgId }) },
    { model: WhatsAppEventModel, filter: (orgId) => ({ orgId }) },
    { model: AnnouncementModel, filter: (orgId) => ({ orgId }) }, // a firm's own; global ones (orgId null) stay
    { model: CounterModel, filter: (orgId) => ({ _id: { $regex: `^${orgId}:` } }) }, // the org is in the _id
    { model: WhatsAppLinkModel, filter: (orgId) => ({ activeOrgId: orgId }), unset: "activeOrgId" }, // the user's link stays
  ];
  return {
    tenant,
    nonTenant,
    storage: (orgId: Types.ObjectId) => [`orgs/${orgId}/`, `platform/exports/${orgId}/`],
    valkey: (orgId: Types.ObjectId) => [`llm:*:${orgId}:*`, `outage:${orgId}:*`],
  };
}

async function activeFirm(orgId: Types.ObjectId) {
  const org = await OrgModel.findById(orgId).select("status").lean();
  if (!org) throw notFound("Firm");
  if (org.status === "deleting") throw rule("This firm is being deleted");
}

// ---- Export ----

/** Queues the export as a job in the firm's own context, so every tenant query stays scoped by the plugin (AD-2). */
export async function startExport(orgId: Types.ObjectId) {
  await activeFirm(orgId);
  const prefix = `platform/exports/${orgId}/${toDateInput(new Date())}`;
  await asPlatform(orgId, () => enqueue("firm.export", { prefix }));
}

// ponytail: reads each collection whole into memory; fine for a renovation firm's data. Stream per collection if a firm grows past that.
registerJob<{ prefix: string }>("firm.export", async ({ prefix }) => {
  const orgId = ctx().orgId;
  const { tenant, nonTenant, storage } = firmData();
  const collections: Record<string, unknown[]> = {};
  for (const m of tenant) collections[m.collection.collectionName] = await m.find().lean();
  for (const n of nonTenant) collections[n.model.collection.collectionName] = await n.model.find(n.filter(orgId)).lean();
  const org = await OrgModel.findById(orgId).lean();
  const records = { exportedAt: new Date(), org, collections };
  await putObject(`${prefix}/records.json.gz`, gzipSync(JSON.stringify(records)), "application/gzip");
  const files = storage(orgId)[0];
  for (const key of await listKeys(files)) await copyObject(key, `${prefix}/${key.slice(files.length)}`);
}, { maxAttempts: 3 });

export async function exportStatus(orgId: Types.ObjectId): Promise<FirmExportDto> {
  const job = await JobModel.findOne({ orgId, type: "firm.export" }).sort({ _id: -1 }).lean();
  const none: FirmExportDto = { state: "none", requestedAt: null, error: null, prefix: null, records: null, files: [] };
  if (!job) return none;
  const prefix = (job.payload as { prefix: string }).prefix;
  const base = { ...none, requestedAt: (job as { createdAt: Date }).createdAt, prefix };
  if (job.status === "failed") return { ...base, state: "failed", error: job.lastError ?? null };
  if (job.status !== "done") return { ...base, state: "running" };
  const keys = await listKeys(`${prefix}/`);
  const recordsKey = `${prefix}/records.json.gz`;
  return {
    ...base, state: "ready",
    records: { url: await downloadUrl(recordsKey, `records-${basename(prefix)}.json.gz`, false, 3_600) },
    files: await Promise.all(keys.filter((k) => k !== recordsKey).map(async (k) => ({ name: k.slice(prefix.length + 1), url: await downloadUrl(k, basename(k), false, 3_600) }))),
  };
}

// ---- Purge ----

async function deleteValkey(pattern: string) {
  const keys: string[] = [];
  for await (const batch of redis.scanStream({ match: pattern, count: 500 })) keys.push(...(batch as string[]));
  for (let i = 0; i < keys.length; i += 500) await redis.del(...keys.slice(i, i + 500));
}

/**
 * Removes everything firmData() lists for the firm, then the org document last, so a purge that stops half-way
 * finishes on the next cron run. User accounts are kept; avatars stored under the firm's prefix are unset.
 */
export async function purgeFirm(orgId: Types.ObjectId) {
  const { tenant, nonTenant, storage, valkey } = firmData();
  const org = await OrgModel.findById(orgId).select("createdBy deleteRequestedBy").lean();
  await runWithCtx(systemCtx(orgId), async () => {
    for (const m of tenant) await m.deleteMany({});
  });
  for (const n of nonTenant) {
    if (n.unset) await n.model.updateMany(n.filter(orgId), { $set: { [n.unset]: null } });
    else await n.model.deleteMany(n.filter(orgId));
  }
  await UserModel.updateMany({ avatarKey: { $regex: `^orgs/${orgId}/` } }, { $set: { avatarKey: null } });
  for (const prefix of storage(orgId)) await deletePrefix(prefix);
  for (const pattern of valkey(orgId)) await deleteValkey(pattern);
  if (!org) return;
  await PlatformAuditModel.create({ actorId: org.deleteRequestedBy ?? org.createdBy, method: "PURGE", path: "cron/purge-firm", orgId });
  await OrgModel.deleteOne({ _id: orgId });
}

/** Run by the daily cron: purges every firm whose 30 days are up. One firm failing doesn't stop the rest. */
export async function purgeDueFirms() {
  const due = await OrgModel.find({ status: "deleting", deleteAt: { $lte: new Date() } }).select("_id").lean();
  for (const { _id } of due) {
    await purgeFirm(_id).catch((e) => log.error(`Purge of ${_id} failed: ${e instanceof Error ? e.stack : e}`));
  }
  return due.length;
}

export const deleteAtFrom = (now = new Date()) => new Date(now.getTime() + DELETE_AFTER_DAYS * DAY_MS);
