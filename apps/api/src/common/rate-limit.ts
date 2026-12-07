import { AppError } from "./errors";
import { redis } from "./redis";

// ponytail: fixed one-minute window shared through Redis; allows up to 2x the limit across a window boundary. Switch to a sliding window if that matters.
export async function rateLimit(key: string, perMinute: number) {
  const bucket = `rl:${key}:${Math.floor(Date.now() / 60_000)}`;
  const count = await redis.incr(bucket);
  if (count === 1) await redis.expire(bucket, 65);
  if (count > perMinute) throw new AppError("RATE_LIMITED", "Too many requests. Wait a minute and try again.", 429);
}

/**
 * Every request counts toward the user's general allowance. A route with a tighter limit of its own is also counted
 * on its own, so a busy page can't use up the sends, uploads or downloads that tighter limit protects.
 */
export async function userRateLimit(userId: unknown, route: string, own?: number) {
  await rateLimit(`u:${userId}`, 600);
  if (own) await rateLimit(`u:${userId}:${route}`, own);
}
