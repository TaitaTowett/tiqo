import { createStore } from "../lib/storage.mjs";
import { getPayHeroConfig, jsonResponse, reconcilePayHeroPayment, corsPreflight, withCors } from "../lib/payhero.mjs";
import { recordOrganizerSettlement } from "../lib/organizer-ledger.mjs";

const payments = createStore("tiqo-payhero-payments");
const MAX_BODY_BYTES = 16 * 1024;

async function handleRequest(request) {
  if (request.method !== "POST") return jsonResponse({ error: "Use POST for PayHero callbacks." }, 405);
  let raw;
  try { raw = await request.text(); } catch { return jsonResponse({ error: "Invalid callback body." }, 400); }
  if (raw.length > MAX_BODY_BYTES) return jsonResponse({ error: "Callback body too large." }, 413);

  let payload;
  try { payload = JSON.parse(raw); } catch { return jsonResponse({ error: "Invalid callback JSON." }, 400); }
  const response = payload?.response;
  const externalReference = typeof response?.User_Reference === "string" ? response.User_Reference : "";
  if (typeof payload?.status !== "boolean" || !/^XPE-[A-F0-9]{24}$/.test(externalReference)) {
    return jsonResponse({ error: "Invalid PayHero callback payload." }, 400);
  }

  let index;
  try { index = await payments.get(`reference:${externalReference}`, { type: "json" }); }
  catch { return jsonResponse({ error: "Callback could not be recorded yet." }, 503); }
  if (!index?.requestId) return jsonResponse({ received: true });
  const key = `request:${index.requestId}`;
  let record;
  try { record = await payments.get(key, { type: "json" }); }
  catch { return jsonResponse({ error: "Callback could not be recorded yet." }, 503); }
  if (!record || ["succeeded", "failed"].includes(record.status)) return jsonResponse({ received: true });

  // Callbacks are hints, not payment proof. Confirm the reference and amount
  // against PayHero's authenticated transaction-status endpoint before settling.
  try {
    const config = getPayHeroConfig();
    record = await reconcilePayHeroPayment(record, config, response.Transaction_Reference || record.payheroReference);
    if (record.status !== "pending") {
      if (record.status === "succeeded") await recordOrganizerSettlement(record);
      await payments.setJSON(key, record, record.status === "succeeded" ? {} : { expiresInSeconds: 24 * 60 * 60 });
    }
  } catch (error) {
    console.error("Could not reconcile PayHero callback", { name: error?.name || "Error" });
    return jsonResponse({ error: "Callback could not be verified yet." }, 503);
  }
  return jsonResponse({ received: true });
}

export default async function handler(request) {
  if (request.method === "OPTIONS") return corsPreflight(request);
  return withCors(request, await handleRequest(request));
}
