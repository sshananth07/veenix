import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { styles } from "./styles";
import { Letterhead, MetaGrid, Footer } from "./Letterhead";
import { bankTransferLine, formatCurrency, formatDate } from "@veenix/shared";

interface InvoicePdfProps {
  company: { companyName: string; companyAddress: string; companyReg: string; companyPhone: string; bankName: string; bankAccountName: string; bankAccount: string };
  invoice: {
    code: string;
    invoiceDate: Date;
    dueDate: Date | null;
    amount: number;
    sstAmount: number;
    status: string;
    eInvoiceUuid: string | null;
    eInvoiceUrl: string | null;
    eInvoiceValidatedAt: Date | null;
  };
  /** The validation link as a QR code (data URL), once LHDN has validated the invoice. */
  qr?: string | null;
  milestoneName: string;
  project: { name: string; clientName: string; siteAddress: string };
  sstBps: number;
}

export function InvoicePdf({ company, invoice, qr, milestoneName, project, sstBps }: InvoicePdfProps) {
  const total = invoice.amount + invoice.sstAmount;
  const bank = bankTransferLine(company);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Letterhead company={company} docTitle="Tax Invoice" docCode={invoice.code} badge={invoice.status.replace("_", " ")} />

        <MetaGrid
          items={[
            { label: "Bill To", value: project.clientName },
            { label: "Project", value: project.name },
            { label: "Site Address", value: project.siteAddress },
            { label: "Invoice Date", value: formatDate(invoice.invoiceDate) },
            { label: "Payment Due", value: formatDate(invoice.dueDate) },
            { label: "Milestone", value: milestoneName },
          ]}
        />

        <View style={styles.table}>
          <View style={styles.tableHeaderRow}>
            <Text style={[styles.th, styles.colDesc]}>Description</Text>
            <Text style={[styles.th, styles.colTotal]}>Amount (RM)</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.td, styles.colDesc]}>{milestoneName}</Text>
            <Text style={[styles.td, styles.colTotal]}>{formatCurrency(invoice.amount)}</Text>
          </View>
        </View>

        <View style={styles.totalsBlock}>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>Subtotal</Text>
            <Text style={styles.totalsValue}>{formatCurrency(invoice.amount)}</Text>
          </View>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>{`SST @ ${sstBps / 100}%`}</Text>
            <Text style={styles.totalsValue}>{formatCurrency(invoice.sstAmount)}</Text>
          </View>
          <View style={styles.grandTotalRow}>
            <Text style={styles.grandTotalLabel}>Total Due</Text>
            <Text style={styles.grandTotalValue}>{formatCurrency(total)}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>How to Pay</Text>
          <Text style={styles.bodyText}>
            {bank ? `${bank}. ` : ""}Please quote {invoice.code} as the payment reference. DuitNow QR and FPX also accepted on request.
          </Text>
        </View>

        {invoice.eInvoiceUrl && (
          <View style={[styles.section, { flexDirection: "row", gap: 12, alignItems: "center" }]}>
            {qr && <Image src={qr} style={{ width: 72, height: 72 }} />}
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>LHDN MyInvois e-Invoice</Text>
              <Text style={styles.bodyText}>Validated{invoice.eInvoiceValidatedAt ? ` on ${formatDate(invoice.eInvoiceValidatedAt)}` : ""}. UUID {invoice.eInvoiceUuid}</Text>
              <Text style={styles.bodyText}>Scan the code or visit {invoice.eInvoiceUrl} to verify.</Text>
            </View>
          </View>
        )}

        <Footer text={`${company.companyName} — ${company.companyReg}`} />
      </Page>
    </Document>
  );
}

interface CreditNotePdfProps {
  company: InvoicePdfProps["company"];
  creditNote: { code: string; issuedAt: Date; amount: number; sstAmount: number; sstBps: number; reason: string | null };
  invoice: { code: string; invoiceDate: Date } | null;
  milestoneName: string;
  project: InvoicePdfProps["project"];
}

/** Reverses a voided invoice in full, so the client's account and the firm's SST return net to nil. */
export function CreditNotePdf({ company, creditNote: cn, invoice, milestoneName, project }: CreditNotePdfProps) {
  const total = cn.amount + cn.sstAmount;
  const against = invoice ? `${invoice.code} dated ${formatDate(invoice.invoiceDate)}` : "";
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Letterhead company={company} docTitle="Credit Note" docCode={cn.code} />

        <MetaGrid
          items={[
            { label: "Credit To", value: project.clientName },
            { label: "Project", value: project.name },
            { label: "Site Address", value: project.siteAddress },
            { label: "Credit Note Date", value: formatDate(cn.issuedAt) },
            { label: "Original Invoice", value: against },
            { label: "Milestone", value: milestoneName },
          ]}
        />

        <View style={styles.table}>
          <View style={styles.tableHeaderRow}>
            <Text style={[styles.th, styles.colDesc]}>Description</Text>
            <Text style={[styles.th, styles.colTotal]}>Amount (RM)</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.td, styles.colDesc]}>{`Reverses ${against || "the original invoice"} in full: ${milestoneName}`}</Text>
            <Text style={[styles.td, styles.colTotal]}>{formatCurrency(cn.amount)}</Text>
          </View>
        </View>

        <View style={styles.totalsBlock}>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>Subtotal</Text>
            <Text style={styles.totalsValue}>{formatCurrency(cn.amount)}</Text>
          </View>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>{`SST @ ${cn.sstBps / 100}%`}</Text>
            <Text style={styles.totalsValue}>{formatCurrency(cn.sstAmount)}</Text>
          </View>
          <View style={styles.grandTotalRow}>
            <Text style={styles.grandTotalLabel}>Total Credited</Text>
            <Text style={styles.grandTotalValue}>{formatCurrency(total)}</Text>
          </View>
        </View>

        {cn.reason && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Reason</Text>
            <Text style={styles.bodyText}>{cn.reason}</Text>
          </View>
        )}

        <Footer text={`${company.companyName} — ${company.companyReg}`} />
      </Page>
    </Document>
  );
}
