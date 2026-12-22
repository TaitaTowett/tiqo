import { createStore } from "../lib/storage.mjs";
import { checkRateLimit } from "../lib/rate-limit.mjs";
import { corsPreflight, getPayHeroConfig, jsonResponse, reconcilePayHeroPayment, withCors } from "../lib/payhero.mjs";
import { recordOrganizerSettlement } from "../lib/organizer-ledger.mjs";

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const payments = createStore("tiqo-payhero-payments");

async function handleRequest(request) {
  if (request.method !== "GET") return jsonResponse({ error: "Use GET to check payment status." }, 405);
  try {
    const limit = await checkRateLimit(request, { name: "payhero-stk-status", limit: 60, windowSeconds: 60 });
    if (!limit.allowed) return jsonResponse({ error: "Too many status checks. Try again shortly." }, 429, { "Retry-After": String(limit.retryAfterSeconds) });
  } catch {
    const hasRedisConfig = Boolean(
      (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)
      && (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)
    );
    return jsonResponse({ error: hasRedisConfig
      ? "Upstash is configured but unreachable. Check the REST URL/token values and redeploy."
      : "Upstash is missing in this Vercel deployment. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, then redeploy." }, 503);
  }

  const requestId = new URL(request.url).searchParams.get("requestId") || "";
  if (!REQUEST_ID_PATTERN.test(requestId)) return jsonResponse({ error: "Invalid payment status request." }, 400);
  let record;
  try { record = await payments.get(`request:${requestId}`, { type: "json" }); }
  catch { return jsonResponse({ error: "Could not read payment status right now." }, 503); }
  if (!record) return jsonResponse({ error: "Payment request not found." }, 404);

  if (!["succeeded", "failed"].includes(record.status) && record.payheroReference) {
    try {
      const config = getPayHeroConfig();
      record = await reconcilePayHeroPayment(record, config);
      if (record.status === "succeeded") await recordOrganizerSettlement(record);
      await payments.setJSON(`request:${requestId}`, record, record.status === "succeeded" ? {} : { expiresInSeconds: 24 * 60 * 60 });
    } catch (error) {
      console.error("PayHero status check failed", { name: error?.name || "Error" });
    }
  }
  return jsonResponse({ status: record.status, message: record.message || "Waiting for PayHero payment confirmation." });
}

export default async function handler(request) {
  if (request.method === "OPTIONS") return corsPreflight(request);
  return withCors(request, await handleRequest(request));
}
