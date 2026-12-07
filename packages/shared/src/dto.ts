import type { AttentionItem } from "./attention";
import type { BomCost, Readiness } from "./bom";
import type {
  InvoiceStatus, LeadStatus, MilestoneStatus, PerformedBy, PoMilestoneStatus, PoStatus,
  ProjectStage, QuotationStatus, VoStatus,
} from "./enums";
import type { Sen } from "./money";
import type { Role } from "./permissions";
import type { QuotationTotals } from "./quotation";
import type { Room } from "./room";
import type { TicketCategory, TicketPriority } from "./schemas/tickets";

export type Id = string;

// ---- Leads -------------------------------------------------------------------
export interface LeadActivityDto { id: Id; note: string; author: string; authorId: Id | null; createdAt: Date }
export interface LeadDto {
  id: Id; code: string; name: string; phone: string; email: string | null; source: string; campaign: string | null;
  propertyType: string | null; builtUpArea: string | null; budgetMin: Sen | null; budgetMax: Sen | null;
  addressLine1: string | null; addressLine2: string | null; addressLine3: string | null; postcode: string | null;
  city: string | null; state: string | null; siteAddress: string | null; targetStart: string | null;
  assignedTo: string | null; status: LeadStatus; surveyAt: Date | null; createdAt: Date;
}
export interface LeadDetailDto extends LeadDto { activities: LeadActivityDto[]; project: { id: Id; code: string; name: string } | null }
export interface LeadListDto {
  leads: (LeadDto & { project: { id: Id } | null })[];
  counts: { open: number; converted: number; all: number };
  total: number; page: number; pages: number; pageSize: number;
}

// ---- Vendors -----------------------------------------------------------------
export interface VendorDto {
  id: Id; name: string; type: string | null; registrationNo: string | null; contactPerson: string | null;
  phone: string | null; email: string | null; location: string | null; experienceYears: number | null;
  active: boolean; jobsCount: number; notes: string | null;
}

/** GET /v1/org/einvoice (null until saved once). Secrets are never returned, only whether they are stored. */
export interface EinvoiceSettingsDto {
  enabled: boolean; environment: "preprod" | "prod"; tin: string; brn: string; sstNo: string | null; msicCode: string; businessActivity: string;
  phone: string; addressLine1: string; addressLine2: string | null; addressLine3: string | null; postcode: string; city: string; state: string;
  clientId: string; hasClientSecret: boolean; hasCertificate: boolean; certificateSubject: string | null; certificateExpiresAt: Date | null;
}

// ---- Projects and BOM --------------------------------------------------------
export interface AssigneeDto { userId: Id; role: "project_manager" | "site_staff"; name: string; email: string }
export interface ProjectDto {
  id: Id; code: string; name: string; clientName: string; clientPhone: string | null; clientEmail: string | null;
  clientTin: string | null; clientIdType: "NRIC" | "PASSPORT" | "BRN" | "ARMY" | null; clientIdNo: string | null;
  addressLine1: string | null; addressLine2: string | null; addressLine3: string | null; postcode: string | null;
  city: string | null; state: string | null; siteAddress: string; propertyType: string | null; builtUpArea: string | null;
  budgetMin: Sen | null; budgetMax: Sen | null; campaign: string | null; surveyAt: Date | null; photoPath: string | null;
  contractValue: Sen; targetStart: Date | null; targetHandover: Date | null; pmName: string | null; siteName: string | null;
  stage: ProjectStage; stageEnteredAt: Date; cancelReason: string | null; createdAt: Date; leadId: Id | null;
  /** Set by Mark handed over. The defects period (months) dates the retention milestone. */
  handoverAt: Date | null; defectsMonths: number;
  /** Set while cancelled: when and by whom. Reopen goes back to the stage before. */
  cancelledAt: Date | null; cancelledBy: string | null;
  /** The last automatic stage move while it still stands (to === stage), for the notice with Undo. */
  stageAuto: { from: ProjectStage; to: ProjectStage; cause: string; at: Date } | null;
  /** This job's SST rate in basis points; null follows the firm's (pricing.sstBps on the detail). */
  sstBps: number | null;
  assignees: AssigneeDto[];
}
export interface WorkItemDto { id: Id; seq: number; name: string; description: string | null }
export interface BomMaterialDto { id: Id; name: string; qty: number; unit: string; unitCost: Sen; total: Sen }
export interface BomItemDto {
  id: Id; workItemId: Id | null; seq: number; workPackage: string; description: string | null; qty: number; unit: string;
  unitCost: Sen; estTotal: Sen; performedBy: PerformedBy; materials: BomMaterialDto[]; awarded: { poId: Id; amount: Sen } | null;
}

