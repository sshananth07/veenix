import { beforeAll, describe, expect, it } from "vitest";
import { claim, ensureBucket, getObject, newKey, putObject, rememberUpload } from "./storage";
import { asOrg, newId } from "../../test/ctx";

const org = newId(), me = newId(), colleague = newId();
const as = <T>(fn: () => Promise<T>, userId = me) => asOrg(org, fn, { userId });
/** A file uploaded the way the browser does it: presigned for this member, then stored. */
const uploaded = (body: Buffer, userId = me) => as(async () => {
  const key = newKey("quotes", ".pdf");
  await rememberUpload(key);
  await putObject(key, body, "application/pdf");
  return key;
}, userId);
const pdf = Buffer.from("%PDF-1.7 test");

describe("storage claim", () => {
  beforeAll(() => ensureBucket());

  it("accepts a real PDF in this org's folder", async () => {
    const key = await uploaded(pdf);
    const r = await as(() => claim({ key, name: "quote.pdf" }, "quotes"));
    expect(r).toMatchObject({ path: key, name: "quote.pdf", contentType: "application/pdf" });
  });

  it("rejects a fake PDF and deletes it", async () => {
    const key = await uploaded(Buffer.from("MZ not a pdf"));
    await expect(as(() => claim({ key, name: "evil.pdf" }, "quotes"))).rejects.toThrow('"evil.pdf" is not a real PDF file');
    await expect(as(() => claim({ key, name: "evil.pdf" }, "quotes"))).rejects.toThrow("The upload didn't finish");
  });

  it("rejects another organization's key", async () => {
    const key = await asOrg(newId(), async () => newKey("quotes", ".pdf"));
    await expect(as(() => claim({ key, name: "x.pdf" }, "quotes"))).rejects.toThrow("Upload a PDF");
  });

  it("rejects a key another member uploaded, or one already stored on a record, and leaves the file alone", async () => {
    const theirs = await uploaded(pdf, colleague);
    await expect(as(() => claim({ key: theirs, name: "x.pdf" }, "quotes"))).rejects.toThrow("The upload didn't finish");

    const onRecord = await as(async () => newKey("quotes", ".pdf")); // stored without a presign, as server-made files are
    await putObject(onRecord, pdf, "application/pdf");
    await expect(as(() => claim({ key: onRecord, name: "x.pdf" }, "quotes"))).rejects.toThrow("The upload didn't finish");

    expect((await getObject(theirs)).length).toBe(pdf.length);
    expect((await getObject(onRecord)).length).toBe(pdf.length);
  });

  it("reuse claims a key the server already holds for this member", async () => {
    const key = await as(async () => newKey("quotes", ".pdf"));
    await putObject(key, pdf, "application/pdf");
    expect(await as(() => claim({ key, name: "q.pdf" }, "quotes", { reuse: true }))).toMatchObject({ path: key });
  });
});
