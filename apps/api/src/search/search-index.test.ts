import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { OrgModel } from "../orgs/org.model";
import { ProjectModel } from "../projects/project.model";
import { asOrg, newId } from "../../test/ctx";
import { ensureSearchReady } from "./reindex";

describe("ensureSearchReady", () => {
  it("creates a missing search index and rebuilds empty entries, then finds nothing to fix", async () => {
    const org = newId();
    await OrgModel.create([{ _id: org, companyName: "T", createdBy: newId() }]);
    // Written straight to the collection, as a seed or migration would: no search entry yet.
    await asOrg(org, () => ProjectModel.create([{ code: "PRJ-S-1", name: "Findable kitchen", clientName: "C" }]));

    expect(await ensureSearchReady()).toEqual(["search index created", "search entries rebuilt for 1 organisation(s)"]);
    // Entries are written after commit, in the background: wait for them rather than a fixed time (slow under the full suite).
    await vi.waitFor(async () => expect(await mongoose.connection.collection("search_entries").countDocuments({ title: "Findable kitchen" })).toBe(1), { timeout: 5000 });

    // Every startup and cron run calls it: an unchanged index isn't updated (that would re-index everything).
    expect(await ensureSearchReady()).toEqual([]);
  });
});