// ---- Procurement -------------------------------------------------------------
export interface RfqQuoteRevisionDto {
  id: Id; round: number; quotedPrice: Sen; leadTimeDays: number; warrantyMonths: number; notes: string | null;
  attachmentPath: string | null; attachmentName: string | null; receivedAt: Date; createdAt: Date;
}
export interface RfqQuoteDto {
  id: Id; rfqId: Id; vendorId: Id; requestedAt: Date; receivedAt: Date | null; quotedPrice: Sen; leadTimeDays: number;
  warrantyMonths: number; notes: string | null; attachmentPath: string | null; attachmentName: string | null; selected: boolean;
  revisions: RfqQuoteRevisionDto[];
}
export interface RfqDto { id: Id; code: string; projectId: Id; bomItemId: Id; quantity: string; respondBy: Date | null; note: string | null; createdAt: Date }
export interface PoMilestoneDto {
  id: Id; poId: Id; seq: number; label: string; pct: number; amount: Sen; status: PoMilestoneStatus; invoiceNo: string | null;
  invoiceDate: Date | null; invoicePath: string | null; invoiceName: string | null; paidAmount: Sen | null; paidDate: Date | null;
  method: string | null; bankRef: string | null; paidFrom: string | null;
  /** Every payment made against it, oldest first. Empty on milestones paid before part payments existed. */
  payments: { id: Id; amount: Sen; paidDate: Date; method: string; bankRef: string | null }[];
}
export interface PurchaseOrderDto {
  id: Id; code: string; projectId: Id; rfqId: Id | null; vendorId: Id; description: string; qty: string; amount: Sen;
  issueDate: Date; deliveryBy: Date | null; remarks: string | null; status: PoStatus;
  /** Set once CANCELLED: the award was withdrawn so the package could go to another vendor. */
  cancelledAt?: Date | null; cancelReason?: string | null;
}

