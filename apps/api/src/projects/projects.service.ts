import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import { addMonths, bankTransferLine, bomCosts, composeAddress, formatDate, toDateInput, getAttention, isProjectScoped, quotationReadiness, type NewProjectInput, type ProjectDetailDto, type ProjectListItemDto, type ProjectStage, type ProjectUpdateInput } from "@veenix/shared";
import { audit } from "../audit/audit";
import { notFound, rule } from "../common/errors";
import { plain } from "../common/plain";
import { afterCommit, tx } from "../common/tx";
import { claim, removeObject } from "../storage/storage";
import { MembershipModel } from "../orgs/membership.model";
import { ctx } from "../common/context";
import { indexProject } from "../leads/leads.service";
import { nextCode } from "../counters/counters";
import { changed } from "../live/live";
import { PurchaseOrderModel } from "../procurement/purchase-order.model";
import { QuotationModel } from "../quotations/quotation.model";
import { ProjectModel, loadProject, type ProjectDoc } from "./project.model";
import { UserModel } from "../users/user.model";
import { buildCores } from "./core";

/** The one way a hand-made stage change is applied: cancelling always needs a reason, and records who and when. */
async function moveStage(project: ProjectDoc, stage: ProjectStage, cancelReason: string | null) {
  const from = project.stage as ProjectStage;
  if (stage === "CANCELLED" && !cancelReason) throw rule("Give a reason for cancelling");
  if (stage === from) {
    if (stage === "CANCELLED") project.cancelReason = cancelReason;
    return;
  }
  project.set({ stage, stageEnteredAt: new Date(), stageAuto: null });
  if (stage === "CANCELLED") {
    const userId = ctx().userId;
    const by = userId ? ((await UserModel.findById(userId).select("name").lean())?.name ?? null) : null;
    project.set({ cancelReason, cancelledAt: new Date(), cancelledBy: by, stageBeforeCancel: from });
  } else {
    project.set({ cancelReason: null, cancelledAt: null, cancelledBy: null, stageBeforeCancel: null });
  }
}

@Injectable()
export class ProjectsService {
  /** Starts a job with no lead behind it. Staff who only see their own projects are assigned to it, so they can open it. */
  async create(input: NewProjectInput) {
    return tx(async () => {
      const { projectName, clientName, clientPhone, clientEmail, projectOwner, targetStart, targetHandover, propertyType, ...address } = input;
      const { userId, role } = ctx();
      const [project] = await ProjectModel.create([{
        code: await nextCode("PRJ"), name: projectName, clientName, clientPhone, clientEmail, propertyType, ...address, siteAddress: composeAddress(address),
        pmName: projectOwner, stage: "SITE_VISIT", targetStart, targetHandover, leadId: null,
        assignees: userId && role !== "system" && isProjectScoped(role) ? [{ userId, role: "project_manager" }] : [],
      }]);
      indexProject(project);
      await audit("project.created", "project", project._id, { code: project.code }, project._id);
      afterCommit(() => changed({ kind: "project", projectId: String(project._id) }));
      return { projectId: String(project._id) };
    });
  }

  async list(): Promise<ProjectListItemDto[]> {
    const projects = await ProjectModel.find().select("-workItems -bomItems").sort({ createdAt: -1 }).lean();
    const pos = await PurchaseOrderModel.find({ projectId: { $in: projects.map((p) => p._id) }, status: { $ne: "CANCELLED" } }).select("-milestones").lean();
    return projects.map((p) => {
      const d = plain<ProjectListItemDto>(p);
      return { ...d, milestones: d.milestones.map((m) => ({ ...m, projectId: d.id })), purchaseOrders: pos.filter((po) => po.projectId.equals(p._id)).map((po) => plain(po)) } as ProjectListItemDto;
    });
  }

  async detail(id: Types.ObjectId): Promise<ProjectDetailDto> {
    const p = await ProjectModel.findById(id).lean();
    if (!p) throw notFound("Project");
    const { cores: [core], org } = await buildCores([p]);
    const readiness = quotationReadiness(core.workItems, core.bomItems);
    return {
      ...core,
      costs: bomCosts(core.bomItems),
      readiness,
      attention: getAttention(core, readiness),
      pricing: { defaultMarkupPct: org.defaultMarkupPct, minMarkupPct: org.minMarkupPct, sstBps: org.sstBps },
      einvoiceEnabled: !!(org.einvoice as { enabled?: boolean } | null)?.enabled,
      bankTransfer: bankTransferLine(org),
    };
  }

  /** Ports actions/projects.ts updateProject. */
  async update(id: Types.ObjectId, input: ProjectUpdateInput) {
    await tx(async () => {
      const project = await loadProject(id);
      const oldPhoto = project.photoPath;
      const { photo, ...fields } = input;
      if (photo === "remove") project.photoPath = null;
      else if (photo) project.photoPath = (await claim(photo, "photos")).path;
      const { stage, cancelReason, ...rest } = fields;
      const from = project.stage as ProjectStage;
      project.set({ ...rest, siteAddress: composeAddress(fields) });
      await moveStage(project, stage, cancelReason);
      await project.save();
      if (stage !== from) await audit("project.stage", "project", project._id, { from, to: stage, cause: "Edit project" }, project._id);
      if (oldPhoto && oldPhoto !== project.photoPath) afterCommit(() => removeObject(oldPhoto));
      indexProject(project);
    });
  }

