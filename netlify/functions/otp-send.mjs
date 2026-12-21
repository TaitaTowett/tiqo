import { createOtpRecord, getOtpConfig, getOtpRecord, otpEmailKey, otpResponse, normalizeEmail, setOtpRecord } from "../lib/otp.mjs";
import { checkRateLimit } from "../lib/rate-limit.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return otpResponse({ error: "Use POST." }, 405);
  try {
    const limit = await checkRateLimit(request, { name: "email-otp-send", limit: 10, windowSeconds: 900 });
    if (!limit.allowed) return otpResponse({ error: "Too many requests. Try again later." }, 429);
    const input = await request.json();
    const email = normalizeEmail(input?.email);
    if (!email) return otpResponse({ error: "Enter a valid email address." }, 400);
    const config = getOtpConfig(true);
    const key = otpEmailKey(email, config.hashSecret);
    const previous = await getOtpRecord(key);
    const now = Date.now();
    if (previous?.resendAfter > now) return otpResponse({ error: `Wait ${Math.ceil((previous.resendAfter-now)/1000)} seconds before requesting another code.` }, 429);
    const { code, record } = createOtpRecord(email, config.hashSecret, previous, now);
    await setOtpRecord(key, record);
    const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: config.emailFrom, to: [email], subject: "Your XPERIENZE verification code", text: `Your verification code is ${code}. It expires in 5 minutes. Do not share it.` }), signal: AbortSignal.timeout(15000) });
    if (!response.ok) { record.status = "failed"; record.codeHash = ""; await setOtpRecord(key, record); return otpResponse({ error: "Email provider could not send the verification code." }, 502); }
    record.status = "sent"; await setOtpRecord(key, record);
    return otpResponse({ sent: true, expiresInSeconds: 300, resendAfterSeconds: 60 });
  } catch (error) { console.error("OTP send failed", error); return otpResponse({ error: error.message || "Could not send the verification email." }, 503); }
}