// ---- Quotations, VOs, billing, files -----------------------------------------
export interface QuotationLineDto {
  id: Id; bomItemId: Id | null; workItemName: string | null; workPackage: string; qty: number; unit: string;
  bomCost: Sen; markupPct: number; clientPrice: Sen; seq: number;
}
export interface QuotationTermDto { id: Id; seq: number; name: string; trigger: string; pct: number; retention: boolean }
export interface QuotationEventDto { id: Id; type: string; note: string | null; createdAt: Date }
export interface QuotationDto {
  id: Id; code: string; revision: number; projectId: Id; status: QuotationStatus; createdAt: Date; sentAt: Date | null;
  viewedAt: Date | null; acceptedAt: Date | null; signedBy: string | null;
  /** The SST rate this version was priced at, in basis points. */
  sstBps: number;
  /** Off the lines' subtotal, before SST. */
  discount: Sen;
  validUntil: Date | null;
}
export interface VariationOrderDto {
  id: Id; code: string; projectId: Id; title: string | null; description: string; reason: string | null; raisedBy: string | null;
  amount: Sen; status: VoStatus; raisedAt: Date; bomItemId: Id | null; programmeImpact: string | null;
  attachmentPath: string | null; attachmentName: string | null;
  /** What the variation costs the firm; null on VOs from before cost was captured. */
  cost: Sen | null;
  /** Before SST; null on VOs from before cost and price were captured. */
  price: Sen | null;
  signedBy: string | null; signedAt: Date | null;
  /** Rejected or withdrawn: when, and why if given. */
  closedAt: Date | null; closedReason: string | null;
}
export interface PaymentMilestoneDto { id: Id; projectId: Id; seq: number; name: string; trigger: string; pct: number | null; amount: Sen; status: MilestoneStatus;
  /** The retention held back for the defects period; dueDate is set from the handover. */
  retention: boolean; dueDate: Date | null;
  /** Received so far, SST included. Null on milestones paid before part payments existed. */
  paidAmount: Sen | null;
}
export interface ClientPaymentDto {
  id: Id; amount: Sen; receivedAt: Date; method: string; reference: string | null; recordedByName: string | null; reversedAt: Date | null;
}
export interface InvoiceDto {
  id: Id; code: string; milestoneId: Id; invoiceDate: Date; dueDate: Date | null; amount: Sen; sstAmount: Sen; sstBps: number; status: InvoiceStatus;
  /** Every payment recorded, reversed ones included, oldest first. */
  payments: ClientPaymentDto[];
  /** Received so far, SST included (reversed payments excluded). */
  paidAmount: Sen;
  eInvoiceStatus: "NOT_SUBMITTED" | "SUBMITTED" | "VALID" | "INVALID" | "CANCELLED";
  eInvoiceUuid: string | null; eInvoiceValidatedAt: Date | null;
  /** LHDN's public validation link (also the QR code's content), once VALID. */
  eInvoiceUrl: string | null; eInvoiceErrors: string[] | null;
  /** Set once VOID, with the credit note that reversed it (null when MyInvois cancelled it within 72 hours instead). */
  voidedAt: Date | null; voidReason: string | null; creditNote: CreditNoteDto | null;
}
export interface CreditNoteDto {
  id: Id; code: string; issuedAt: Date; amount: Sen; sstAmount: Sen;
  eInvoiceStatus: InvoiceDto["eInvoiceStatus"]; eInvoiceErrors: string[] | null;
}
export interface ProjectFileDto { id: Id; projectId: Id; name: string; path: string; size: number; contentType: string; createdAt: Date }

// ---- Composites --------------------------------------------------------------
/** The project page payload, without the computed fields. Pure functions (attention, procurement) take this. */
export interface ProjectCore extends ProjectDto {
  workItems: WorkItemDto[];
  bomItems: BomItemDto[];
  rfqs: (RfqDto & { bomItem: BomItemDto; quotes: (RfqQuoteDto & { vendor: VendorDto })[] })[];
  /** Live POs only; cancelled ones are in cancelledPurchaseOrders, kept on record. */
  purchaseOrders: (PurchaseOrderDto & { vendor: VendorDto; rfq: RfqDto | null; milestones: PoMilestoneDto[] })[];
  cancelledPurchaseOrders?: ProjectCore["purchaseOrders"];
  quotations: (QuotationDto & { lineItems: QuotationLineDto[]; events: QuotationEventDto[]; terms: QuotationTermDto[]; totals: QuotationTotals; termAmounts: Sen[] })[];
  variationOrders: (VariationOrderDto & { bomItem: BomItemDto | null })[];
  /** invoice is the live one; voidedInvoices are earlier ones voided for this milestone, oldest first. */
  milestones: (PaymentMilestoneDto & { invoice: InvoiceDto | null; voidedInvoices?: InvoiceDto[] })[];
  files: ProjectFileDto[];
}
/** GET /v1/projects/:id */
export interface ProjectDetailDto extends ProjectCore {
  costs: Record<Id, BomCost>;
  readiness: Readiness;
  attention: AttentionItem[];
  pricing: { defaultMarkupPct: number; minMarkupPct: number; sstBps: number };
  einvoiceEnabled: boolean;
  /** How the client pays by bank transfer, from Settings. Null until the firm saves an account number. */
  bankTransfer: string | null;
}
/** GET /v1/projects */
export type ProjectListItemDto = ProjectDto & { milestones: PaymentMilestoneDto[]; purchaseOrders: PurchaseOrderDto[] };

