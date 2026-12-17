import { Redis } from "@upstash/redis";

const INCREMENT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return count
`;

let redisClient;

export function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    throw new Error("Upstash Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.");
  }
  if (!redisClient) {
    redisClient = new Redis({ url, token, enableTelemetry: false });
  }
  return redisClient;
}

export function createStore(namespace) {
  return {
    async get(key, options = {}) {
      const value = await getRedis().get(`${namespace}:${key}`);
      if (value === null || options.type !== "json" || typeof value !== "string") return value;
      return JSON.parse(value);
    },

    async setJSON(key, value, options = {}) {
      const redis = getRedis();
      const storageKey = `${namespace}:${key}`;
      const serialized = JSON.stringify(value);
      const redisOptions = {};
      if (options.onlyIfNew) redisOptions.nx = true;
      if (Number.isSafeInteger(options.expiresInSeconds) && options.expiresInSeconds > 0) {
        redisOptions.ex = options.expiresInSeconds;
      }
      const result = Object.keys(redisOptions).length
        ? await redis.set(storageKey, serialized, redisOptions)
        : await redis.set(storageKey, serialized);
      return { modified: result === "OK" };
    },

    async remove(key) {
      return getRedis().del(`${namespace}:${key}`);
    }
  };
}

/**
 * Atomic fixed-window counter. Returns how many hits the bucket has seen
 * inside the current window (the first hit sets the expiry).
 */
export async function incrementWindow(bucket, windowSeconds) {
  const count = await getRedis().eval(INCREMENT_SCRIPT, [bucket], [String(windowSeconds)]);
  const hits = Number(count);
  return Number.isFinite(hits) ? hits : 0;
}
