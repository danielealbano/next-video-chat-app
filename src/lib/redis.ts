import "server-only";
import Redis from "ioredis";

declare global {
  // eslint-disable-next-line no-var
  var _redis: Redis | undefined;
}

const redis =
  global._redis ??
  new Redis(process.env.REDIS_URL!, {
    ...(process.env.REDIS_TLS === "true" ? { tls: {} } : {}),
    lazyConnect: false,
  });

if (process.env.NODE_ENV !== "production") global._redis = redis;

export { redis };