  /** Moves a project to another stage without the whole project form. Returns what it was, for undo. */
  async setStage(id: Types.ObjectId, stage: ProjectStage, cancelReason: string | null) {
    return tx(async () => {
      const project = await loadProject(id);
      const previous = { stage: project.stage as ProjectStage, cancelReason: project.cancelReason ?? null, stageEnteredAt: project.stageEnteredAt };
      await moveStage(project, stage, cancelReason);
      await project.save();
      await audit("project.stage", "project", project._id, { from: previous.stage, to: stage }, project._id);
      indexProject(project);
      return { previous };
    });
  }

  /** Mark handed over: records the date, completes the job and dates each retention milestone from the defects period. */
  async handover(id: Types.ObjectId, input: { handoverAt: Date; defectsMonths: number }) {
    await tx(async () => {
      const project = await loadProject(id);
      if (toDateInput(input.handoverAt) > toDateInput(new Date())) throw rule("The handover date can't be in the future");
      if (project.stage === "CANCELLED") throw rule("Reopen the job before marking it handed over");
      const signed = await QuotationModel.findOne({ projectId: project._id, status: "ACCEPTED" }).select("acceptedAt").lean();
      if (signed?.acceptedAt && toDateInput(input.handoverAt) < toDateInput(signed.acceptedAt))
        throw rule(`The handover date can't be before the client signed on ${formatDate(signed.acceptedAt)}`);
      const from = project.stage as ProjectStage;
      await moveStage(project, "COMPLETED", null);
      project.set({ handoverAt: input.handoverAt, defectsMonths: input.defectsMonths });
      for (const m of project.milestones) {
        if (m.retention) m.dueDate = addMonths(input.handoverAt, input.defectsMonths);
        // ponytail: matches the payment by its words ("Handover & keys", due "Handover"); a trigger enum if terms ever need more than text.
        else if (m.status === "NOT_YET_DUE" && /handover|hand over|handing over/i.test(`${m.name} ${m.trigger ?? ""}`)) m.status = "AWAITING_PAYMENT";
      }
      await project.save();
      await audit("project.handover", "project", project._id, { from, to: "COMPLETED", handoverAt: input.handoverAt, defectsMonths: input.defectsMonths }, project._id);
      indexProject(project);
    });
  }

  /** Back to the stage the job was at before it was cancelled. */
  async reopen(id: Types.ObjectId) {
    await tx(async () => {
      const project = await loadProject(id);
      if (project.stage !== "CANCELLED") throw rule("Only a cancelled job can be reopened");
      const to = (project.stageBeforeCancel ?? "SITE_VISIT") as ProjectStage;
      project.set({ stage: to, stageEnteredAt: new Date(), cancelReason: null, cancelledAt: null, cancelledBy: null, stageBeforeCancel: null, stageAuto: null });
      await project.save();
      await audit("project.stage", "project", project._id, { from: "CANCELLED", to, cause: "Reopened" }, project._id);
      indexProject(project);
    });
  }

  /** Puts back the stage setStage replaced, only if nobody has moved the project on since. */
  async restoreStage(id: Types.ObjectId, expected: ProjectStage, previous: { stage: ProjectStage; cancelReason: string | null; stageEnteredAt: Date }) {
    await tx(async () => {
      const project = await loadProject(id);
      if (project.stage !== expected) throw rule("This has changed since. Open it in Veenix.");
      project.set({ stage: previous.stage, cancelReason: previous.cancelReason, stageEnteredAt: new Date(previous.stageEnteredAt) });
      await project.save();
      await audit("project.stage", "project", project._id, { from: expected, to: previous.stage, undo: true }, project._id);
      indexProject(project);
    });
  }

  /** Undoes the last automatic stage move, only if nothing has moved the job since. */
  async undoAutoStage(id: Types.ObjectId) {
    await tx(async () => {
      const project = await loadProject(id);
      const auto = project.stageAuto;
      if (!auto || auto.to !== project.stage) throw rule("There's nothing to undo: the stage has changed since.");
      project.set({ stage: auto.from, stageEnteredAt: auto.enteredAt ?? new Date(), stageAuto: null });
      await project.save();
      await audit("project.stage", "project", project._id, { from: auto.to, to: auto.from, cause: "Undo", undo: true }, project._id);
      indexProject(project);
    });
  }

  /** Hides the automatic-move notice, keeping the stage. */
  async dismissAutoStage(id: Types.ObjectId) {
    await ProjectModel.updateOne({ _id: id }, { $set: { stageAuto: null } });
  }

  /** Who the project is assigned to. Each person must be an active member holding that same role. */
  async setAssignees(id: Types.ObjectId, input: { assignees: { userId: string; role: "project_manager" | "site_staff" }[] }) {
    const members = await MembershipModel.find({ orgId: ctx().orgId, status: "active", userId: { $in: input.assignees.map((a) => new Types.ObjectId(a.userId)) } }).lean();
    for (const a of input.assignees) {
      const m = members.find((x) => String(x.userId) === a.userId);
      if (!m) throw rule("Everyone assigned must be a member of this organization");
      if (m.role !== a.role) throw rule(`That person's role is ${m.role.replace("_", " ")}, not ${a.role.replace("_", " ")}`);
    }
    const project = await loadProject(id);
    project.set("assignees", input.assignees.map((a) => ({ userId: new Types.ObjectId(a.userId), role: a.role })));
    await project.save();
    indexProject(project);
  }
}