/** GET /v1/vendors */
export interface VendorListDto { vendors: (VendorDto & { purchaseOrders: PurchaseOrderDto[] })[]; trades: string[] }
/** GET /v1/vendors/:id */
export interface VendorDetailDto extends VendorDto {
  purchaseOrders: (PurchaseOrderDto & { project: ProjectDto; rfq: (RfqDto & { bomItem: BomItemDto | null }) | null; milestones: PoMilestoneDto[] })[];
  rfqQuotes: (RfqQuoteDto & { rfq: RfqDto & { project: ProjectDto; bomItem: BomItemDto | null } })[];
}

// ---- Organization, members, me -----------------------------------------------
export interface OrgDto {
  id: Id; companyName: string; companyReg: string; companyAddress: string; companyPhone: string; logoPath: string | null;
  bankName: string; bankAccountName: string; bankAccount: string; swiftCode: string | null;
  defaultMarkupPct: number; minMarkupPct: number; sstBps: number;
}
export interface MeDto {
  user: { id: Id; name: string; email: string; platformRole: "superadmin" | null; avatarUrl: string | null };
  memberships: { orgId: Id; companyName: string; role: Role }[];
  /** A superadmin's live read-only view-as session (AD-5), or null. */
  viewAs: { orgId: Id; companyName: string; expiresAt: Date } | null;
  /** Organizations the user still belongs to that are suspended or being deleted. */
  inactiveOrgs: { orgId: Id; companyName: string }[];
}
/** A firm as the platform operator sees it. State and setup progress are derived on read. */
export interface PlatformFirmDto {
  id: Id; companyName: string; state: "invited" | "active" | "suspended" | "deleting"; members: number;
  lastActivityAt: Date | null; ownerInvite: string | null; createdAt: Date;
  /** When a firm marked for deletion is purged; null otherwise. */
  deleteAt: Date | null;
  setup: { companyDetails: boolean; sstRate: boolean; vendor: boolean; lead: boolean; quotationSent: boolean };
}
/** A firm's latest data export. Links are short-lived and made fresh on every read. */
export interface FirmExportDto {
  state: "none" | "running" | "ready" | "failed"; requestedAt: Date | null; error: string | null; prefix: string | null;
  records: { url: string } | null; files: { name: string; url: string }[];
}
/** A banner a member sees on every page until the operator clears it. */
export interface AnnouncementDto { id: Id; text: string; createdAt: Date }
/** companyName is null for an announcement to every firm. */
export interface PlatformAnnouncementDto extends AnnouncementDto { orgId: Id | null; companyName: string | null; clearedAt: Date | null }
/** A background job that gave up, as the platform lists it. No payload: it can hold client details. */
export interface FailedJobDto { id: Id; orgId: Id; companyName: string; type: string; attempts: number; lastError: string | null; failedAt: Date }
/** One service on the platform health page. Public /health shows none of this, only whether the required ones are up. */
export interface ServiceHealthDto { service: string; up: boolean; required: boolean; detail: string }
/** Counts for the operator sidebar's badges. Percentages are of the OpenAI budget, null when none is set. */
export interface PlatformSummaryDto {
  firms: number; openTickets: number; failedJobs: number; budgetPct: number | null; projectedPct: number | null;
  servicesDown: { required: number; optional: number };
}
/** Tokens and estimated spend (US$ millionths, from Veenix's price table) for a slice of a month. */
export interface UsageTotals { micros: number; input: number; cached: number; output: number }
/** This Malaysia month's AI use across firms, for the operator only. */
export interface PlatformUsageDto {
  month: string; total: UsageTotals; projectedMicros: number; budgetMicros: number | null; budgetPct: number | null;
  firms: (UsageTotals & {
    orgId: Id; companyName: string; allowanceMicros: number; allowancePct: number;
    byDay: { day: string; micros: number }[]; byModel: (UsageTotals & { model: string })[];
  })[];
}
/** A firm's AI use this month as a whole percent of its allowance. Firms never see money or tokens. */
export interface AiUsageDto { pct: number }
export type TicketStatus = "open" | "waiting" | "resolved";
export interface TicketSummaryDto { id: Id; number: string; title: string; status: TicketStatus; source: "app" | "veenbot"; raisedByName: string; category: TicketCategory; createdAt: Date; lastMessageAt: Date; lastReply: { side: "firm" | "platform"; name: string } }
export interface TicketAttachmentDto { name: string; url: string }
/** What the firm sees between messages: a ticket closed, reopened, or handed back to them. */
export interface TicketActivityDto { kind: "resolved" | "reopened" | "waiting"; at: Date; by: string; side: "firm" | "platform" }
export interface TicketDto extends TicketSummaryDto {
  /** Whether the signed-in person is emailed about this ticket. */
  following: boolean;
  activity: TicketActivityDto[];
  context: { page: string; appVersion: string; browser: string; os: string; failedJobs: { type: string; lastError: string | null; at: Date }[] };
  messages: { side: "firm" | "platform"; authorName: string; body: string; at: Date; attachments: TicketAttachmentDto[] }[];
}
/** What happened to a ticket besides messages. Only the operator sees these. assigned: from/to are names; the others carry the status or priority. */
export interface TicketEventDto { type: "raised" | "status" | "assigned" | "priority"; at: Date; actorName: string; from: string | null; to: string | null }
/** A ticket as the platform operator sees it, with the firm it came from, its triage, history and internal notes. */
export type PlatformTicketSummaryDto = TicketSummaryDto & { orgId: Id; companyName: string };
export type PlatformTicketDto = TicketDto & {
  orgId: Id; companyName: string; priority: TicketPriority; assignee: { id: Id; name: string } | null;
  events: TicketEventDto[]; notes: { authorName: string; body: string; at: Date; attachments: TicketAttachmentDto[] }[];
  conversationId: Id | null;
};
/** The VeenBot chat a ticket was raised from: what the person and the assistant said, nothing else. */
export interface TicketTranscriptDto { messages: { role: "user" | "assistant"; text: string; at: Date }[] }
/** An operator who can be assigned a ticket. */
export interface OperatorDto { id: Id; name: string }
export interface MemberDto { id: Id; userId: Id; name: string; email: string; role: Role; createdAt: Date }
export interface InvitationDto { id: Id; email: string; role: Role; expiresAt: Date; createdAt: Date }

