import { createStore } from "../lib/storage.mjs";
import { corsPreflight, jsonResponse, withCors } from "../lib/daraja.mjs";

const CHECKOUT_ID_PATTERN = /^[A-Za-z0-9_-]{5,160}$/;
const MAX_BODY_BYTES = 16 * 1024;
const payments = createStore("tiqo-sandbox-payments");

function accepted() {
  return jsonResponse({ ResultCode: 0, ResultDesc: "Accepted" });
}

function readCallbackMetadata(items) {
  const metadata = {};
  if (!Array.isArray(items)) return metadata;
  for (const item of items.slice(0, 20)) {
    if (item && typeof item.Name === "string" && typeof item.Value !== "object") {
      metadata[item.Name] = item.Value;
    }
  }
  return metadata;
}

async function handleRequest(request) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Use POST for Daraja callbacks." }, 405);
  }

  let raw;
  try {
    raw = await request.text();
  } catch (error) {
    return jsonResponse({ error: "Invalid callback body." }, 400);
  }
  if (typeof raw !== "string" || raw.length > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Callback body too large." }, 413);
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (error) {
    return jsonResponse({ error: "Invalid callback JSON." }, 400);
  }

  const callback = payload?.Body?.stkCallback;
  if (
    !callback ||
    typeof callback.CheckoutRequestID !== "string" ||
    !CHECKOUT_ID_PATTERN.test(callback.CheckoutRequestID) ||
    callback.ResultCode === undefined ||
    callback.ResultCode === null ||
    !Number.isInteger(Number(callback.ResultCode))
  ) {
    return jsonResponse({ error: "Invalid Daraja callback payload." }, 400);
  }

  const resultCode = Number(callback.ResultCode);
  const checkoutRequestId = callback.CheckoutRequestID;

  // Only callbacks for checkouts this site started can change state. Unknown
  // or expired CheckoutRequestIDs are acknowledged and ignored, so a forged
  // callback cannot mark an unrelated payment as paid.
  let index;
  try {
    index = await payments.get(`checkout:${checkoutRequestId}`, { type: "json" });
  } catch (error) {
    console.error("Could not read the checkout index for a Daraja callback", error);
    return jsonResponse({ error: "Callback could not be processed yet." }, 503);
  }
  if (!index || typeof index.requestId !== "string") return accepted();

  const recordKey = `request:${index.requestId}`;
  let record;
  try {
    record = await payments.get(recordKey, { type: "json" });
  } catch (error) {
    console.error("Could not read the pending payment record", error);
    return jsonResponse({ error: "Callback could not be processed yet." }, 503);
  }
  if (!record) return accepted();
  if (record.status === "succeeded" || record.status === "failed") return accepted();

  if (resultCode === 0) {
    const metadata = readCallbackMetadata(callback.CallbackMetadata?.Item);
    const paid = Number(metadata.Amount);
    if (metadata.Amount !== undefined && (!Number.isFinite(paid) || paid !== Number(record.amount))) {
      console.error("Daraja callback amount did not match the pending request", {
        requestId: record.requestId,
        expected: record.amount,
        received: metadata.Amount
      });
      return accepted();
    }
    record.status = "succeeded";
    record.message = "Payment confirmed by M-Pesa.";
    record.mpesaReceiptNumber = typeof metadata.MpesaReceiptNumber === "string"
      ? metadata.MpesaReceiptNumber.slice(0, 40)
      : "";
  } else {
    record.status = "failed";
    record.message = "M-Pesa payment was not completed.";
  }
  record.callbackAt = new Date().toISOString();

  try {
    await payments.setJSON(recordKey, record);
  } catch (error) {
    console.error("Could not save the Daraja callback result", error);
    return jsonResponse({ error: "Callback result could not be saved." }, 503);
  }

  return accepted();
}

export default async function handler(request) {
  if (request.method === "OPTIONS") return corsPreflight(request);
  return withCors(request, await handleRequest(request));
}
