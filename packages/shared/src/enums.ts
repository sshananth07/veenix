export const LEAD_STATUSES = ["NEW", "CONTACTED", "SITE_SURVEY", "QUOTED", "CONVERTED", "LOST"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const PROJECT_STAGES = ["SITE_VISIT", "QUOTING", "WORK_IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const PO_STATUSES = ["ISSUED", "PAID"] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const PO_MILESTONE_STATUSES = ["PENDING", "INVOICED", "PAID"] as const;
export type PoMilestoneStatus = (typeof PO_MILESTONE_STATUSES)[number];

export const QUOTATION_STATUSES = ["DRAFT", "SENT", "VIEWED", "QUESTIONED", "ACCEPTED", "SUPERSEDED"] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
/** Versions that are with the client and waiting on them. */
export const OPEN_QUOTATION_STATUSES: readonly QuotationStatus[] = ["SENT", "VIEWED", "QUESTIONED"];

export const VO_STATUSES = ["DRAFT", "CLIENT_REVIEW", "ACCEPTED", "REJECTED", "WITHDRAWN"] as const;
/** VOs still waiting on the client or on us; rejected and withdrawn ones are closed. */
export const OPEN_VO_STATUSES: VoStatus[] = ["DRAFT", "CLIENT_REVIEW"];
export type VoStatus = (typeof VO_STATUSES)[number];

export const MILESTONE_STATUSES = ["NOT_YET_DUE", "AWAITING_PAYMENT", "PAID", "HELD", "PENDING_SIGNOFF"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const INVOICE_STATUSES = ["ISSUED", "SENT", "PARTIALLY_PAID", "PAID"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const CLIENT_PAYMENT_METHODS = ["Bank transfer", "DuitNow QR", "FPX", "Cheque", "Cash"] as const;
export type ClientPaymentMethod = (typeof CLIENT_PAYMENT_METHODS)[number];

export const PERFORMED_BY = ["OUTSOURCED", "SELF"] as const;
export type PerformedBy = (typeof PERFORMED_BY)[number];

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  SITE_SURVEY: "Site Survey",
  QUOTED: "Quoted",
  CONVERTED: "Converted",
  LOST: "Lost",
};

export const PROJECT_STAGE_LABEL: Record<ProjectStage, string> = {
  SITE_VISIT: "Site Visit",
  QUOTING: "Quoting",
  WORK_IN_PROGRESS: "Work in Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const PROPERTY_TYPES = [
  "Condominium / Apartment",
  "Terrace house",
  "Semi-detached (Semi-D)",
  "Bungalow / Detached",
  "Townhouse",
  "Shop lot",
  "Office",
  "Other",
];

export const LEAD_SOURCES = ["Facebook Ads", "Google Ads", "Instagram", "Referral", "Walk-in", "Other"];

// The suggested ways a line of work is measured. Any other unit the contractor
// types is kept as typed; these are the ones that stay comparable across
// projects. "lot" is a lump sum (quantity is always 1).
export const WORK_UNIT_GROUPS: { label: string; units: { value: string; hint: string }[] }[] = [
  {
    label: "Area",
    units: [
      { value: "sq ft", hint: "Tiling, painting, flooring, ceiling, wall works" },
      { value: "sq m", hint: "Same as sq ft, measured in metres" },
    ],
  },
  {
    label: "Length",
    units: [
      { value: "ft run", hint: "Kitchen cabinets, countertops, skirting, cornices (length along the wall)" },
      { value: "m run", hint: "Same as ft run, measured in metres" },
    ],
  },
  {
    label: "Count",
    units: [
      { value: "point", hint: "Electrical and plumbing points" },
      { value: "unit", hint: "Doors, windows, fixtures, appliances" },
      { value: "set", hint: "A bundled set, e.g. sanitary set, wardrobe set" },
      { value: "nos", hint: "Any other counted item" },
      { value: "trip", hint: "Lorry or roro bin trips, e.g. debris disposal" },
    ],
  },
  {
    label: "Volume",
    units: [
      { value: "cu m", hint: "Concrete, screed, fill, debris carted away" },
      { value: "cu ft", hint: "Same as cu m, measured in feet" },
    ],
  },
  {
    label: "Time",
    units: [
      { value: "day", hint: "Work priced by the day" },
      { value: "week", hint: "Hire priced by the week" },
      { value: "month", hint: "Scaffolding or equipment hire, site supervision" },
    ],
  },
  { label: "Lump sum", units: [{ value: "lot", hint: "One price for the whole job: demolition, a full kitchen package" }] },
];

export const WORK_UNITS = WORK_UNIT_GROUPS.flatMap((g) => g.units.map((u) => u.value));

const UNIT_ALIASES: Record<string, string[]> = {
  "sq ft": ["sqft", "sf", "ft2", "ft²", "square feet", "square foot", "sq feet"],
  "sq m": ["sqm", "m2", "m²", "square metre", "square metres", "square meter", "square meters"],
  // Bare "ft" or "m" could mean area or length, so they're not mapped.
  "ft run": ["running feet", "running foot", "rft"],
  "m run": ["running metre", "running meter", "rm run"],
  point: ["points", "pt", "pts"],
  unit: ["units"],
  set: ["sets"],
  nos: ["no", "pcs", "pc", "piece", "pieces"],
  trip: ["trips", "load", "loads", "lorry", "lorry load", "pull"],
  "cu m": ["m3", "m³", "cbm", "cubic metre", "cubic metres", "cubic meter", "cubic meters"],
  "cu ft": ["cuft", "ft3", "ft³", "cubic feet", "cubic foot"],
  day: ["days"],
  week: ["weeks", "wk", "wks"],
  month: ["months", "mth", "mths", "mo"],
  lot: ["lump sum", "ls", "l/s"],
};

/** Maps how people write units onto WORK_UNITS ("sqft" → "sq ft"). Null when it isn't one of them. */
export function normalizeUnit(raw: string): string | null {
  const k = raw.toLowerCase().replace(/\./g, " ").replace(/\s+/g, " ").trim();
  if (WORK_UNITS.includes(k)) return k;
  const squashed = k.replace(/ /g, "");
  return Object.entries(UNIT_ALIASES).find(([u, a]) => a.includes(k) || u.replace(/ /g, "") === squashed)?.[0] ?? null;
}

export const MATERIAL_UNITS = ["sq ft", "sq m", "ft run", "m run", "pcs", "nos", "box", "bag", "kg", "litre", "pail", "roll", "set", "lot"];

export const VO_REASONS = ["Client request", "Design change", "Site condition", "Additional scope", "Other"];

// ---- Uploads (rules moved from apps/web/lib/uploads.ts) --------------------

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const UPLOAD_PURPOSES = ["quotes", "invoices", "photos", "vo", "files", "logos", "avatars", "attachments"] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

const IMAGE_EXT = [".png", ".jpg", ".jpeg", ".webp"];
const DOCUMENT_EXT = [".pdf", ...IMAGE_EXT];

export const UPLOAD_RULES: Record<UploadPurpose, { exts: string[]; label: string }> = {
  quotes: { exts: DOCUMENT_EXT, label: "Upload a PDF, PNG, JPG or WEBP file" },
  invoices: { exts: DOCUMENT_EXT, label: "Upload a PDF, PNG, JPG or WEBP file" },
  vo: { exts: DOCUMENT_EXT, label: "Upload a PDF, PNG, JPG or WEBP file" },
  photos: { exts: IMAGE_EXT, label: "Upload a PNG, JPG or WEBP image" },
  logos: { exts: IMAGE_EXT, label: "Upload a PNG, JPG or WEBP image" },
  avatars: { exts: IMAGE_EXT, label: "Upload a PNG, JPG or WEBP image" },
  files: { exts: Object.keys(CONTENT_TYPES), label: "Upload a PDF, image, Word or Excel file" },
  // Documents attached in VeenBot chat. An image here is a drawing, read at high detail.
  attachments: { exts: [".pdf", ".docx", ".xlsx", ...IMAGE_EXT], label: "Attach a PDF, Word (.docx), Excel (.xlsx) or image file. Save older .doc or .xls files as .docx or .xlsx first." },
};
