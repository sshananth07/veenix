import { describe, expect, it } from "vitest";
import { documentEmail, inviteEmail, noticeEmail, resetPasswordEmail, welcomeEmail } from "./email";

describe("emails", () => {
  it("escapes what users type, in the HTML only", () => {
    const e = documentEmail({ type: "quotation", filename: "QT-0142.pdf", projectName: "Tan <kitchen>", message: `Hi "Mr Tan"\n<script>x</script>`, firm: { name: "Teguh & Sons", phone: "012-345 6789" }, sender: "Lim" });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(e.html).toContain("Hi &quot;Mr Tan&quot;<br>");
    expect(e.html).toContain("Teguh &amp; Sons");
    expect(e.text).toContain(`<script>x</script>`); // plain text needs no escaping
    expect(e.subject).toBe("QT-0142 from Teguh & Sons");
    expect(e.html).toContain(`href="tel:0123456789"`);
  });

  it("keeps a plain-text twin with every link", () => {
    const e = resetPasswordEmail({ name: null, url: "https://app.example/reset?token=abc" });
    expect(e.text).toContain("Hi there");
    expect(e.text).toContain("Choose a new password: https://app.example/reset?token=abc");
    expect(e.text).not.toContain("<");
  });

  it("loads artwork from the web origin and reads the role as words", () => {
    const w = welcomeEmail({ name: "Aisyah", origin: "https://app.example" });
    expect(w.html).toContain(`src="https://app.example/illustrations/email/welcome.png"`);
    const i = inviteEmail({ origin: "https://app.example", companyName: "Teguh", inviterName: "Lim", role: "project_manager", link: "https://app.example/invite/t", days: 7 });
    expect(i.text).toContain("Lim has invited you to join as Project manager.");
  });

  it("stays well under Gmail's 102 KB clipping limit", () => {
    const n = noticeEmail({ subject: "s", title: "t", body: "x".repeat(2000), button: { href: "https://a", label: "Open" } });
    expect(Buffer.byteLength(n.html)).toBeLessThan(20_000);
  });
});
