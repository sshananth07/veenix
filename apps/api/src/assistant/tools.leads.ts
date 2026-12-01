import { Types } from "mongoose";
import { z } from "zod";
import {
  composeAddress, CONVERT_STAGES, convertLeadInput, formatDate, formatDateTime, formatMoney2, hasStructuredAddress, LEAD_SOURCES, LEAD_STATUS_LABEL, LEAD_STATUSES, leadInput, MY_STATES, MY_TZ,
  PROJECT_STAGE_LABEL, PROPERTY_TYPES, type AssistantCardInput, type LeadInput, type LeadStatus,
} from "@veenix/shared";
import { audit } from "../audit/audit";
import { ctx } from "../common/context";
import { notFound, rule } from "../common/errors";
import { LeadModel } from "../leads/lead.model";
import { LeadsService } from "../leads/leads.service";
import { ProjectModel } from "../projects/project.model";
import { TaskModel } from "../tasks/task.model";
import { UserModel } from "../users/user.model";
import { taskScope } from "../tasks/tasks.service";
import { defineApprovalAction, type Card } from "./pending";
import { defineTool } from "./tools";

const leads = new LeadsService();
const id = z.string().regex(/^[a-f\d]{24}$/i, "Use an id from a tool result");
const text = (max: number) => z.string().trim().min(1).max(max).nullable();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").nullable();
const firstIssue = (e: z.ZodError, fallback: string) => rule(e.issues[0]?.message ?? fallback);

// ---- Reading a lead ----

const NOTES_SHOWN = 10;

defineTool({
  name: "get_lead",
  description: "A lead's contact details, source, budget, site address, status, site survey date, who it's assigned to, its newest activity notes, its project if converted, and its open tasks. Money is in sen.",
  input: z.strictObject({ leadId: id }),
  permission: "lead:read",
  level: "read",
  run: async ({ leadId }) => {
    const l = await leads.get(new Types.ObjectId(leadId));
    // The member may not see every task on the lead: only the ones the Tasks board would show them.
    const tasks = await TaskModel.find({ leadId, status: "open", ...taskScope() }).sort({ dueAt: 1 }).limit(20).select("title dueAt").lean();
    return {
      content: JSON.stringify({
        id: l.id, code: l.code, name: l.name, phone: l.phone, email: l.email, source: l.source, campaign: l.campaign,
        propertyType: l.propertyType, builtUpArea: l.builtUpArea, budgetMinSen: l.budgetMin, budgetMaxSen: l.budgetMax,
        siteAddress: l.siteAddress, targetStart: l.targetStart, assignedTo: l.assignedTo, status: l.status,
        // Formatted in Malaysia time: a UTC timestamp would read as the day before for early-morning dates.
        siteSurvey: l.surveyAt ? formatDate(l.surveyAt) : null, created: formatDate(l.createdAt),
        notes: l.activities.slice(-NOTES_SHOWN).reverse().map((a) => ({ note: a.note, by: a.author, at: formatDateTime(a.createdAt) })),
        olderNotes: Math.max(0, l.activities.length - NOTES_SHOWN),
        project: l.project,
        openTasks: tasks.map((t) => ({ taskId: String(t._id), title: t.title, due: t.dueAt ? formatDateTime(t.dueAt) : null })),
      }),
    };
  },
});

defineTool({
  name: "add_lead_note",
  description: "Add a note to a lead's activity, such as what the client said or asked for. It's saved under the user's name. Write the note as the user said it.",
  input: z.strictObject({ leadId: id, note: z.string().trim().min(1).max(4000) }),
  permission: "lead:write",
  level: "apply",
  run: async ({ leadId, note }) => {
    const lead = await LeadModel.findById(leadId).select("name code").lean();
    if (!lead) throw notFound("Lead");
    const me = await UserModel.findById(ctx().userId).select("name").lean();
    const { activityId } = await leads.addActivity(lead._id, { note, author: me?.name || "VeenBot" });
    return { content: `Added a note to ${lead.name} (${lead.code}).`, undo: { leadId, activityId } };
  },
  describe: async ({ leadId, note }) => {
    const lead = await LeadModel.findById(leadId).select("name code").lean();
    return { title: "Add a lead note", lines: [{ label: "Lead", value: lead ? `${lead.name} (${lead.code})` : "A lead you can't see" }, { label: "Note", value: note }] };
  },
  undo: async (data) => {
    const { leadId, activityId } = data as { leadId: string; activityId: string };
    if (!(await leads.removeActivity(new Types.ObjectId(leadId), new Types.ObjectId(activityId)))) throw rule("This has changed since. Open it in Veenix.");
  },
});

