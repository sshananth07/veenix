import { beforeEach, describe, expect, it, vi } from "vitest";
import { redis } from "../common/redis";
import { asOrg, newId } from "../../test/ctx";
import { spendKey, sttCostMicros } from "../assistant/limits";
import { AiUsageModel } from "../assistant/models";
import { transcribe } from "./stt";

const create = vi.fn();
vi.mock("openai", () => ({
  default: class {
    audio = { transcriptions: { create } };
  },
  toFile: vi.fn(async (b: Buffer) => b),
}));
vi.mock("../config/env", async (importOriginal) => ({ env: { ...(await importOriginal<typeof import("../config/env")>()).env, OPENAI_API_KEY: "test", STT_API_KEY: "" } }));

const audio = Buffer.from("OggS");
const usage = { type: "tokens" as const, input_tokens: 300, output_tokens: 20, total_tokens: 320, input_token_details: { audio_tokens: 260, text_tokens: 40 } };

beforeEach(() => create.mockReset());

describe("voice note transcription", () => {
  it("adds its cost to today's spend and keeps a usage row", async () => {
    create.mockResolvedValue({ text: " tiling done ", usage });
    const org = newId();
    expect(await asOrg(org, () => transcribe(audio, "audio/ogg; codecs=opus"))).toEqual({ text: "tiling done" });
    expect(Number(await redis.get(spendKey(String(org))))).toBe(sttCostMicros(usage));
    expect(await asOrg(org, () => AiUsageModel.find().lean())).toMatchObject([{ model: "gpt-transcribe", micros: sttCostMicros(usage), usage }]);
  });

  it("records nothing when the response carries no usage", async () => {
    create.mockResolvedValue({ text: "ok" });
    const org = newId();
    await asOrg(org, () => transcribe(audio, "audio/ogg"));
    expect(await redis.get(spendKey(String(org)))).toBeNull();
    expect(await asOrg(org, () => AiUsageModel.countDocuments())).toBe(0);
  });
});
