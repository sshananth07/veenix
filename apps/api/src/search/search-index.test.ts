import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { SEARCH_INDEX_DEFINITION, searchIndexMissing } from "./search";

describe("searchIndexMissing", () => {
  it("reports a collection with no search index", async () => {
    await mongoose.connection.createCollection("no_search_index");
    expect(await searchIndexMissing("no_search_index")).toBe(true);
  });

  it("is satisfied once the index exists, before it finishes building", async () => {
    await mongoose.connection.createCollection("with_search_index");
    await mongoose.connection.collection("with_search_index").createSearchIndex({ name: "search_entries", definition: SEARCH_INDEX_DEFINITION });
    expect(await searchIndexMissing("with_search_index")).toBe(false);
  });
});
