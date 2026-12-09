import { Logger } from "@nestjs/common";
import nodemailer from "nodemailer";
import { env } from "../config/env";
import { enqueue, registerJob } from "../jobs/jobs";
import { getObject } from "../storage/storage";
import { DocumentModel } from "../documents/document.model";

export interface MailJob {
  to: string;
  subject: string;
  text: string;
  /** The HTML version; without it the mail goes as plain text (ops alerts). */
  html?: string;
  replyTo?: string;
  attachments?: { filename: string; key: string; contentType: string }[];
  /** Set when the mail delivers a document, so plan 07 can record the outcome. */
  documentId?: string;
}

const log = new Logger("Mail");
const transport = nodemailer.createTransport(env.SMTP_URL);

export async function sendMailNow(job: MailJob) {
  const attachments = await Promise.all((job.attachments ?? []).map(async (a) => ({ filename: a.filename, content: await getObject(a.key), contentType: a.contentType })));
  await transport.sendMail({ from: env.MAIL_FROM, to: job.to, replyTo: job.replyTo, subject: job.subject, text: job.text, html: job.html, attachments });
  if (job.documentId) {
    await DocumentModel.updateOne({ _id: job.documentId }, { $push: { sends: { channel: "email", to: job.to } } });
  }
}

/** Throws when the mail server can't be reached or refuses the login; for the health check. */
export const mailReady = () => transport.verify();

/** Queues an email in the caller's transaction. */
export const queueMail = (job: MailJob) => enqueue("mail.send", job);

/** Queues one email per OPS_ALERT_EMAIL address. With none set it logs instead, so nothing fails for lack of an address. */
export async function mailOps(subject: string, text: string) {
  const to = env.OPS_ALERT_EMAIL.split(",").map((s) => s.trim()).filter(Boolean);
  if (!to.length) return log.error(`${subject}. Set OPS_ALERT_EMAIL to be emailed about this.`);
  for (const address of to) await queueMail({ to: address, subject, text });
}

registerJob<MailJob>("mail.send", sendMailNow);