// ---- Dashboard, reports, search ----------------------------------------------
export interface DashboardRowDto {
  key: string; priority: "high" | "medium" | "low"; money: boolean; name: string; sub: string; place: string | null;
  title: string; text: string; status: string;
  target: { kind: "project"; id: Id; tab: string } | { kind: "lead"; id: Id };
}
export interface DashboardDto {
  userName: string;
  kpis: {
    openLeads: number; newLeads7d: number; activeProjects: number; newProjects7d: number;
    contractValue: Sen; signedLast30d: Sen; collected: Sen; collectedPct: number; quotedLeads: number; completedProjects: number;
  };
  leadCounts: Record<LeadStatus, number>;
  /** Every row waiting on someone, most urgent first. Home shows the first few; See all lists them all. */
  rows: DashboardRowDto[];
}
export interface ReportsDto {
  leads: { total: number; converted: number; lost: number; convertedPct: number; winRatePct: number };
  deals: { signedCount: number; avgDeal: Sen; avgDaysToSign: number | null; daysToSignCount: number };
  sources: { source: string; count: number; won: number; pct: number }[];
  margins: { id: Id; name: string; cost: Sen; contract: Sen; profit: Sen; marginPct: number }[];
  vendorSpend: { id: Id; name: string; jobs: number; committed: Sen; paid: Sen }[];
}
export interface SearchResultDto { kind: "lead" | "project" | "vendor" | "quotation" | "po" | "invoice"; refId: Id; projectId: Id | null; title: string; subtitle: string }

// ---- Site updates and tasks --------------------------------------------------
export interface SiteUpdateDto {
  id: Id; projectId: Id; kind: "progress" | "issue" | "material_request" | "delivery"; text: string;
  photos: { name: string; url: string }[]; authorName: string; fromAssistant: boolean; createdAt: Date;
}
export interface TaskDto {
  id: Id; title: string; status: "open" | "done"; dueAt: Date | null; assigneeId: Id | null; assigneeName: string | null;
  projectId: Id | null; projectName: string | null; leadId: Id | null; fromAssistant: boolean; createdAt: Date; doneAt: Date | null;
  /** Set while an open task is in progress; status stays "open", so everything counting open tasks still counts it. */
  startedAt: Date | null;
}
/** Someone a task can be assigned to: an active member, without their email. */
export interface TaskAssigneeDto { userId: Id; name: string }

