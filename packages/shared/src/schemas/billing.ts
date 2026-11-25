import { z } from "zod";
import { CLIENT_PAYMENT_METHODS } from "../enums";
import { optText, positiveSen } from "./common";
import { clientTerms } from "./quotations";

export const scheduleInput = z.strictObject({ terms: clientTerms });

/** A payment the client made against an invoice: the whole balance or part of it. */
export const clientPaymentInput = z.strictObject({
  amount: positiveSen,
  receivedAt: z.coerce.date({ error: "Enter the date the payment came in" }),
  method: z.enum(CLIENT_PAYMENT_METHODS, { error: "Choose how the client paid" }),
  reference: optText(80),
});

/** Voiding a wrong invoice: the reason goes on the credit note (and to LHDN when it cancels an e-invoice). */
export const voidInvoiceInput = z.strictObject({
  reason: z.string({ error: "Say why the invoice is being voided" }).trim().min(1, "Say why the invoice is being voided").max(300),
});
