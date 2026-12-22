const DARAJA_BASE_URL = "https://sandbox.safaricom.co.ke";
const PHONE_PATTERN = /^254[17]\d{8}$/;
let cachedAccessToken = "";
let tokenExpiresAt = 0;

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    }
  });
}

const DEFAULT_ALLOWED_ORIGINS = [
  "https://xperienze.co.ke",
  "https://www.xperienze.co.ke",
  "https://xperienze.vercel.app",
  "https://taitatowett.github.io"
];

function allowedOrigins() {
  const configured = String(process.env.PAYMENT_ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return new Set(configured.length ? configured : DEFAULT_ALLOWED_ORIGINS);
}

export function corsPreflight(request) {
  const origin = request.headers.get("origin");
  const allowed = !origin || allowedOrigins().has(origin);
  if (!allowed) return new Response(null, { status: 403 });
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  });
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(null, { status: 204, headers });
}

export function withCors(request, response) {
  const origin = request.headers.get("origin");
  if (!origin || !allowedOrigins().has(origin)) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function configError(detail) {
  console.error(`Daraja configuration error: ${detail}`);
  return new Error("Sandbox payment is not configured on this site yet.");
}

export function normalizePhone(value) {
  if (typeof value !== "string") return null;
  const compact = value.replace(/[\s()-]/g, "");
  const normalized = compact.startsWith("+")
    ? compact.slice(1)
    : compact.startsWith("0")
      ? `254${compact.slice(1)}`
      : compact;
  return PHONE_PATTERN.test(normalized) ? normalized : null;
}

export function getDarajaConfig() {
  if (process.env.DARAJA_ENV !== "sandbox") {
    throw configError("DARAJA_ENV must be set to sandbox.");
  }

  const consumerKey = process.env.DARAJA_CONSUMER_KEY;
  const consumerSecret = process.env.DARAJA_CONSUMER_SECRET;
  const passkey = process.env.DARAJA_PASSKEY;
  const shortcode = process.env.DARAJA_SHORTCODE || "174379";
  const allowedTestPhone = normalizePhone(process.env.DARAJA_TEST_MSISDN || "");
  const siteUrl = process.env.SITE_URL || process.env.URL;
  const transactionType = process.env.DARAJA_TRANSACTION_TYPE || "CustomerPayBillOnline";

  if (!consumerKey || !consumerSecret || !passkey || !shortcode || !allowedTestPhone || !siteUrl) {
    throw configError("required environment variables are missing.");
  }
  if (!/^\d{5,12}$/.test(shortcode)) {
    throw configError("DARAJA_SHORTCODE must contain 5 to 12 digits.");
  }
  if (!["CustomerPayBillOnline", "CustomerBuyGoodsOnline"].includes(transactionType)) {
    throw configError("DARAJA_TRANSACTION_TYPE is not supported.");
  }

  const site = new URL(siteUrl);
  if (site.protocol !== "https:") {
    throw configError("The Daraja callback requires the public HTTPS site URL.");
  }

  return {
    consumerKey,
    consumerSecret,
    passkey,
    shortcode,
    allowedTestPhone,
    transactionType,
    callbackUrl: new URL("/api/stk-callback", site).toString()
  };
}

export function nairobiTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

export function stkPassword(shortcode, passkey, timestamp) {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");
}

export async function getAccessToken(config) {
  if (cachedAccessToken && Date.now() < tokenExpiresAt) return cachedAccessToken;

  const credentials = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString("base64");
  const response = await fetch(
    `${DARAJA_BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${credentials}` },
      signal: AbortSignal.timeout(15000)
    }
  );
  const rawResponse = await response.text();
  let result;
  try {
    result = JSON.parse(rawResponse);
  } catch {
    console.error("Daraja sandbox OAuth returned a non-JSON response", {
      status: response.status,
      contentType: response.headers.get("content-type"),
      responseBytes: rawResponse.length
    });
    throw new Error("Daraja sandbox authentication failed. Please try again later.");
  }
  if (!response.ok || typeof result.access_token !== "string") {
    console.error("Daraja sandbox OAuth rejected the credentials", { status: response.status });
    throw new Error("Daraja sandbox authentication failed. Please try again later.");
  }

  const expiresIn = Number(result.expires_in) || 300;
  cachedAccessToken = result.access_token;
  tokenExpiresAt = Date.now() + Math.max(30, expiresIn - 30) * 1000;
  return cachedAccessToken;
}

export async function postDarajaJson(path, token, body) {
  const response = await fetch(`${DARAJA_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json();
  return { ok: response.ok, result };
}
