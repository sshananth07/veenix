import Link from "next/link";
import { ADDRESS, COMPANY, CONTACT_EMAIL, EFFECTIVE } from "../company";

export const metadata = { title: "Privacy notice · Veenix" };

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy notice</h1>
      <p className="text-muted-foreground">Effective {EFFECTIVE}</p>

      <p>
        Veenix is run by {COMPANY}, {ADDRESS} (&quot;we&quot;, &quot;us&quot;). This notice explains what personal data Veenix holds, why, who it goes to and
        what you can ask of us, as the Personal Data Protection Act 2010 (PDPA) requires.
      </p>

      <h2>1. Two kinds of data, two roles</h2>
      <ul>
        <li>
          <strong>Your account.</strong> When you or your firm sign up, we decide how that data is used, so we are its data controller.
        </li>
        <li>
          <strong>What your firm records about others.</strong> Firms enter details of their clients, leads and vendors into Veenix. The firm decides what
          goes in and why, so the firm is the data controller and we process that data on the firm&apos;s behalf. If you are a homeowner or vendor and a
          firm uses Veenix for your job, your first contact for questions about your data is that firm. We will help them answer you.
        </li>
      </ul>

      <h2>2. What we collect</h2>
      <ul>
        <li><strong>Account:</strong> your name, email, password (stored only as a one-way hash), two-factor sign-in settings, your role in the firm, and sign-in sessions with the IP address and browser they came from.</li>
        <li><strong>Firm:</strong> company name, address, registration and tax numbers, logo, and e-invoicing credentials if you turn e-invoicing on (stored encrypted).</li>
        <li>
          <strong>Job records your firm enters:</strong> leads and clients (name, phone, email, site address, property type, budget), identity and tax
          numbers needed for e-invoices, site photos, quotations, variation orders, invoices and payments, vendors and their contacts, tasks, updates and
          documents.
        </li>
        <li><strong>VeenBot:</strong> what you ask the assistant, the documents and photos you give it, its answers, and room concept images it makes. If your firm links WhatsApp, the messages and voice notes staff send to the Veenix number.</li>
        <li><strong>Support:</strong> tickets, their attachments, your browser and app version, and a VeenBot conversation if you attach one.</li>
        <li><strong>Records of activity:</strong> who changed money, roles and sign-in settings, and when; error logs.</li>
      </ul>
      <p>We use only the cookies needed to keep you signed in. Veenix has no advertising or analytics trackers.</p>

      <h2>3. Why we use it</h2>
      <ul>
        <li>To run the service: sign you in, store your firm&apos;s work, make documents and send the emails you ask for.</li>
        <li>To keep accounts secure: two-factor sign-in, spotting misuse, and a record of sensitive changes.</li>
        <li>To answer support requests and fix problems.</li>
        <li>To meet legal duties, such as submitting e-invoices to LHDN when your firm turns that on.</li>
      </ul>
      <p>We do not sell personal data, and we do not use your firm&apos;s records to train AI models.</p>

      <h2>4. Who it goes to</h2>
      <p>We share data only with the service providers who run Veenix for us, under contract, and only what each needs:</p>
      <ul>
        <li><strong>Vercel</strong> (application hosting, Singapore region)</li>
        <li><strong>MongoDB Atlas</strong> (database, Singapore)</li>
        <li><strong>Upstash</strong> (temporary cache, Singapore)</li>
        <li><strong>Cloudflare</strong> (file storage for photos and documents)</li>
        <li><strong>[Email provider]</strong> (sending emails)</li>
        <li>
          <strong>OpenAI</strong> (United States): what you send VeenBot, including documents and photos, to answer you and make concept images. OpenAI
          does not train its models on data sent through its business API, and keeps it for at most 30 days to detect abuse.
        </li>
        <li><strong>Meta (WhatsApp)</strong>: only if your firm links WhatsApp, for messages to and from the Veenix number.</li>
        <li><strong>LHDN MyInvois</strong>: only if your firm turns on e-invoicing; the buyer and invoice details the law requires.</li>
      </ul>
      <p>
        Some of these providers keep data outside Malaysia. We use providers bound by contract to protect it to a standard at least as strong as the
        PDPA. We may also disclose data when the law requires it.
      </p>

      <h2>5. Our staff&apos;s access</h2>
      <p>
        A small number of Veenix staff can open a firm&apos;s account, read-only, to give support or investigate a problem. Each session lasts at most an
        hour, can&apos;t change anything, and is logged with who looked at which firm and when. Staff also read support tickets and anything attached to
        them.
      </p>

      <h2>6. How long we keep it</h2>
      <ul>
        <li>For as long as your firm&apos;s account is open.</li>
        <li>
          When a firm&apos;s account is deleted, it is locked at once and its data is erased within 30 days. Ask us for an export first. Your firm is
          responsible for keeping the records tax law requires (usually 7 years).
        </li>
        <li>Sign-in sessions expire after 12 hours without use.</li>
      </ul>

      <h2>7. Security</h2>
      <p>
        Every account uses two-factor sign-in. Data is encrypted in transit, credentials are encrypted at rest, and people see only the projects their
        role allows. If a breach is likely to harm you, we will tell you and the Personal Data Protection Commissioner as the law requires.
      </p>

      <h2>8. Your choices and rights</h2>
      <p>You can ask us to:</p>
      <ul>
        <li>give you a copy of your personal data, or send it to you in a machine-readable form</li>
        <li>correct data that is wrong or out of date</li>
        <li>stop or limit using it, or withdraw your consent, where that doesn&apos;t stop us meeting a legal duty</li>
      </ul>
      <p>
        Most account details can be changed on your profile page. For anything else, email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We
        reply within 21 days and don&apos;t charge for it. If you are not satisfied, you can complain to the Personal Data Protection Commissioner
        (Jabatan Perlindungan Data Peribadi).
      </p>
      <p>
        Your name, email and password are required to create an account; without them we can&apos;t provide Veenix. Everything else is up to you and
        your firm.
      </p>

      <h2>9. Changes and contact</h2>
      <p>
        We will post changes here and email account owners about important ones before they take effect. Questions go to our data protection officer
        at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Veenix is a business tool and isn&apos;t meant for anyone under 18.
      </p>
      <p>
        See also our <Link href="/terms">terms of service</Link>.
      </p>
    </>
  );
}