// ---- Creating a lead ----

const leadAddress = z.strictObject({
  addressLine1: text(160),
  addressLine2: text(160),
  addressLine3: text(160),
  postcode: z.string().regex(/^\d{5}$/, "Postcode must be 5 digits").nullable(),
  city: text(80),
  state: z.enum(MY_STATES).nullable(),
});

const createLeadInput = z.strictObject({
  // null until the user gives them: the card asks.
  name: text(200),
  phone: text(40),
  email: z.string().trim().max(200).nullable(),
  /** One of the app's sources only. Anything else the user names (an event, a roadshow) goes in campaign. */
  source: z.enum(LEAD_SOURCES as [string, ...string[]]).nullable(),
  campaign: text(120),
  propertyType: text(120),
  budgetMinSen: z.int().positive().nullable(),
  budgetMaxSen: z.int().positive().nullable(),
  address: leadAddress.nullable(),
});
type CreateLeadInput = z.infer<typeof createLeadInput>;

/** The tool's fields as the lead form's input, so the form's own rules apply. Source defaults as in the app's form. */
function asLead(i: CreateLeadInput) {
  const r = leadInput.safeParse({
    name: i.name, phone: i.phone, email: i.email, source: i.source ?? "Facebook Ads", campaign: i.campaign, propertyType: i.propertyType,
    budgetMin: i.budgetMinSen, budgetMax: i.budgetMaxSen, ...(i.address ?? {}),
  });
  if (!r.success) throw firstIssue(r.error, "Check the lead details");
  return r.data;
}

const ringgit = (sen: number | null) => (sen == null ? null : (sen / 100).toFixed(2));

defineApprovalAction({
  name: "create_lead",
  description:
    "Propose a new lead (a prospective client). Use this when the user wants a new project for a client who has no lead yet: search first, since projects are made by converting a lead. " +
    "Propose with whatever the user said, without asking first: the card asks for name, phone and source if they're missing. " +
    "source must be one of the listed values; if the user names another source (an event, a roadshow), put it in campaign and leave source null. Everything else only if stated, otherwise null. Budgets are in sen.",
  input: createLeadInput,
  permission: "lead:write",
  deferred: false,
  validate: async (input) => {
    asLead({ ...input, name: input.name ?? "-", phone: input.phone ?? "-" }); // checks the other fields now; name and phone once filled in
    if (input.phone) {
      const dup = await LeadModel.findOne({ phone: input.phone.trim() }).select("name code").lean();
      if (dup) throw rule(`${dup.name} (${dup.code}) already has this phone number. Use that lead instead.`);
    }
    const said = (v: unknown) => (v == null ? {} : { from: "your message" });
    // The same fields, labels, hints and lists as the app's lead form.
    const inputs: AssistantCardInput[] = [
      { key: "name", label: "Name", kind: "text", value: input.name, hint: "e.g. Nur Aisyah Rahman", ...said(input.name) },
      { key: "phone", label: "Phone", kind: "text", value: input.phone, hint: "e.g. +60 12-345 6789", ...said(input.phone) },
      { key: "source", label: "Source", kind: "choice", options: LEAD_SOURCES, value: input.source ?? "Facebook Ads", ...said(input.source) },
      { key: "campaign", label: "Campaign", kind: "text", value: input.campaign, optional: true, ...said(input.campaign) },
      { key: "email", label: "Email", kind: "text", value: input.email, optional: true, ...said(input.email) },
      { key: "propertyType", label: "Property type", kind: "choice", options: PROPERTY_TYPES, value: input.propertyType, optional: true, ...said(input.propertyType) },
      { key: "budgetMinSen", label: "Budget from", kind: "money", value: ringgit(input.budgetMinSen), optional: true, ...said(input.budgetMinSen) },
      { key: "budgetMaxSen", label: "Budget to", kind: "money", value: ringgit(input.budgetMaxSen), optional: true, ...said(input.budgetMaxSen) },
      { key: "address", label: "Site address", kind: "address", prefill: input.address ?? {}, optional: true, ...said(input.address) },
    ];
    return {
      title: `Add lead ${input.name ?? ""}`.trim(),
      lines: [],
      changes: [],
      missing: [...(input.name ? [] : ["Name"]), ...(input.phone ? [] : ["Phone"])],
      inputs,
      link: "/leads",
    } satisfies Card;
  },
  apply: async (input) => {
    const { id: leadId } = await leads.create(asLead(input));
    const lead = (await LeadModel.findById(leadId).select("code name").lean())!;
    await audit("assistant.lead_created", "lead", new Types.ObjectId(leadId));
    return {
      leadId, done: `Lead ${lead.code} added for ${lead.name}.`, link: `/leads/${leadId}`,
      next: { label: "Make it a project", prompt: `Convert lead ${lead.code} (${lead.name}) into a project` },
    };
  },
});

