# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Staff at interior design and renovation firms in Malaysia: owners, project managers and site staff. The people who see the sign-in page most are existing staff who use Veenix every day. Staff join through invitation links. Firm owners create the account and the company.

## Product Purpose

Veenix runs a renovation job from the first lead to the final invoice. Several firms share one platform and each firm's data is kept separate. It has worked when a firm runs its jobs, quotations and money in Veenix instead of spreadsheets and WhatsApp threads.

## Positioning

It is built for Malaysian renovation firms specifically: Malaysian addresses, SST to the sen, RFQs to vendors, signed quotations and variation orders, and invoices with LHDN MyInvois e-invoicing planned. VeenBot is the assistant in the app and on WhatsApp. It records site work, answers questions about the firm's records, and makes room concepts (a restyled photo plus an editable 3D room). It acts only after the user approves.

## Operating Context

- Work moves from lead → project → work items and BOM (self-performed and outsourced lines) → vendor RFQs and quotes → client quotation (SST, questions, signing) → variation orders → payment terms → invoices.
- Site updates and tasks come from staff, often on phones, often through VeenBot.
- Roles: owners and admins see everything; project managers and site staff see only the projects they are assigned to.
- Every account requires two-step verification.

## Capabilities and Constraints

- Sign-up order: create account (name, email, password of at least 12 characters) → verify email → set up two-factor (authenticator QR) → create company. Invited users accept an invitation instead of creating a company.
- Sign-in order: email and password → two-factor code. Forgot and reset password flows exist.
- Stack: Next.js 16 / React 19, Tailwind 4, Radix primitives, lucide icons, and Three.js already installed. Better Auth handles authentication.
- Money is whole sen and is calculated only on the server.

## Brand Commitments

- Name: Veenix. The assistant is called VeenBot.
- Keep the existing deep indigo primary, which is inspired by Salesforce Lightning blue.
- A new Veenix logo may be designed, but it is used only on the sign-in and sign-up pages for now. The rest of the app stays unchanged.

## Evidence on Hand

- Real product surfaces to show: projects, quotations, site updates, tasks, VeenBot chat, and the 3D room concept viewer with CC0 materials (`public/materials`) and glTF props (`public/models`).
- There are no customer names, logos, testimonials, usage numbers or pricing. Do not invent any.

## Product Principles

- Show the real work, not promises: the product's own artifacts are the proof.
- Respect daily users: signing in must stay fast and frictionless for people who do it every day.
- Approval before action: VeenBot proposes and the person decides.
- Built for Malaysia: local language (including Malay and Manglish), local tax, local paperwork.
