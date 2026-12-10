import { Redis } from "@upstash/redis";

let redisClient;

function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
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
    }
  };
}
