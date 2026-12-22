import { corsPreflight, jsonResponse, normalizePhone, withCors } from "./daraja.mjs";

const PAYHERO_BASE_URL = "https://backend.payhero.co.ke/api/v2";
let verifiedChannelUntil = 0;

export function getPayHeroConfig() {
  const username = process.env.PAYHERO_USERNAME || "";
  const password = process.env.PAYHERO_PASSWORD || "";
  const rawToken = process.env.PAYHERO_BASIC_AUTH || "";
  const channelId = Number(process.env.PAYHERO_CHANNEL_ID);
  const accountId = Number(process.env.PAYHERO_ACCOUNT_ID);
  const siteUrl = process.env.SITE_URL || process.env.URL;
  const authorization = rawToken
    ? (rawToken.startsWith("Basic ") ? rawToken : `Basic ${rawToken}`)
    : username && password
      ? `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`
      : "";

  if (!authorization || !Number.isSafeInteger(channelId) || channelId < 1 || !Number.isSafeInteger(accountId) || accountId < 1 || !siteUrl) {
    throw new Error("PayHero is not configured. Set PAYHERO_BASIC_AUTH or PAYHERO_USERNAME and PAYHERO_PASSWORD, plus PAYHERO_ACCOUNT_ID, PAYHERO_CHANNEL_ID, and SITE_URL in the server environment.");
  }
  const site = new URL(siteUrl);
  if (site.protocol !== "https:") throw new Error("PayHero requires a public HTTPS site URL for payment callbacks.");
  return {
    authorization,
    channelId,
    accountId,
    callbackUrl: new URL("/api/payhero-callback", site).toString()
  };
}

export async function verifyPayHeroChannel(config) {
  if (verifiedChannelUntil > Date.now()) return;
  const { ok, result } = await payHeroRequest("/payment_channels?is_active=true", config);
  if (!ok || !Array.isArray(result?.payment_channels)) throw new Error("Could not verify the configured PayHero payment channel.");
  const channel = result.payment_channels.find((item) => Number(item.id) === config.channelId);
  if (!channel || Number(channel.account_id) !== config.accountId || channel.is_active !== true) {
    throw new Error("The configured PayHero channel is inactive or does not belong to the configured account.");
  }
  verifiedChannelUntil = Date.now() + 5 * 60 * 1000;
}

export async function payHeroRequest(path, config, options = {}) {
  const response = await fetch(`${PAYHERO_BASE_URL}${path}`, {
    ...options,
    headers: {
      Authorization: config.authorization,
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    },
    signal: AbortSignal.timeout(15000)
  });
  let result;
  try { result = await response.json(); } catch { result = null; }
  return { ok: response.ok, status: response.status, result };
}

export async function reconcilePayHeroPayment(record, config, transactionReference = record.payheroReference) {
  if (!transactionReference) return record;
  const path = `/transaction-status?reference=${encodeURIComponent(transactionReference)}`;
  const { ok, result } = await payHeroRequest(path, config);
  if (!ok || !result || typeof result !== "object") return record;
  if (result.external_reference && result.external_reference !== record.externalReference) return record;

  const status = String(result.status || "").toUpperCase();
  const amountMatches = Number(result.amount) === Number(record.amount);
  if (status === "SUCCESS" && result.success === true && amountMatches) {
    record.status = "succeeded";
    record.message = "Payment confirmed by PayHero.";
    record.mpesaReceiptNumber = String(result.provider_reference || result.reference || "").slice(0, 40);
  } else if (status === "FAILED") {
    record.status = "failed";
    record.message = "M-Pesa payment was not completed.";
  }
  return record;
}

export { corsPreflight, jsonResponse, normalizePhone, withCors };
