import "server-only";
import nodemailer from "nodemailer";
import type { Email } from "@veenix/shared";

const transport = nodemailer.createTransport(process.env.SMTP_URL);

export async function sendMail(to: string, m: Email) {
  await transport.sendMail({ from: process.env.MAIL_FROM, to, ...m });
}
