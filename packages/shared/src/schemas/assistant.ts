import { z } from "zod";
import { dateOrNull, objectId, uploadRef } from "./common";
import { roomSchema } from "../room";

export const SITE_UPDATE_KINDS = ["progress", "issue", "material_request", "delivery"] as const;
export type SiteUpdateKind = (typeof SITE_UPDATE_KINDS)[number];

export const siteUpdateInput = z.strictObject({
  projectId: objectId,
  kind: z.enum(SITE_UPDATE_KINDS),
  text: z.string().trim().min(1, "Write what happened").max(4000),
  photos: z.array(uploadRef).max(10).default([]),
});
export type SiteUpdateInput = z.infer<typeof siteUpdateInput>;

export const taskInput = z.strictObject({
  title: z.string().trim().min(1, "Give the task a title").max(200),
  assigneeId: objectId.nullable().default(null),
  dueAt: dateOrNull,
  projectId: objectId.nullable().default(null),
  leadId: objectId.nullable().default(null),
});
export type TaskInput = z.infer<typeof taskInput>;
/** Editing a task: what's sent replaces what's stored; null clears the due date or assignee. */
export const taskPatchInput = z.strictObject({
  title: z.string().trim().min(1, "Give the task a title").max(200).optional(),
  assigneeId: objectId.nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
  projectId: objectId.nullable().optional(),
  /** Moves the task on the board. "in_progress" is an open task that has been started. */
  stage: z.enum(["todo", "in_progress", "done"]).optional(),
});
export type TaskPatchInput = z.infer<typeof taskPatchInput>;

export const assistantMessageInput = z.strictObject({
  /** null starts a new chat, linked to projectId when sent from a project. */
  conversationId: objectId.nullable().default(null),
  projectId: objectId.nullable().default(null),
  text: z.string().trim().min(1, "Type a message").max(4000),
  photos: z.array(uploadRef).max(5, "Send up to 5 photos at a time").default([]),
});
export type AssistantMessageInput = z.infer<typeof assistantMessageInput>;

export const conceptPatchInput = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  saved: z.boolean().optional(),
  room: roomSchema.optional(),
});
export type ConceptPatchInput = z.infer<typeof conceptPatchInput>;
