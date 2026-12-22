import { createStore } from "../lib/storage.mjs";
import { checkRateLimit } from "../lib/rate-limit.mjs";
import { getPayHeroConfig, jsonResponse, normalizePhone, payHeroRequest, verifyPayHeroChannel, corsPreflight, withCors } from "../lib/payhero.mjs";
import { firebaseConfig, firestoreDatabaseId } from "../../firebase-config.js";

const MAX_AMOUNT_KES = 10000000;
const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DOCUMENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,150}$/;
const payments = createStore("tiqo-payhero-payments");
const DEFAULT_PAYMENT_ALERT_EMAIL = "xperienzetickets@gmail.com";

function isMerchantWalletInsufficient(message) {
  const text = String(message || "").toLowerCase();
  return text.includes("insufficient") && /(balance|fund|wallet|token|merchant)/.test(text);
}

async function emailMerchantWalletAlert(record, providerMessage) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const to = process.env.PAYMENT_ALERT_EMAIL || DEFAULT_PAYMENT_ALERT_EMAIL;
  if (!apiKey || !from) {
    console.error("PayHero wallet alert email is not configured", { resendKeyConfigured: Boolean(apiKey), senderConfigured: Boolean(from) });
    return;
  }
  const body = [
    "PayHero could not start a customer payment because the merchant service wallet has insufficient balance.",
    "",
    `Event: ${record.eventName}`,
    `Ticket type: ${record.tierName}`,
    `Quantity: ${record.quantity}`,
    `Amount: KES ${record.amount}`,
    `Checkout request: ${record.requestId}`,
    `Time: ${record.createdAt}`,
    `PayHero response: ${String(providerMessage).slice(0, 300)}`,
    "",
    "Top up the PayHero service wallet before asking customers to retry."
  ].join("\n");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: "XPERIENZE PayHero service wallet needs a top-up", text: body }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) console.error("PayHero wallet alert email failed", { status: response.status });
  } catch (error) {
    console.error("PayHero wallet alert email failed", { name: error?.name || "Error" });
  }
}

function eventError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function numberField(field) {
  const value = field?.integerValue ?? field?.doubleValue;
  return Number(value);
}

function decodeTier(value) {
  const fields = value?.mapValue?.fields || {};
  return {
    id: fields.id?.stringValue || "",
    name: fields.name?.stringValue || "",
    price: numberField(fields.price),
    capacity: numberField(fields.capacity)
  };
}

