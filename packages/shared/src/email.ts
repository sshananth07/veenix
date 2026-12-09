// HTML emails, each with a plain-text twin built from the same parts so the two never drift.
// Table layout and inline styles only: Gmail strips <style> blocks and SVG, Outlook ignores flex and padding on <a>.
// ponytail: hand-rolled HTML, no React Email. Move to it if the templates outgrow these few parts.

export interface Email {
  subject: string;
  html: string;
  text: string;
}

type Part =
  | { kind: "hero"; src: string; alt: string; width: number; height: number }
  | { kind: "title"; text: string; sub?: string; center?: boolean }
  | { kind: "p"; text: string; muted?: boolean; center?: boolean }
  | { kind: "checks"; intro: string; items: [lead: string, rest: string][] }
  | { kind: "card"; label: string; title: string; rows: [string, string][] }
  | { kind: "attachment"; filename: string }
  | { kind: "button"; href: string; label: string; center?: boolean }
  | { kind: "fallback"; href: string };

type Head = { kind: "veenix" } | { kind: "firm"; name: string; contact: string };

const INDIGO = "#213082", AMBER = "#D97706", INK = "#1D2433", MUTED = "#5B6478", LINE = "#E3E7F2";
const FONT = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Every value that reaches the HTML goes through this: messages and names are typed by users. */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);
const lines = (s: string) => escapeHtml(s).replace(/\r?\n/g, "<br>");

const row = (inner: string, pad = "0 40px") => `<tr><td style="padding:${pad}">${inner}</td></tr>`;