// ---- Updating a lead ----

/** Statuses a user may set. Converted is reached only by converting. */
const SETTABLE_STATUSES = LEAD_STATUSES.filter((s) => s !== "CONVERTED") as [LeadStatus, ...LeadStatus[]];

// Each field is null when the user didn't mention it: nothing they didn't ask for changes.
const updateLeadInput = z.strictObject({
  leadId: id,
  name: text(200),
  phone: text(40),
  email: z.email().nullable(),
  source: z.enum(LEAD_SOURCES as [string, ...string[]]).nullable(),
  campaign: text(120),
  propertyType: text(120),
  builtUpArea: text(60),
  budgetMinSen: z.int().positive().nullable(),
  budgetMaxSen: z.int().positive().nullable(),
  assignedTo: text(120),
  targetStart: text(60),
  surveyOn: day,
  status: z.enum(SETTABLE_STATUSES).nullable(),
  address: leadAddress.nullable(),
});
type UpdateLeadInput = z.infer<typeof updateLeadInput>;
type StoredLead = NonNullable<Awaited<ReturnType<typeof loadLead>>>;

async function loadLead(leadId: string) {
  const lead = await LeadModel.findById(leadId).lean();
  if (!lead) throw notFound("Lead");
  return lead;
}

/** The stored lead as the lead form would send it, with the user's changes on top. */
function mergedLead(lead: StoredLead, i: UpdateLeadInput) {
  const keep = <T>(change: T | null, stored: T | null | undefined) => (change ?? stored ?? null);
  // Booking a survey moves an early lead on, as agreed with the owner; a status the user names wins.
  const status = i.status ?? (i.surveyOn && (lead.status === "NEW" || lead.status === "CONTACTED") ? "SITE_SURVEY" : lead.status);
  const r = leadInput.safeParse({
    name: keep(i.name, lead.name), phone: keep(i.phone, lead.phone), email: keep(i.email, lead.email), source: keep(i.source, lead.source),
    campaign: keep(i.campaign, lead.campaign), propertyType: keep(i.propertyType, lead.propertyType), builtUpArea: keep(i.builtUpArea, lead.builtUpArea),
    budgetMin: keep(i.budgetMinSen, lead.budgetMin), budgetMax: keep(i.budgetMaxSen, lead.budgetMax),
    ...Object.fromEntries(ADDRESS.map((k) => [k, i.address ? i.address[k] : (lead[k] ?? null)])),
    targetStart: keep(i.targetStart, lead.targetStart), assignedTo: keep(i.assignedTo, lead.assignedTo),
    surveyAt: i.surveyOn ?? lead.surveyAt ?? null, status,
  });
  if (!r.success) throw firstIssue(r.error, "Check the lead details");
  return r.data;
}

