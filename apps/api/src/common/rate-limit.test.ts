import { describe, expect, it } from "vitest";
import { newId } from "../../test/ctx";
import { userRateLimit } from "./rate-limit";

describe("userRateLimit", () => {
  it("counts a tighter route on its own, so other requests can't use up its limit", async () => {
    const user = newId();
    for (let i = 0; i < 25; i++) await userRateLimit(user, "ProjectsController.list");
    for (let i = 0; i < 20; i++) await userRateLimit(user, "AssistantController.send", 20);
    await expect(userRateLimit(user, "AssistantController.send", 20)).rejects.toThrow("Too many requests");
    await expect(userRateLimit(user, "ProjectsController.list")).resolves.toBeUndefined();
  });
});
