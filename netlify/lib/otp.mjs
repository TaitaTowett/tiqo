import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { createStore } from "./storage.mjs";

const otpStore = createStore("tiqo-organizer-otp");
const OTP_LIFETIME_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const HOURLY_SEND_LIMIT = 5;
const MAX_VERIFY_ATTEMPTS = 5;

export function otpResponse(body, status = 200, extraHeaders = {}) {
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

function otpConfigError(detail) {
  console.error(`OTP configuration error: ${detail}`);
  return new Error("Email verification is not configured on this site yet.");
}

export function getOtpConfig(requireSms = false) {
  const hashSecret = process.env.OTP_HASH_SECRET;
  if (!hashSecret || hashSecret.length < 32) {
    throw otpConfigError("OTP_HASH_SECRET must be a random secret of at least 32 characters.");
  }
  const resendApiKey = process.env.RESEND_API_KEY;
  const emailFrom = process.env.EMAIL_FROM;
  if (!resendApiKey || !emailFrom) {
    throw otpConfigError("RESEND_API_KEY and EMAIL_FROM are required.");
  }
  return { hashSecret, resendApiKey, emailFrom };
}

export function normalizeEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

export function otpEmailKey(email, secret) {
  return createHmac("sha256", secret).update(`email:${email}`).digest("hex");
}

export function otpCodeHash(email, code, secret) {
  return createHmac("sha256", secret).update(`${email}:${code}`).digest();
}

export async function getOtpRecord(emailKey) {
  return otpStore.get(`email:${emailKey}`, { type: "json" });
}

export async function setOtpRecord(emailKey, record) {
  return otpStore.setJSON(`email:${emailKey}`, record, { expiresInSeconds: 2 * 60 * 60 });
}

export function createOtpRecord(email, secret, previous, now = Date.now()) {
  const code = String(randomInt(100000, 1000000));
  const withinWindow = previous && now - previous.windowStart < 60 * 60 * 1000;
  return {
    code,
    record: {
      codeHash: otpCodeHash(email, code, secret).toString("hex"),
      status: "sending",
      attempts: 0,
      expiresAt: now + OTP_LIFETIME_MS,
      resendAfter: now + RESEND_COOLDOWN_MS,
      windowStart: withinWindow ? previous.windowStart : now,
      sendsInWindow: withinWindow ? previous.sendsInWindow + 1 : 1
    }
  };
}

export function otpLimits() {
  return { OTP_LIFETIME_MS, RESEND_COOLDOWN_MS, HOURLY_SEND_LIMIT, MAX_VERIFY_ATTEMPTS };
}

export function matchesOtp(email, code, storedHash, secret) {
  if (typeof storedHash !== "string" || !/^[a-f0-9]{64}$/i.test(storedHash)) return false;
  const expected = otpCodeHash(email, code, secret);
  const actual = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
