import { randomUUID } from "node:crypto";
import { checkRateLimit } from "../lib/rate-limit.mjs";
import { organizerWalletKeys } from "../lib/organizer-ledger.mjs";
import { getRedis } from "../lib/storage.mjs";
import { firebaseConfig } from "../../firebase-config.js";
import { corsPreflight, jsonResponse, normalizePhone, withCors } from "../lib/daraja.mjs";

const DEFAULT_ALERT_EMAIL = "xperienzetickets@gmail.com";
const SERVICE_FEE_BPS = 500;
const CREATE_WITHDRAWAL_SCRIPT = `
if redis.call('EXISTS', KEYS[2]) == 1 then return -1 end
local available = tonumber(redis.call('GET', KEYS[1]) or '0')
local gross = tonumber(ARGV[1])
if available < gross then return 0 end
redis.call('DECRBY', KEYS[1], gross)
redis.call('SET', KEYS[2], ARGV[2])
redis.call('LPUSH', KEYS[3], ARGV[2])
redis.call('LTRIM', KEYS[3], 0, 49)
return 1
`;

async function identifyOrganizer(request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!token || token.length > 5000) return null;
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: token }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  const result = await response.json();
  const user = result.users?.[0];
  return user?.localId ? { uid: user.localId, email: String(user.email || "").slice(0, 254) } : null;
}

async function notifyPlatform(record) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return;
  const channel = record.channel === "mpesa"
    ? `M-Pesa: ${record.phone}`
    : record.channel === "bank"
      ? `Bank: ${record.bankName}; account name: ${record.accountName}; account number: ${record.accountNumber}`
      : `M-Pesa till: ${record.tillNumber}; business name: ${record.tillName}`;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [process.env.PAYMENT_ALERT_EMAIL || DEFAULT_ALERT_EMAIL],
        subject: `Organizer withdrawal request ${record.id}`,
        text: [
          `Organizer: ${record.organizerEmail || record.organizerId}`,
          `Request: ${record.id}`,
          `Gross amount: KES ${record.grossAmount}`,
          `XPERIENZE 5% fee: KES ${record.serviceFee}`,
          `Organizer net: KES ${record.netAmount}`,
          `Channel: ${channel}`,
          `Created: ${record.createdAt}`
        ].join("\n")
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) console.error("Withdrawal request notification failed", { status: response.status });
  } catch (error) {
    console.error("Withdrawal request notification failed", { name: error?.name || "Error" });
  }
}

async function handleRequest(request) {
  if (!["GET", "POST"].includes(request.method)) return jsonResponse({ error: "Use GET or POST for organizer withdrawals." }, 405);
  let limit;
  try { limit = await checkRateLimit(request, { name: "organizer-withdrawal", limit: 12, windowSeconds: 60 * 60 }); }
  catch { return jsonResponse({ error: "Withdrawal service is temporarily unavailable. Try again shortly." }, 503); }
  if (!limit.allowed) return jsonResponse({ error: "Too many withdrawal requests. Try again later." }, 429);

  let organizer;
  try { organizer = await identifyOrganizer(request); }
  catch { return jsonResponse({ error: "Could not verify your sign-in. Please sign in again." }, 503); }
  if (!organizer) return jsonResponse({ error: "Sign in with your organizer account to view or request a withdrawal." }, 401);

  const keys = organizerWalletKeys(organizer.uid);
  const redis = getRedis();
  if (request.method === "GET") {
    const [rawBalance, rawRequests] = await Promise.all([
      redis.get(keys.balance),
      redis.lrange(keys.requests, 0, 19)
    ]);
    const requests = rawRequests.map((entry) => {
      try { return typeof entry === "string" ? JSON.parse(entry) : entry; } catch { return null; }
    }).filter(Boolean);
    return jsonResponse({ availableBalance: Math.max(0, Number(rawBalance) || 0), requests });
  }

  let input;
  try { input = await request.json(); } catch { return jsonResponse({ error: "Request body must be valid JSON." }, 400); }
  const grossAmount = Number(input?.amount);
  const channel = input?.channel;
  if (!Number.isSafeInteger(grossAmount) || grossAmount < 100 || grossAmount > 100000000 || grossAmount % 100 !== 0) {
    return jsonResponse({ error: "Enter a withdrawal amount of at least KES 100 in KES 100 increments." }, 400);
  }
  if (!["mpesa", "bank", "till"].includes(channel)) return jsonResponse({ error: "Choose M-Pesa, bank transfer, or M-Pesa till." }, 400);

  const record = {
    id: `WD-${randomUUID()}`,
    organizerId: organizer.uid,
    organizerEmail: organizer.email,
    channel,
    grossAmount,
    serviceFee: Math.round(grossAmount * SERVICE_FEE_BPS / 10000),
    netAmount: grossAmount - Math.round(grossAmount * SERVICE_FEE_BPS / 10000),
    status: "pending_review",
    createdAt: new Date().toISOString(),
    ...(channel === "mpesa" ? { phone: normalizePhone(String(input?.phone || "")) } : channel === "bank" ? {
      bankName: String(input?.bankName || "").trim().slice(0, 80),
      accountName: String(input?.accountName || "").trim().slice(0, 100),
      accountNumber: String(input?.accountNumber || "").replace(/\s/g, "").slice(0, 40)
    } : {
      tillNumber: String(input?.tillNumber || "").replace(/\s/g, "").slice(0, 8),
      tillName: String(input?.tillName || "").trim().slice(0, 80)
    })
  };
  if (channel === "mpesa" && !record.phone) return jsonResponse({ error: "Enter a valid Kenyan M-Pesa phone number." }, 400);
  if (channel === "bank" && (!record.bankName || !record.accountName || !/^[A-Za-z0-9-]{4,40}$/.test(record.accountNumber))) {
    return jsonResponse({ error: "Enter the bank name, account name, and a valid account number." }, 400);
  }
  if (channel === "till" && (!/^\d{5,8}$/.test(record.tillNumber) || !record.tillName)) {
    return jsonResponse({ error: "Enter a valid 5–8 digit M-Pesa till number and business name." }, 400);
  }

  let created;
  try {
    created = Number(await redis.eval(CREATE_WITHDRAWAL_SCRIPT, [keys.balance, `tiqo-organizer-withdrawals:request:${record.id}`, keys.requests], [String(grossAmount), JSON.stringify(record)]));
  } catch {
    return jsonResponse({ error: "Could not securely reserve this withdrawal. No request was submitted; try again." }, 503);
  }
  if (created === 0) return jsonResponse({ error: "Your available balance is too low for this withdrawal." }, 409);
  if (created !== 1) return jsonResponse({ error: "This withdrawal request already exists." }, 409);
  await notifyPlatform(record);
  const balance = Number(await redis.get(keys.balance)) || 0;
  return jsonResponse({ request: record, availableBalance: Math.max(0, balance), message: "Withdrawal request submitted for XPERIENZE review." }, 201);
}

export default async function handler(request) {
  if (request.method === "OPTIONS") return corsPreflight(request);
  try { return withCors(request, await handleRequest(request)); }
  catch (error) {
    console.error("Organizer withdrawal request failed", { name: error?.name || "Error" });
    return withCors(request, jsonResponse({ error: "Withdrawal service is temporarily unavailable." }, 503));
  }
}