const surveyDay = (d: Date | string | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-MY", { timeZone: MY_TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(d)).replace(",", "") : "Not set";
const money = (sen: number | null | undefined) => (sen == null ? "Not set" : formatMoney2(sen));
const plainText = (v: string | null | undefined) => v || "Not set";

// The lead form's labels, in its order.
const SHOWN: { label: string; show: (l: LeadInput | StoredLead) => string }[] = [
  { label: "Name", show: (l) => l.name },
  { label: "Phone", show: (l) => l.phone },
  { label: "Email", show: (l) => plainText(l.email) },
  { label: "Source", show: (l) => plainText(l.source) },
  { label: "Campaign", show: (l) => plainText(l.campaign) },
  { label: "Status", show: (l) => (l.status ? LEAD_STATUS_LABEL[l.status] : "New") },
  { label: "Property type", show: (l) => plainText(l.propertyType) },
  { label: "Built-up area (sq ft)", show: (l) => plainText(l.builtUpArea) },
  { label: "Budget minimum", show: (l) => money(l.budgetMin) },
  { label: "Budget maximum", show: (l) => money(l.budgetMax) },
  { label: "Site address", show: (l) => composeAddress(l) || "Not set" },
  { label: "Assigned to", show: (l) => plainText(l.assignedTo) },
  { label: "Site survey date", show: (l) => surveyDay(l.surveyAt) },
  { label: "Target start", show: (l) => plainText(l.targetStart) },
];

defineApprovalAction({
  name: "update_lead",
  description:
    "Propose changes to an existing lead, including booking its site survey (surveyOn, YYYY-MM-DD). Pass only the fields the user is changing; leave every other field null, and it stays as it is. " +
    "status only if the user names one. Budgets are in sen. address only when the user gives a new site address.",
  input: updateLeadInput,
  permission: "lead:write",
  deferred: false,
  validate: async (input) => {
    const lead = await loadLead(input.leadId);
    const after = mergedLead(lead, input);
    const changes = SHOWN.map((f) => ({ label: f.label, before: f.show(lead), after: f.show(after) })).filter((c) => c.before !== c.after);
    if (!changes.length) throw rule(`That's already how ${lead.name}'s lead is. Nothing to change.`);
    return {
      title: `Update ${lead.name} (${lead.code})`,
      lines: [],
      changes,
      missing: [],
      inputs: [],
      link: `/leads/${input.leadId}?edit=1`,
    } satisfies Card;
  },
  apply: async (input) => {
    const lead = await loadLead(input.leadId);
    await leads.update(lead._id, mergedLead(lead, input));
    await audit("assistant.lead_updated", "lead", lead._id);
    return { leadId: input.leadId, done: `Updated ${lead.name} (${lead.code}).`, link: `/leads/${input.leadId}` };
  },
});

// ---- Converting a lead into a project ----

const siteAddress = z.strictObject({
  addressLine1: z.string().trim().min(1, "Address line 1 is required").max(160),
  addressLine2: text(160),
  addressLine3: text(160),
  postcode: z.string().regex(/^\d{5}$/, "Postcode must be 5 digits, e.g. 47300"),
  city: z.string().trim().min(1, "City is required").max(80),
  state: z.enum(MY_STATES, { error: "Choose a state" }),
});

const convertInput = z.strictObject({
  leadId: id,
  /** null until someone names it: the card asks, with the app form's hint. Never made up from the client's name. */
  projectName: text(200),
  nextStage: z.enum(CONVERT_STAGES).nullable(),
  projectOwner: text(120),
  targetStart: day,
  targetHandover: day,
  /** Only when the lead has no site address: one the user stated, or the user fills it in on the card. */
  address: siteAddress.nullable(),
});
type ConvertInput = z.infer<typeof convertInput>;

function asConvert(i: ConvertInput) {
  const r = convertLeadInput.safeParse({
    projectName: i.projectName, nextStage: i.nextStage ?? "SITE_VISIT", projectOwner: i.projectOwner, targetStart: i.targetStart, targetHandover: i.targetHandover, address: i.address,
  });
  if (!r.success) throw firstIssue(r.error, "Check the project details");
  return r.data;
}

const ADDRESS = ["addressLine1", "addressLine2", "addressLine3", "postcode", "city", "state"] as const;
const fromUser = (v: unknown) => (v == null ? {} : { from: "your message" });

defineApprovalAction({
  name: "convert_lead",
  description:
    "Propose creating a project from a lead: this is how every project in Veenix is created. Find the lead first (search_records), or propose create_lead if there isn't one. " +
    "Propose as soon as you know the lead, without asking anything first: the card asks for the project name and anything else missing. " +
    "Pass only what the user said: projectName, nextStage (site visit or quoting), owner, dates as YYYY-MM-DD, and address only if the lead has none. Everything else null.",
  input: convertInput,
  permission: "lead:write",
  deferred: false,
  validate: async (input) => {
    asConvert({ ...input, projectName: input.projectName ?? "-" }); // checks the other fields now; the name is checked once it's filled in
    const lead = await LeadModel.findById(input.leadId).lean();
    if (!lead) throw notFound("Lead");
    if (lead.status === "CONVERTED") throw rule(`${lead.name} (${lead.code}) is already a project`);
    // A project needs a full site address: the lead's, or one given here (convert saves it onto the lead).
    const address = input.address ? composeAddress(input.address) : hasStructuredAddress(lead) ? composeAddress(lead) : null;
    const known = Object.fromEntries(ADDRESS.map((k) => [k, (lead[k] as string | null | undefined) ?? null]));
    const owner = input.projectOwner ?? lead.assignedTo ?? null;
    // The same fields, labels, hint and stages as the app's convert dialog.
    const inputs: AssistantCardInput[] = [
      { key: "projectName", label: "Project name", kind: "text", value: input.projectName, hint: "e.g. Rahman Residence, Full Fit-out", ...fromUser(input.projectName) },
      { key: "nextStage", label: "Next stage", kind: "choice", options: [...CONVERT_STAGES], optionLabels: CONVERT_STAGES.map((s) => PROJECT_STAGE_LABEL[s]), value: input.nextStage ?? "SITE_VISIT", ...fromUser(input.nextStage) },
      ...(address ? [] : [{ key: "address", label: "Site address", kind: "address" as const, prefill: known, ...(Object.values(known).some(Boolean) ? { from: "lead" } : {}) }]),
      { key: "projectOwner", label: "Project owner", kind: "text", value: owner, optional: true, ...(input.projectOwner ? { from: "your message" } : owner ? { from: "lead" } : {}) },
      { key: "targetStart", label: "Target start", kind: "date", value: input.targetStart, optional: true, ...fromUser(input.targetStart) },
      { key: "targetHandover", label: "Target handover", kind: "date", value: input.targetHandover, optional: true, ...fromUser(input.targetHandover) },
    ];
    return {
      title: `Create project from ${lead.name} (${lead.code})`,
      lines: [
        { label: "Client", value: `${lead.name} · ${lead.phone}` },
        ...(address ? [{ label: "Site address", value: `${address} (${input.address ? "from your message" : "from lead"})` }] : []),
      ],
      changes: [],
      missing: [...(input.projectName ? [] : ["Project name"]), ...(address ? [] : ["Site address"])],
      inputs,
      link: `/leads/${input.leadId}?convert=1`,
    } satisfies Card;
  },
  apply: async (input) => {
    const { projectId } = await leads.convert(new Types.ObjectId(input.leadId), asConvert(input));
    const project = (await ProjectModel.findById(projectId).select("code name siteAddress").lean())!;
    await audit("assistant.lead_converted", "project", project._id, { leadId: input.leadId }, project._id);
    return { projectId, siteAddress: project.siteAddress, done: `Project ${project.code} created: ${project.name}.`, link: `/projects/${projectId}` };
  },
});
