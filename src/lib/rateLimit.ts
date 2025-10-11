import "server-only";
import { redis } from "./redis";

/**
 * Rate limit a request based on a key.
 * Uses Redis INCR with EXPIRE for sliding window rate limiting.
 * 
 * @param key - The rate limit key (e.g., "rl:192.168.1.1/api/login/POST")
 * @param limit - Maximum number of requests allowed
 * @param windowSec - Time window in seconds
 * @returns true if the request is allowed, false if rate limit exceeded
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowSec: number
): Promise<boolean> {
  const tx = redis.multi();
  tx.incr(key);
  tx.expire(key, windowSec);
  const res = await tx.exec(); // [[null, count], [null, 1]]
  const count = Number(res?.[0]?.[1] ?? 0);
  return count <= limit;
}

/**
 * Build a rate limit key from IP, path, and method.
 * 
 * @param ip - The client IP address
 * @param path - The request path
 * @param method - The HTTP method
 * @returns The rate limit key (e.g., "rl:192.168.1.1/api/login/POST")
 */
export function buildRateLimitKey(
  ip: string,
  path: string,
  method: string
): string {
  return `rl:${ip}${path}/${method}`;
}

