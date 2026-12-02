import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { announcementInput } from "@veenix/shared";
import { runWithCtx, setUser } from "../common/context";
import { AnnouncementModel } from "../announcements/announcement.model";
import { AnnouncementsController } from "../announcements/announcements.controller";
import { OrgModel } from "../orgs/org.model";
import { asOrg, newId } from "../../test/ctx";
import { PlatformAnnouncementsController } from "./announcements.controller";

const operator = { id: newId(), email: "op@veenix.my", name: "Op", platformRole: "superadmin" as const };
const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
const platform = new PlatformAnnouncementsController();
const firm = new AnnouncementsController();
const a = newId(), b = newId();
const seen = (org: Types.ObjectId) => asOrg(org, () => firm.list()).then((l) => l.map((x) => x.text));
const post = (text: string, orgId: Types.ObjectId | null) => asOperator(() => platform.post({ text, orgId: orgId && String(orgId) }));

describe("announcements", () => {
  it("validates the text", () => {
    expect(announcementInput.safeParse({ text: "   ", orgId: null }).success).toBe(false);
    expect(announcementInput.safeParse({ text: "x".repeat(501), orgId: null }).success).toBe(false);
    expect(announcementInput.parse({ text: "  Maintenance tonight  ", orgId: null }).text).toBe("Maintenance tonight");
  });

  it("an all-firms post reaches every firm; a one-firm post only that firm; newest first", async () => {
    await OrgModel.create([{ _id: a, companyName: "Alpha Reno", createdBy: operator.id }, { _id: b, companyName: "Beta Build", createdBy: operator.id }]);
    await post("Maintenance tonight 11pm–12am", null);
    await post("Alpha: your invoices are delayed", a);
    await post("Beta only", b);
    expect(await seen(a)).toEqual(["Alpha: your invoices are delayed", "Maintenance tonight 11pm–12am"]);
    expect(await seen(b)).toEqual(["Beta only", "Maintenance tonight 11pm–12am"]);
    await expect(post("Nobody", newId())).rejects.toThrow("Firm not found");
  });

  it("clearing removes it everywhere at once but keeps it on the platform list", async () => {
    const global = await AnnouncementModel.findOne({ orgId: null }).lean();
    await asOperator(() => platform.clear(global!._id));
    expect(await seen(a)).toEqual(["Alpha: your invoices are delayed"]);
    expect(await seen(b)).toEqual(["Beta only"]);
    await expect(asOperator(() => platform.clear(global!._id))).rejects.toThrow("already cleared");
    await expect(asOperator(() => platform.clear(newId()))).rejects.toThrow("Announcement not found");

    const list = await asOperator(() => platform.list());
    expect(list.map((x) => [x.text, x.companyName, !!x.clearedAt])).toEqual([
      ["Beta only", "Beta Build", false],
      ["Alpha: your invoices are delayed", "Alpha Reno", false],
      ["Maintenance tonight 11pm–12am", null, true],
    ]);
  });
});
