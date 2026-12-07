import Link from "next/link";
import { ADDRESS, COMPANY, CONTACT_EMAIL, EFFECTIVE } from "../company";

export const metadata = { title: "Terms of service · Veenix" };

export default function TermsPage() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className="text-muted-foreground">Effective {EFFECTIVE}</p>

      <p>
        These terms are an agreement between {COMPANY}, {ADDRESS} (&quot;we&quot;, &quot;us&quot;) and the firm that uses Veenix (&quot;you&quot;). By
        creating an account or using Veenix you accept them on behalf of your firm, and you confirm you are allowed to do so.
      </p>

      <h2>1. The service</h2>
      <p>
        Veenix helps renovation firms in Malaysia run their jobs: leads, quotations, projects, variation orders, invoices, vendors, tasks, and an
        assistant (VeenBot). Veenix is in early access: features may change, and we may add, change or remove them as it grows.
      </p>

      <h2>2. Fees</h2>
      <p>
        Veenix is free during early access. If we introduce fees, we will tell account owners at least 30 days before they apply, and you can close
        your account before then without paying anything.
      </p>

      <h2>3. Accounts</h2>
      <ul>
        <li>Each person uses their own account with two-factor sign-in. Don&apos;t share sign-in details.</li>
        <li>The account owner decides who joins the firm and what each person can see and do, and is responsible for what they do in Veenix.</li>
        <li>Tell us at once at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> if you think an account has been misused.</li>
      </ul>

      <h2>4. Your data</h2>
      <ul>
        <li>What your firm puts into Veenix stays yours. You let us store and process it only to run Veenix for you, as our <Link href="/privacy">privacy notice</Link> describes.</li>
        <li>
          For personal data about your clients, leads and vendors, your firm is the data controller and we process it on your behalf. You are
          responsible for having the right to enter it and for telling those people how you use it, as the PDPA requires. We use it only on your
          instructions, keep it secure, and help you answer their requests.
        </li>
        <li>Our staff may view your account read-only to give support, as the privacy notice explains.</li>
      </ul>

      <h2>5. Acceptable use</h2>
      <p>Don&apos;t use Veenix to:</p>
      <ul>
        <li>break the law, or store data you have no right to hold</li>
        <li>try to reach another firm&apos;s data, get around limits or security, or test our security without our written permission</li>
        <li>overload the service, or copy or resell it</li>
        <li>send spam or unlawful content through its email or WhatsApp features</li>
      </ul>

      <h2>6. VeenBot and other AI features</h2>
      <ul>
        <li>VeenBot can be wrong. Check its answers, figures and drafts before you rely on them or send them to anyone.</li>
        <li>Room concept images are illustrations for discussion. They are not designs, measurements or construction drawings.</li>
        <li>What you give VeenBot is sent to OpenAI to produce an answer, as the privacy notice describes.</li>
        <li>We set fair-use limits, such as a daily number of room concepts per firm, and may change them.</li>
      </ul>

      <h2>7. Documents, tax and e-invoicing</h2>
      <p>
        Veenix produces quotations, invoices and e-invoices from the details your firm enters, including the SST rate. Your firm is responsible for
        checking them and for its own tax and legal obligations. Veenix is not tax, legal or accounting advice. E-invoicing and WhatsApp are also
        subject to the terms of LHDN and Meta.
      </p>

      <h2>8. Availability and support</h2>
      <p>
        We work to keep Veenix running and your data safe, but we don&apos;t promise it will always be available or free of errors. Keep your own copy
        of anything you can&apos;t afford to lose. Get help through the Help page in the app.
      </p>

      <h2>9. Suspension and closing your account</h2>
      <ul>
        <li>You can close your firm&apos;s account at any time by contacting us.</li>
        <li>We may suspend or close an account that breaks these terms or puts other users at risk. Where we can, we will warn you first and give you a chance to fix it.</li>
        <li>
          When an account is closed, it is locked at once and its data is erased within 30 days. Ask us for an export before then. If we stop running
          Veenix, we will give at least 30 days&apos; notice so you can export your data.
        </li>
      </ul>

      <h2>10. Liability</h2>
      <ul>
        <li>Veenix is provided as it is, during early access.</li>
        <li>
          As far as the law allows, we are not liable for indirect or consequential loss, such as lost profit, lost jobs or lost data, and our total
          liability to you is limited to [the greater of the fees you paid us in the previous 12 months or RM [amount]].
        </li>
        <li>Nothing in these terms limits liability that cannot be limited by Malaysian law.</li>
      </ul>

      <h2>11. Changes, law and contact</h2>
      <p>
        We may update these terms. We will email account owners about important changes at least 30 days before they take effect; using Veenix after
        that means you accept them. These terms are governed by the laws of Malaysia, and the courts of [Kuala Lumpur] decide disputes. Questions go
        to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </>
  );
}