function partHtml(p: Part): string {
  switch (p.kind) {
    case "hero":
      return row(`<img src="${escapeHtml(p.src)}" alt="${escapeHtml(p.alt)}" width="${p.width}" height="${p.height}" style="display:block;margin:0 auto;border:0;width:${p.width}px;max-width:100%;height:auto">`, "24px 40px 0");
    case "title":
      {
      const align = p.center ? "center" : "left";
      return row(`<h1 style="margin:0;font-size:${p.center ? 26 : 24}px;line-height:1.25;color:${INK};text-align:${align}">${escapeHtml(p.text)}</h1>${p.sub ? `<p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:${MUTED};text-align:${align}">${escapeHtml(p.sub)}</p>` : ""}`, "28px 40px 0");
    }
    case "p":
      return row(`<p style="margin:0;font-size:${p.muted ? 14 : 15}px;line-height:1.6;color:${p.muted ? MUTED : INK}${p.center ? ";text-align:center" : ""}">${lines(p.text)}</p>`, "20px 40px 0");
    case "checks":
      return row(`<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:${INK}">${escapeHtml(p.intro)}</p>` + p.items.map(([lead, rest]) =>
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr><td width="20" valign="top" style="padding-top:1px"><div style="width:20px;height:20px;line-height:20px;border-radius:10px;background:#FEF3C7;color:#B45309;font-size:12px;font-weight:700;text-align:center">&#10003;</div></td><td style="padding-left:12px;font-size:15px;line-height:1.5;color:${INK}"><strong>${escapeHtml(lead)}</strong> ${escapeHtml(rest)}</td></tr></table>`).join(""), "28px 40px 0");
    case "card":
      return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #DCE1EA;border-radius:8px;border-collapse:separate"><tr><td style="padding:16px 20px;background:#F4F6FB;border-radius:8px 8px 0 0"><div style="font-size:12px;font-weight:600;letter-spacing:0.6px;color:${INDIGO}">${escapeHtml(p.label.toUpperCase())}</div><div style="margin-top:4px;font-size:16px;font-weight:600;color:${INK}">${escapeHtml(p.title)}</div></td></tr>` +
        p.rows.map(([k, v]) => `<tr><td style="padding:10px 20px;border-top:1px solid #EEF0F4;font-size:14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="color:${MUTED}">${escapeHtml(k)}</td><td align="right" style="color:${INK}">${escapeHtml(v)}</td></tr></table></td></tr>`).join("") + "</table>", "24px 40px 0");
    case "attachment":
      return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px dashed #C7CEDD;border-radius:8px;border-collapse:separate"><tr><td style="padding:12px 16px;font-size:14px;color:${INK}"><strong>${escapeHtml(p.filename)}</strong><br><span style="font-size:12px;color:${MUTED}">Attached PDF</span></td></tr></table>`, "16px 40px 0");
    case "button":
      return row(`<table role="presentation" cellpadding="0" cellspacing="0"${p.center ? ` align="center"` : ""}><tr><td bgcolor="${INDIGO}" style="border-radius:6px"><a href="${escapeHtml(p.href)}" style="display:inline-block;padding:14px 32px;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none">${escapeHtml(p.label)}</a></td></tr></table>`, "28px 40px 4px");
    case "fallback":
      return row(`<div style="padding:14px 16px;background:#F4F6FB;border-radius:8px;font-size:12px;line-height:1.6;color:${MUTED}">Button not working? Paste this link into your browser:<br><a href="${escapeHtml(p.href)}" style="color:${INDIGO};word-break:break-all">${escapeHtml(p.href)}</a></div>`, "20px 40px 0");
  }
}

function partText(p: Part): string {
  switch (p.kind) {
    case "hero": return "";
    case "title": return p.sub ? `${p.text}\n${p.sub}` : p.text;
    case "p": return p.text;
    case "checks": return `${p.intro}\n${p.items.map(([a, b]) => `- ${a} ${b}`).join("\n")}`;
    case "card": return `${p.label}: ${p.title}\n${p.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}`;
    case "attachment": return `Attached: ${p.filename}`;
    case "button": return `${p.label}: ${p.href}`;
    case "fallback": return "";
  }
}

function headHtml(h: Head): string {
  if (h.kind === "veenix") {
    return row(`<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="32" height="32" bgcolor="${INDIGO}" style="border-radius:6px;color:#FFFFFF;font-size:18px;font-weight:700;text-align:center;line-height:32px">V</td><td style="padding-left:10px;font-size:20px;font-weight:700;color:${INDIGO}">Veenix</td></tr></table>`, "24px 40px 8px");
  }
  const initials = h.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return `<tr><td style="padding:24px 40px;border-bottom:1px solid ${LINE}"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="44" height="44" bgcolor="#FEF3C7" style="border-radius:8px;color:#92400E;font-size:17px;font-weight:700;text-align:center;line-height:44px">${escapeHtml(initials)}</td><td style="padding-left:14px"><div style="font-size:18px;font-weight:700;color:${INK}">${escapeHtml(h.name)}</div>${h.contact ? `<div style="margin-top:2px;font-size:13px;color:${MUTED}">${escapeHtml(h.contact)}</div>` : ""}</td></tr></table></td></tr>`;
}

function render(o: { subject: string; preview: string; head: Head; parts: Part[]; footer: string }): Email {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(o.subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#EEF0F4"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(o.preview)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#EEF0F4"><tr><td align="center" style="padding:32px 12px">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #DCE1EA;border-radius:8px;border-collapse:separate;font-family:${FONT};color:${INK}">` +
    `<tr><td height="4" bgcolor="${o.head.kind === "veenix" ? AMBER : INDIGO}" style="font-size:0;line-height:0;border-radius:8px 8px 0 0">&nbsp;</td></tr>` +
    headHtml(o.head) + o.parts.map(partHtml).join("") +
    `<tr><td style="padding:32px 0 0"></td></tr><tr><td style="padding:20px 40px;border-top:1px solid ${LINE};background:#F8F9FB;border-radius:0 0 8px 8px;font-size:12px;line-height:1.6;color:${MUTED};text-align:center">${lines(o.footer)}</td></tr>` +
    `</table></td></tr></table></body></html>`;
  const text = [o.head.kind === "firm" ? `${o.head.name}${o.head.contact ? `\n${o.head.contact}` : ""}` : "", ...o.parts.map(partText), o.footer]
    .filter(Boolean).join("\n\n");
  return { subject: o.subject, html, text };
}

const VEENIX_FOOTER = "Veenix · Quotes, jobs and invoices for renovation firms";
const hi = (name: string | null | undefined) => `Hi ${name?.trim() || "there"}`;

export function welcomeEmail(o: { name: string | null; origin: string }): Email {
  return render({
    subject: "Welcome to Veenix",
    preview: "Your jobs, quotes and clients, finally in one place.",
    head: { kind: "veenix" },
    parts: [
      { kind: "hero", src: `${o.origin}/illustrations/email/welcome.png`, alt: "Someone standing beside a house they're building", width: 440, height: 270 },
      { kind: "title", text: o.name?.trim() ? `Welcome to Veenix, ${o.name.trim()}!` : "Welcome to Veenix!", sub: "Your jobs, quotes and clients, finally in one place.", center: true },
      { kind: "checks", intro: "Now that your account is ready, you can:", items: [
        ["Track every lead", "from first enquiry to signed job."],
        ["Send quotations", "your clients can read on their phone."],
        ["Invoice on time", "with SST worked out for you."],
        ["Bring your team in", "with roles that fit how you work."],
      ] },
      { kind: "button", href: `${o.origin}/`, label: "Get started", center: true },
      { kind: "p", text: "Questions? Just reply to this email.", muted: true, center: true },
    ],
    footer: `You're getting this because you created a Veenix account.\n${VEENIX_FOOTER}`,
  });
}

export function verifyEmail(o: { name: string | null; url: string }): Email {
  return render({
    subject: "Verify your Veenix email",
    preview: "Confirm your email address to finish signing up.",
    head: { kind: "veenix" },
    parts: [
      { kind: "title", text: "Confirm your email" },
      { kind: "p", text: `${hi(o.name)}, thanks for signing up to Veenix. Please confirm this is your email address.` },
      { kind: "button", href: o.url, label: "Confirm my email" },
      { kind: "p", text: "If you didn't create a Veenix account, you can ignore this email.", muted: true },
      { kind: "fallback", href: o.url },
    ],
    footer: `You're getting this because this address was used to sign up to Veenix.\n${VEENIX_FOOTER}`,
  });
}

export function resetPasswordEmail(o: { name: string | null; url: string }): Email {
  return render({
    subject: "Reset your Veenix password",
    preview: "Choose a new password. The link expires in 1 hour.",
    head: { kind: "veenix" },
    parts: [
      { kind: "title", text: "Reset your password" },
      { kind: "p", text: `${hi(o.name)}, someone asked to reset the password for your Veenix account. If that was you, choose a new one below.` },
      { kind: "button", href: o.url, label: "Choose a new password" },
      { kind: "p", text: "The link expires in 1 hour. If you didn't ask for this, you can ignore this email and your password stays the same.", muted: true },
      { kind: "fallback", href: o.url },
    ],
    footer: `You're getting this because a password reset was asked for on your Veenix account.\n${VEENIX_FOOTER}`,
  });
}

export function inviteEmail(o: { origin: string; companyName: string; inviterName: string | null; role: string; link: string; days: number }): Email {
  const role = o.role.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const who = o.inviterName?.trim() || "Your team";
  return render({
    subject: `You're invited to ${o.companyName} on Veenix`,
    preview: `${who} has invited you to join as ${role}.`,
    head: { kind: "veenix" },
    parts: [
      { kind: "hero", src: `${o.origin}/illustrations/email/invite.png`, alt: "Two people joining hands as a team", width: 217, height: 220 },
      { kind: "title", text: `Join ${o.companyName} on Veenix`, sub: `${who} has invited you to join as ${role}.`, center: true },
      { kind: "checks", intro: "Once you accept, you can:", items: [
        ["See the jobs", "you're working on, all in one list."],
        ["Share site files", "and photos with the rest of the team."],
        ["Keep client notes", "where everyone can find them."],
      ] },
      { kind: "button", href: o.link, label: "Accept invitation", center: true },
      { kind: "p", text: `The link works once and expires in ${o.days} days. Not expecting this? You can safely ignore it.`, muted: true, center: true },
    ],
    footer: `You're getting this because ${who === "Your team" ? "someone" : who} invited you to ${o.companyName}.\n${VEENIX_FOOTER}`,
  });
}

const DOC_LABEL: Record<string, string> = {
  quotation: "Quotation", invoice: "Invoice", "credit-note": "Credit note", po: "Purchase order",
  rfq: "Request for quotation", "rfq-bundle": "Requests for quotation", vo: "Variation order",
};

/** A document a firm sends to its client or supplier: branded as the firm, Veenix only in the footer. */
export function documentEmail(o: { type: string; filename: string; projectName: string | null; message: string | null; firm: { name: string; phone: string }; sender: string | null }): Email {
  const code = o.filename.replace(/\.pdf$/i, ""), label = DOC_LABEL[o.type] ?? "Document";
  const sign = o.sender?.trim() ? `Best regards,\n${o.sender.trim()}\n${o.firm.name}` : `Best regards,\n${o.firm.name}`;
  return render({
    subject: `${code} from ${o.firm.name}`,
    preview: `${label} ${code} from ${o.firm.name} is attached.`,
    head: { kind: "firm", name: o.firm.name, contact: o.firm.phone },
    parts: [
      { kind: "p", text: o.message?.trim() || "Please find the document attached." },
      { kind: "card", label: `${label} ${code}`, title: o.projectName || o.firm.name, rows: [] },
      { kind: "attachment", filename: o.filename },
      ...(o.firm.phone ? [{ kind: "button" as const, href: `tel:${o.firm.phone.replace(/[^\d+]/g, "")}`, label: `Call ${o.firm.name}`, center: true }] : []),
      { kind: "p", text: sign },
    ],
    footer: `Reply to this email to reach ${o.firm.name} directly.\nSent with Veenix`,
  });
}

/** Plain updates to people using Veenix: ticket replies, usage warnings. Quiet on purpose, no artwork. */
export function noticeEmail(o: { subject: string; title: string; body: string; button?: { href: string; label: string } }): Email {
  return render({
    subject: o.subject,
    preview: o.body.split("\n")[0]!.slice(0, 120),
    head: { kind: "veenix" },
    parts: [
      { kind: "title", text: o.title },
      { kind: "p", text: o.body },
      ...(o.button ? [{ kind: "button" as const, ...o.button }] : []),
    ],
    footer: `You're getting this because you use Veenix.\n${VEENIX_FOOTER}`,
  });
}
