import { incrementWindow } from "./storage.mjs";

/**
 * Best-effort client address. Netlify sets x-nf-client-connection-ip from the
 * real TCP peer; x-forwarded-for is only used as a fallback for local runs.
 */
export function clientIp(request) {
  const headers = request.headers;
  const direct = headers.get("x-nf-client-connection-ip") || headers.get("x-real-ip");
  if (direct && direct.trim()) return direct.trim();
  const forwarded = headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0].trim();
  return first || "unknown";
}

/**
 * Fixed-window per-IP rate limit. Throws when the backing store is
 * unreachable so callers can fail closed.
 */
export async function checkRateLimit(request, { name, limit, windowSeconds }) {
  const ip = clientIp(request);
  const bucket = `tiqo-ratelimit:${name}:${ip}`;
  const hits = await incrementWindow(bucket, windowSeconds);
  const allowed = hits <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - hits),
    retryAfterSeconds: windowSeconds
  };
}
