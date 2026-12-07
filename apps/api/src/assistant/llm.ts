import OpenAI from "openai";
import { env } from "../config/env";
import { clearOutage } from "../ops/outage";

let client: OpenAI | undefined;

/** No key configured. status 401, like a key OpenAI rejects, so jobs give up at once instead of retrying. */
export class NoApiKeyError extends Error {
  readonly status = 401;
}

/** The only file that talks to the LLM vendor. */
export async function createMessage(params: OpenAI.Responses.ResponseCreateParamsNonStreaming): Promise<OpenAI.Responses.Response> {
  if (!env.OPENAI_API_KEY) throw new NoApiKeyError("OPENAI_API_KEY is not set, so the assistant can't reply");
  client ??= new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 60_000, maxRetries: 1 });
  const response = await client.responses.create(params);
  void clearOutage("ai");
  return response;
}
