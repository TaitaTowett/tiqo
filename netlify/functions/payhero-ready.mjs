import { checkRateLimit } from "../lib/rate-limit.mjs";
import { corsPreflight, getPayHeroConfig, jsonResponse, verifyPayHeroChannel, withCors } from "../lib/payhero.mjs";

async function handleRequest(request) {
  if (request.method !== "GET") return jsonResponse({ error: "Use GET to check PayHero readiness." }, 405);
  try {
    const limit = await checkRateLimit(request, { name: "payhero-ready", limit: 6, windowSeconds: 5 * 60 });
    if (!limit.allowed) return jsonResponse({ ready: false, error: "Try the PayHero readiness check again in a few minutes." }, 429);
  } catch {
    return jsonResponse({ ready: false, error: "The payment store is unavailable." }, 503);
  }
  try {
    const config = getPayHeroConfig();
    await verifyPayHeroChannel(config);
    return jsonResponse({ ready: true });
  } catch (error) {
    return jsonResponse({ ready: false, error: error.message || "PayHero setup could not be verified." }, 503);
  }
}

export default async function handler(request) {
  if (request.method === "OPTIONS") return corsPreflight(request);
  return withCors(request, await handleRequest(request));
}