// ---- Assistant ---------------------------------------------------------------
/** The signed-in user's linked WhatsApp number. `available` is false until Veenix's WhatsApp number is configured. */
export interface WhatsAppLinkDto { available: boolean; phone: string | null; verifiedAt: Date | null; notify: boolean }
/** A field the user fills in on an approval card. */
export interface AssistantCardInput {
  /** A path into the action's input, e.g. "lines.0.totalSen". */
  key: string;
  label: string;
  kind: "money" | "terms" | "address" | "date" | "choice" | "text" | "number";
  /** Prefill, as typed: ringgit "300.00", date "2026-11-05", or one of options. */
  value?: string | null;
  options?: string[];
  /** What to show for each of options, same order. Without it the options are shown as they are. */
  optionLabels?: string[];
  /** Optional, filled on the web card only: never shown on WhatsApp, never in what the model proposes. */
  webOnly?: boolean;
  /** Folded under "More details" and never blocks Approve. Everything else on a card must be filled in. */
  optional?: boolean;
  /** Where the prefill came from, shown beside it: "your message", "lead". None for the app's own defaults. */
  from?: string;
  /** Placeholder for a text field, the same as the app form's hint. */
  hint?: string;
  /** For an address: the parts already known, so only the rest is typed. */
  prefill?: Partial<Record<"addressLine1" | "addressLine2" | "addressLine3" | "postcode" | "city" | "state", string | null>>;
}
export interface AssistantCardDto {
  id: Id; status: "pending" | "applied" | "rejected"; expired: boolean; title: string;
  lines: { label: string; value: string }[]; changes: { label: string; before: string; after: string }[]; missing: string[]; link: string | null;
  /** Fields the user fills in on the card before approving. Money is sent in sen; terms as { label, pct }[]; address as the address parts; date as "YYYY-MM-DD". */
  inputs: AssistantCardInput[];
  /** After approval: what was made, e.g. "Project PRJ-0012 created: …". link then points at it. */
  done: string | null;
  /** After approval: a follow-up the user can start, e.g. "Make it a project". The prompt is sent as their message. */
  next: { label: string; prompt: string } | null;
}
export interface AssistantMessageDto {
  id: Id; role: "user" | "assistant"; text: string; createdAt: Date;
  photos: { name: string; url: string }[];
  documents: { name: string; url: string }[];
  /** Assistant only: approval cards, query tables, applied changes (undoable), and the tools it used. */
  cards: AssistantCardDto[];
  tables: { columns: string[]; rows: string[][] }[];
  changes: { toolCallId: Id; text: string; undone: boolean; undoable: boolean }[];
  steps: { name: string; isError: boolean }[];
  seconds: number | null;
  concepts: ConceptDto[];
}
/** A room concept (spec §7). URLs are short-lived; room is null when the concept is image-only. */
export interface ConceptDto {
  id: Id; name: string; brief: string; status: "generating" | "ready" | "failed"; error: string | null;
  projectId: Id | null; leadId: Id | null; photoUrl: string; imageUrl: string | null; room: Room | null; saved: boolean; createdAt: Date;
  /** The on-demand presentation render (a still dollhouse image). */
  renderStatus: "none" | "generating" | "ready" | "failed"; renderUrl: string | null;
  /** The render's layout (plan 18) differs from the room and can replace it; an earlier room can be put back. */
  canMatchRender: boolean; canRestoreRoom: boolean;
}
export interface AssistantConversationDto { id: Id; title: string; projectId: Id | null; projectName: string | null; messages: AssistantMessageDto[]; busy: boolean }
export interface AssistantConversationListItemDto { id: Id; title: string; projectId: Id | null; projectName: string | null; lastMessageAt: Date }
/** A channel VeenBot can't use right now (WhatsApp sending, or the AI account), shown to every member until a call succeeds. */
export interface AssistantOutageDto { cause: "whatsapp" | "ai"; since: string; text: string }
