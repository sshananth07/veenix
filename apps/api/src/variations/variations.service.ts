import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import { voAmount, type VoInput, type VoStatus } from "@veenix/shared";
import { findSub } from "../common/fields";
import { notFound, rule } from "../common/errors";
import { afterCommit, tx } from "../common/tx";
import { audit } from "../audit/audit";
import { nextCode } from "../counters/counters";
import { changed } from "../live/live";
import { claim, removeObject } from "../storage/storage";
import { contractSstBps } from "../billing/billing.service";
import { loadProject } from "../projects/project.model";
import { QuotationModel } from "../quotations/quotation.model";
import { VariationOrderModel } from "./variation-order.model";

type Id = Types.ObjectId;

async function loadVo(id: Id) {
  const vo = await VariationOrderModel.findById(id);
  if (!vo) throw notFound("Variation order");
  return vo;
}

/** What a VO form saves. The SST-inclusive amount is worked out here, never sent by the browser. */
async function voFields(projectId: Id, input: VoInput) {
  const project = await loadProject(projectId);
  if (input.bomItemId && !findSub(project.bomItems, input.bomItemId)) throw rule("Choose a valid BOM line");
  const { file, ...fields } = input;
  const { amount } = voAmount(input.price, await contractSstBps(projectId));
  const upload = file ? await claim(file, "vo") : null;
  return { ...fields, amount, ...(upload ? { attachmentPath: upload.path, attachmentName: upload.name } : {}) };
}

const touched = (projectId: Id) => changed({ kind: "project", projectId: String(projectId) });

@Injectable()
export class VariationsService {
  async create(projectId: Id, input: VoInput) {
    return tx(async () => {
      if (!(await QuotationModel.exists({ projectId, status: "ACCEPTED" }))) throw rule("Variation orders start once the client has signed a quotation");
      const [vo] = await VariationOrderModel.create([{ ...(await voFields(projectId, input)), projectId, code: await nextCode("VO"), status: "DRAFT" }]);
      touched(projectId);
      return { id: String(vo._id) };
    });
  }

  /** A draft can be changed freely. Once it's with the client, withdraw it and raise a new one. */
  async update(id: Id, input: VoInput) {
    await tx(async () => {
      const vo = await loadVo(id);
      if (vo.status !== "DRAFT") throw rule("Only a draft variation order can be edited");
      const before = vo.amount;
      vo.set(await voFields(vo.projectId, input));
      await vo.save();
      await audit("vo.updated", "variation_order", vo._id, { from: before, to: vo.amount }, vo.projectId);
      touched(vo.projectId);
    });
  }

  async send(id: Id) {
    const vo = await loadVo(id);
    if (vo.status !== "DRAFT") throw rule("Only a draft variation order can be sent to the client");
    vo.status = "CLIENT_REVIEW";
    await vo.save();
    await audit("vo.sent", "variation_order", vo._id, { amount: vo.amount }, vo.projectId);
    touched(vo.projectId);
  }

  /** The client signed: adds the VO's payment milestone and raises the contract value, once. */
  async accept(id: Id, input: { signedBy: string | null }) {
    await tx(async () => {
      const vo = await loadVo(id);
      if (vo.status === "ACCEPTED") throw rule("This variation order is already signed");
      if (vo.status !== "CLIENT_REVIEW") throw rule("Send the variation order to the client before recording their signature");
      const project = await loadProject(vo.projectId);
      const signedBy = input.signedBy ?? project.clientName;
      vo.set({ status: "ACCEPTED", signedBy, signedAt: new Date() });
      await vo.save();
      project.milestones.push({ seq: project.milestones.length + 1, name: `${vo.code} - variation`, trigger: "On completion of this VO", pct: null, amount: vo.amount, status: "PENDING_SIGNOFF" });
      project.contractValue += vo.amount;
      await project.save();
      await audit("vo.accepted", "variation_order", vo._id, { amount: vo.amount, signedBy }, vo.projectId);
      touched(vo.projectId);
    });
  }

  /** The client said no. Nothing is added to the contract. */
  reject(id: Id, input: { reason: string | null }) {
    return this.close(id, "REJECTED", input.reason, ["CLIENT_REVIEW"], "Only a variation order that's with the client can be rejected");
  }

  /** We took it back, before or after sending. */
  withdraw(id: Id, input: { reason: string | null }) {
    return this.close(id, "WITHDRAWN", input.reason, ["DRAFT", "CLIENT_REVIEW"], "A signed or closed variation order can't be withdrawn");
  }

  /** A withdrawn VO never touched the contract, so it can go. The audit log keeps that it existed. */
  async remove(id: Id) {
    await tx(async () => {
      const vo = await loadVo(id);
      if (vo.status !== "WITHDRAWN") throw rule("Only a withdrawn variation order can be deleted. Withdraw it first.");
      await VariationOrderModel.deleteOne({ _id: vo._id });
      await audit("vo.deleted", "variation_order", vo._id, { code: vo.code, title: vo.title, amount: vo.amount, reason: vo.closedReason ?? null }, vo.projectId);
      const file = vo.attachmentPath;
      if (file) afterCommit(() => removeObject(file));
      touched(vo.projectId);
    });
  }

  private async close(id: Id, status: VoStatus, reason: string | null, from: VoStatus[], refusal: string) {
    const vo = await loadVo(id);
    if (!from.includes(vo.status as VoStatus)) throw rule(refusal);
    vo.set({ status, closedAt: new Date(), closedReason: reason });
    await vo.save();
    await audit(`vo.${status.toLowerCase()}`, "variation_order", vo._id, { amount: vo.amount, reason }, vo.projectId);
    touched(vo.projectId);
  }
}
