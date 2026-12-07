import { randomInt } from "node:crypto";
import { Types } from "mongoose";
import type { WhatsAppLinkDto } from "@veenix/shared";
import { ctx } from "../common/context";
import { AppError } from "../common/errors";
import { redis } from "../common/redis";
import { env } from "../config/env";
import { WhatsAppLinkModel } from "./link.model";
import { normalizePhone } from "./phone";

const CODE_TTL_S = 600;
const codeKey = (code: string) => `walink:${code}`;
// Any WhatsApp number may send "LINK <code>", so the code is the whole secret: 32^8 ≈ 10^12 values keeps guessing
// from many numbers hopeless. No 0/O or 1/I, so it can be read off the screen and typed on a phone.
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const LINK_CODE =/^[2-9A-HJ-NP-Z]{8}$/;
const newCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

/**
 * An 8-character code for the signed-in member, sent from their phone as "LINK <code>".
 * Sign-in requires MFA, so a valid code proves an MFA-verified session asked for this link.
 */
export async function startLink(): Promise<{ code: string; waUrl: string }> {
  if (!env.WHATSAPP_NUMBER) throw new AppError("UNAVAILABLE", "WhatsApp isn't set up for Veenix yet.", 503);
  const { userId, orgId } = ctx();
  for (;;) {
    const code = newCode();
    if (await redis.set(codeKey(code), JSON.stringify({ userId, orgId }), "EX", CODE_TTL_S, "NX")) {
      return { code, waUrl: `https://wa.me/${env.WHATSAPP_NUMBER}?text=LINK%20${code}` };
    }
  }
}

/** Called by the webhook for "LINK <code>". Single use. False when the code is wrong or expired, or the number belongs to someone else. */
export async function confirmLink(rawPhone: string, typed: string): Promise<boolean> {
  const phone = normalizePhone(rawPhone);
  const code = typed.toUpperCase(); // typed on a phone, maybe in lower case
  const stored = phone && LINK_CODE.test(code) ? await redis.getdel(codeKey(code)) : null;
  if (!phone || !stored) return false;
  const { userId, orgId } = JSON.parse(stored) as { userId: string; orgId: string };
  const taken = await WhatsAppLinkModel.exists({ phone, userId: { $ne: userId } });
  if (taken) return false;
  await WhatsAppLinkModel.deleteMany({ userId, phone: { $ne: phone } }); // one phone per user: a new number replaces the old one
  try {
    await WhatsAppLinkModel.updateOne(
      { phone },
      { $set: { userId: new Types.ObjectId(userId), activeOrgId: new Types.ObjectId(orgId), verifiedAt: new Date() } },
      { upsert: true },
    );
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return false; // another user linked this number at the same moment
    throw e;
  }
  return true;
}

export async function unlink() {
  await WhatsAppLinkModel.deleteOne({ userId: ctx().userId });
}

export async function myLink(): Promise<WhatsAppLinkDto> {
  const link = await WhatsAppLinkModel.findOne({ userId: ctx().userId }).lean();
  return { available: !!env.WHATSAPP_NUMBER, phone: link?.phone ?? null, verifiedAt: link?.verifiedAt ?? null, notify: link?.notify ?? true };
}

/** Morning summaries and task reminders on or off. */
export async function setNotify(notify: boolean) {
  await WhatsAppLinkModel.updateOne({ userId: ctx().userId }, { $set: { notify } });
}