async function getEventTicket(eventId, tierId, quantity) {
  if (!DOCUMENT_ID_PATTERN.test(eventId) || !/^[a-z0-9_-]{1,24}$/i.test(tierId)) throw eventError("This event or ticket type is invalid.");
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/events/${encodeURIComponent(eventId)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  const response = await fetch(url, { headers: { Accept: "application/json", Referer: process.env.SITE_URL || process.env.URL || "https://xperienze.co.ke" }, signal: AbortSignal.timeout(10000) });
  if (response.status === 404) throw eventError("This event is no longer available.");
  if (!response.ok) throw eventError("Could not verify this event’s ticket price. Please try again.", 503);
  const document = await response.json();
  const fields = document.fields || {};
  const eventName = fields.name?.stringValue || "";
  const organizerId = fields.organizerId?.stringValue || "";
  const tiers = fields.ticketTiers?.arrayValue?.values?.map(decodeTier) || [];
  if (!tiers.length) {
    tiers.push({ id: "regular", name: "Regular", price: numberField(fields.price), capacity: numberField(fields.capacity) });
  }
  const tier = tiers.find((item) => item.id === tierId);
  const capacity = numberField(fields.capacity);
  const sold = numberField(fields.ticketsSold) || 0;
  if (!eventName || !tier || !Number.isSafeInteger(tier.price) || tier.price < 100 || tier.price % 100 !== 0
    || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20 || sold + quantity > capacity) {
    throw eventError("The selected ticket or quantity is no longer available.");
  }
  const amount = tier.price * quantity;
  if (!Number.isSafeInteger(amount) || amount > MAX_AMOUNT_KES) throw eventError("The payment amount is outside the allowed range.");
  if (!organizerId) throw eventError("This event is not linked to an organizer account.", 409);
  return { eventName: eventName.slice(0, 80), tierName: tier.name, organizerId, amount };
}

async function handleRequest(request) {
  if (request.method !== "POST") return jsonResponse({ error: "Use POST to start an M-Pesa checkout." }, 405);
  try {
    const limit = await checkRateLimit(request, { name: "payhero-stk-push", limit: 8, windowSeconds: 10 * 60 });
    if (!limit.allowed) return jsonResponse({ error: "Too many checkout attempts. Try again shortly." }, 429, { "Retry-After": String(limit.retryAfterSeconds) });
  } catch {
    const hasRedisConfig = Boolean(
      (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)
      && (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)
    );
    return jsonResponse({ error: hasRedisConfig
      ? "Upstash is configured but unreachable. Check the REST URL/token values and redeploy."
      : "Upstash is missing in this Vercel deployment. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, then redeploy." }, 503);
  }

  let input;
  try { input = await request.json(); } catch { return jsonResponse({ error: "Request body must be valid JSON." }, 400); }
  const phone = normalizePhone(input?.phone);
  const quantity = Number(input?.quantity);
  const requestId = typeof input?.requestId === "string" ? input.requestId : "";
  const eventId = typeof input?.eventId === "string" ? input.eventId : "";
  const tierId = typeof input?.tierId === "string" ? input.tierId : "";
  if (!REQUEST_ID_PATTERN.test(requestId) || !phone || !DOCUMENT_ID_PATTERN.test(eventId) || !tierId
    || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) {
    return jsonResponse({ error: "Check the phone number, event, ticket type, and quantity, then try again." }, 400);
  }

  let eventTicket;
  try { eventTicket = await getEventTicket(eventId, tierId, quantity); }
  catch (error) { return jsonResponse({ error: error.message || "Could not verify this event ticket." }, error.status || 503); }
  const { amount, eventName, tierName, organizerId } = eventTicket;
  const providerPhone = phone.startsWith("254") ? `0${phone.slice(3)}` : phone;

  let config;
  try {
    config = getPayHeroConfig();
    await verifyPayHeroChannel(config);
  } catch (error) { return jsonResponse({ error: error.message }, 503); }

  const recordKey = `request:${requestId}`;
  const externalReference = `XPE-${requestId.replaceAll("-", "").slice(0, 24).toUpperCase()}`;
  const record = {
    requestId,
    externalReference,
    phone,
    eventId,
    organizerId,
    eventName,
    tierName,
    quantity,
    amount,
    status: "submitting",
    createdAt: new Date().toISOString()
  };
  try {
    const inserted = await payments.setJSON(recordKey, record, { onlyIfNew: true, expiresInSeconds: 24 * 60 * 60 });
    if (!inserted.modified) {
      const existing = await payments.get(recordKey, { type: "json" });
      return jsonResponse({ requestId, status: existing?.status || "pending", message: "This checkout request already exists." }, 200);
    }
  } catch {
    return jsonResponse({ error: "Could not safely record the payment request. No M-Pesa prompt was sent." }, 503);
  }

  try {
    const response = await payHeroRequest("/payments", config, {
      method: "POST",
      body: JSON.stringify({
        amount,
        phone_number: providerPhone,
        channel_id: config.channelId,
        provider: "m-pesa",
        external_reference: externalReference,
        callback_url: config.callbackUrl
      })
    });
    const result = response.result || {};
    if (!response.ok) {
      record.status = "failed";
      const providerMessage = [result.error_message, result.error, result.message, result.detail]
        .find((value) => typeof value === "string" && value.trim()) || "";
      if (isMerchantWalletInsufficient(providerMessage)) {
        record.status = "failed";
        record.providerMessage = providerMessage.slice(0, 300);
        record.message = "Payments are temporarily unavailable. Please come back in a few minutes.";
        await payments.setJSON(recordKey, record, { expiresInSeconds: 24 * 60 * 60 });
        await emailMerchantWalletAlert(record, providerMessage);
        return jsonResponse({ error: record.message }, 502);
      }
      const statusMessage = response.status === 401
        ? "PayHero rejected the API credentials."
        : response.status === 403
          ? "PayHero rejected this account or payment channel."
          : response.status === 429
            ? "PayHero is temporarily rate-limiting payment requests. Wait a few minutes and retry."
            : providerMessage || `PayHero rejected the payment request (HTTP ${response.status}).`;
      record.message = statusMessage.slice(0, 180);
      await payments.setJSON(recordKey, record, { expiresInSeconds: 24 * 60 * 60 });
      return jsonResponse({ error: record.message }, 502);
    }
    if (result.success !== true || typeof result.reference !== "string" || !result.reference) {
      record.status = "unknown";
      record.message = "PayHero returned an incomplete response. Check payment status before retrying to avoid a duplicate prompt.";
      await payments.setJSON(recordKey, record, { expiresInSeconds: 24 * 60 * 60 });
      console.error("PayHero returned an incomplete payment response", { status: response.status });
      return jsonResponse({ requestId, status: "unknown", message: record.message }, 202);
    }
    record.status = "pending";
    record.payheroReference = result.reference;
    await payments.setJSON(recordKey, record, { expiresInSeconds: 24 * 60 * 60 });
    await payments.setJSON(`reference:${externalReference}`, { requestId }, { expiresInSeconds: 24 * 60 * 60 });
    return jsonResponse({ requestId, status: "pending", message: "Check your phone and enter your M-Pesa PIN to pay." }, 202);
  } catch (error) {
    record.status = "unknown";
    record.message = "The payment request outcome is not confirmed. Check status before starting another checkout.";
    try { await payments.setJSON(recordKey, record, { expiresInSeconds: 24 * 60 * 60 }); } catch { /* preserve no-duplicate response */ }
    console.error("PayHero payment request failed", { name: error?.name || "Error" });
    return jsonResponse({ requestId, status: "unknown", message: record.message }, 202);
  }
}

export default async function handler(request) {
  if (request.method === "OPTIONS") return corsPreflight(request);
  return withCors(request, await handleRequest(request));
}
