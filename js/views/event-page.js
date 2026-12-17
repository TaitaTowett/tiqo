import { text } from "../dom.js";
import { dateLabel, money } from "../format.js";
import { eventTickets, getEvent } from "../store.js";
import { paymentApiBaseUrl } from "../../firebase-config.js";

let activeEventId = null;
let activePaymentRequestId = null;
let checkoutBusy = false;

const sleep = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

function paymentApiUrl(path) {
  if (!paymentApiBaseUrl) return null;
  const base = new URL(paymentApiBaseUrl);
  if (base.protocol !== "https:") throw new Error("Checkout is temporarily unavailable.");
  return new URL(path, base).toString();
}

async function readPaymentResponse(response) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Checkout is temporarily unavailable. Please try again later.");
  }
  if (!response.ok) {
    const error = new Error(data?.error || "Checkout could not be started. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function remainingTickets(event) {
  return Math.max(0, Number(event.capacity) - eventTickets(event.id));
}

export function renderSharedEvent(eventId) {
  activeEventId = eventId;
  const event = getEvent(eventId);
  const quantity = document.getElementById("ticket-quantity");
  const checkout = document.getElementById("continue-ticket-checkout");
  const note = document.getElementById("ticket-note");

  if (!event) {
    text("shared-event-category", "Event");
    text("shared-event-name", "Event not found");
    text("shared-event-meta", "");
    text("shared-event-venue", "");
    text("shared-event-price", "");
    text("ticket-total", "");
    checkout.disabled = true;
    checkout.textContent = "Unavailable";
    note.textContent = "This event is no longer listed.";
    updateRouteLink();
    return;
  }

  const remaining = remainingTickets(event);
  text("shared-event-category", event.category || "Event");
  text("shared-event-name", event.name);
  text("shared-event-meta", `${dateLabel(event.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${event.time}`);
  text("shared-event-venue", event.venue);
  text("shared-event-price", money(event.price));
  quantity.max = String(Math.max(1, Math.min(20, remaining)));
  quantity.value = "1";
  checkout.disabled = remaining < 1;
  note.textContent = remaining > 0 ? "" : "This event is sold out.";
  checkout.textContent = remaining > 0 ? "Pay with M-Pesa" : "Sold out";
  updateRouteLink();
  updateTicketTotal();
}

export function updateTicketTotal() {
  const event = getEvent(activeEventId);
  const quantity = document.getElementById("ticket-quantity");
  const phone = document.getElementById("payment-phone");
  const checkout = document.getElementById("continue-ticket-checkout");
  if (!event || !quantity || !phone) return;

  const count = Number(quantity.value);
  const max = Number(quantity.max) || 1;
  const valid = Number.isSafeInteger(count) && count >= 1 && count <= max;
  text("ticket-total", valid ? money(Number(event.price) * count) : "—");
  checkout.disabled = !valid || !phone.value.trim() || remainingTickets(event) < count;
}

export function updateRouteLink() {
  const event = getEvent(activeEventId);
  const link = document.getElementById("route-directions");
  if (!link) return;

  const route = new URL("https://www.google.com/maps/dir/");
  route.searchParams.set("api", "1");
  route.searchParams.set("destination", event?.venue || "");
  const origin = document.getElementById("route-origin").value.trim();
  if (origin) route.searchParams.set("origin", origin);
  route.searchParams.set("travelmode", "driving");
  link.href = route.toString();
}

async function waitForPayment(requestId) {
  const statusUrl = paymentApiUrl(`/api/stk-status?requestId=${encodeURIComponent(requestId)}`);
  for (let attempt = 0; attempt < 18; attempt += 1) {
    await sleep(2500);
    const response = await fetch(statusUrl, { headers: { Accept: "application/json" } });
    const result = await readPaymentResponse(response);
    if (result.status === "succeeded") return { status: "succeeded", message: "Payment confirmed." };
    if (result.status === "failed") return { status: "failed", message: result.message || "The sandbox payment was not completed. Please try again." };
  }
  return { status: "pending", message: "Still waiting for the sandbox response. Check your phone and do not start another request yet." };
}

export async function startTicketCheckout() {
  const event = getEvent(activeEventId);
  const quantity = document.getElementById("ticket-quantity");
  const phone = document.getElementById("payment-phone");
  const button = document.getElementById("continue-ticket-checkout");
  const note = document.getElementById("ticket-note");
  if (!event || !quantity || !phone || !button || !note || checkoutBusy) return;

  const count = Number(quantity.value);
  const phoneValue = phone.value.trim();
  const normalizedPhone = phoneValue.replace(/[\s()-]/g, "").replace(/^\+/, "").replace(/^0/, "254");
  const amount = Number(event.price) * count;
  if (!Number.isSafeInteger(count) || count < 1 || count > 20 || !Number.isSafeInteger(amount) || amount < 1) {
    note.textContent = "Check the ticket quantity and total, then try again.";
    return;
  }
  if (!/^254[17]\d{8}$/.test(normalizedPhone)) {
    note.textContent = "Enter a valid Kenyan M-Pesa phone number.";
    phone.focus();
    return;
  }
  if (!paymentApiBaseUrl) {
    note.textContent = "Sandbox checkout is not available yet. Please try again later.";
    return;
  }

  checkoutBusy = true;
  button.disabled = true;
  button.textContent = "Connecting to Daraja…";
  note.textContent = "Sending your payment request.";
  activePaymentRequestId ||= crypto.randomUUID();

  try {
    const response = await fetch(paymentApiUrl("/api/stk-push"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        requestId: activePaymentRequestId,
        amount,
        quantity: count,
        phone: phoneValue,
        eventName: event.name
      })
    });
    const result = await readPaymentResponse(response);
    if (result.status === "failed") {
      note.textContent = result.error || "The sandbox request failed. Please check the number and try again.";
      activePaymentRequestId = null;
      return;
    }
    if (result.status === "pending" || result.status === "unknown" || result.status === "submitting") {
      note.textContent = result.message || "Sandbox request sent. Follow the payment prompt if one appears.";
      const final = await waitForPayment(activePaymentRequestId);
      note.textContent = final.message;
      if (final.status !== "pending") activePaymentRequestId = null;
    } else {
      note.textContent = result.message || "Sandbox request received. Follow the payment prompt if one appears.";
    }
  } catch (error) {
    if ([400, 409, 429, 502].includes(error.status)) activePaymentRequestId = null;
    note.textContent = error instanceof TypeError
      ? "Could not reach the sandbox checkout. Please try again later."
      : error.message || "Checkout could not be completed. Please try again.";
  } finally {
    checkoutBusy = false;
    button.disabled = false;
    button.textContent = "Pay with M-Pesa";
  }
}
