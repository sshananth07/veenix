import { Document, Page, Text, View } from "@react-pdf/renderer";
import { formatCurrency, formatDate, splitSstInclusive } from "@veenix/shared";
import { styles } from "./styles";
import { Letterhead, MetaGrid, Footer } from "./Letterhead";

interface VoPdfProps {
  company: { companyName: string; companyAddress: string; companyReg: string; companyPhone: string };
  vo: {
    code: string;
    title: string | null;
    description: string;
    reason: string | null;
    programmeImpact: string | null;
    amount: number;
    price: number | null;
    status: string;
    raisedAt: Date;
    signedBy: string | null;
    signedAt: Date | null;
  };
  project: { name: string; clientName: string; siteAddress: string };
  /** The signed quotation this varies, e.g. "QT-2026-0012 Rev 2". */
  contractRef: string | null;
  sstBps: number;
}

const STATUS: Record<string, string> = { DRAFT: "DRAFT", CLIENT_REVIEW: "FOR SIGNATURE", ACCEPTED: "SIGNED", REJECTED: "REJECTED", WITHDRAWN: "WITHDRAWN" };

export function VoPdf({ company, vo, project, contractRef, sstBps }: VoPdfProps) {
  // VOs from before price was captured only know their SST-inclusive amount.
  const price = vo.price ?? splitSstInclusive(vo.amount, sstBps).exSst;
  const sst = vo.amount - price;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Letterhead company={company} docTitle="Variation Order" docCode={vo.code} badge={STATUS[vo.status] ?? vo.status} />

        <MetaGrid
          items={[
            { label: "Client", value: project.clientName },
            { label: "Project", value: project.name },
            { label: "Site Address", value: project.siteAddress },
            { label: "Raised", value: formatDate(vo.raisedAt) },
            ...(contractRef ? [{ label: "Varies Contract", value: contractRef }] : []),
            ...(vo.reason ? [{ label: "Reason", value: vo.reason }] : []),
          ]}
        />

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{vo.title ?? "Change to the work"}</Text>
          <Text style={styles.bodyText}>{vo.description}</Text>
          {vo.programmeImpact && <Text style={[styles.bodyText, { marginTop: 6 }]}>{`Impact on programme: ${vo.programmeImpact}`}</Text>}
        </View>

        <View style={styles.totalsBlock}>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>Price</Text>
            <Text style={styles.totalsValue}>{formatCurrency(price)}</Text>
          </View>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>{`SST ${sstBps / 100}%`}</Text>
            <Text style={styles.totalsValue}>{formatCurrency(sst)}</Text>
          </View>
          <View style={styles.grandTotalRow}>
            <Text style={styles.grandTotalLabel}>Added to Contract</Text>
            <Text style={styles.grandTotalValue}>{formatCurrency(vo.amount)}</Text>
          </View>
        </View>

        <View style={styles.section} wrap={false}>
          <Text style={styles.sectionTitle}>Client acceptance</Text>
          <Text style={styles.bodyText}>
            By signing, the client agrees to this change and its price. It is added to the contract and invoiced on completion of this work.
          </Text>
          {vo.signedBy ? (
            <Text style={[styles.bodyText, { marginTop: 10 }]}>{`Signed by ${vo.signedBy}${vo.signedAt ? ` on ${formatDate(vo.signedAt)}` : ""}`}</Text>
          ) : (
            <View style={{ flexDirection: "row", gap: 24, marginTop: 28 }}>
              {["Name", "Signature", "Date"].map((label) => (
                <View key={label} style={{ flex: 1, borderTopWidth: 0.5, borderTopColor: "#999", paddingTop: 4 }}>
                  <Text style={styles.muted}>{label}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <Footer text={`${company.companyName} — ${company.companyReg}`} />
      </Page>
    </Document>
  );
}
