import { text } from "../dom.js";
import { dateLabel, money } from "../format.js";
import { eventTickets, getEvent } from "../store.js";

let activeEventId = null;
let checkoutBusy = false;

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
  checkout.textContent = remaining > 0 ? "Pay with PayHero" : "Sold out";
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

export function startTicketCheckout() {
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
  try {
    const checkoutUrl = new URL("https://lipwa.link/15219");
    checkoutUrl.searchParams.set("amount", String(amount));
    checkoutUrl.searchParams.set("phone", normalizedPhone);
    checkoutUrl.searchParams.set("reference", `TQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);
    button.disabled = true;
    button.textContent = "Opening PayHero…";
    note.textContent = "Opening PayHero checkout.";
    checkoutBusy = true;
    window.location.assign(checkoutUrl.toString());
  } catch (error) {
    checkoutBusy = false;
    button.disabled = false;
    button.textContent = "Pay with PayHero";
    note.textContent = "Could not open PayHero checkout. Please try again.";
  }
}
