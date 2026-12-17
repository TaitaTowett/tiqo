import { text } from "../dom.js";
import { dateLabel, money, number } from "../format.js";
import { eventTickets, getEvent } from "../store.js";

let activeEventId = null;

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
  checkout.textContent = remaining > 0 ? "Continue" : "Sold out";
  checkout.disabled = remaining < 1;
  note.textContent = remaining > 0
    ? `Up to ${number(Math.min(20, remaining))} tickets per order. Demo checkout, no payment taken.`
    : "This event is sold out.";
  updateRouteLink();
  updateTicketTotal();
}

export function updateTicketTotal() {
  const event = getEvent(activeEventId);
  const quantity = document.getElementById("ticket-quantity");
  const checkout = document.getElementById("continue-ticket-checkout");
  if (!event || !quantity) return;

  const count = Number(quantity.value);
  const max = Number(quantity.max) || 1;
  const valid = Number.isSafeInteger(count) && count >= 1 && count <= max;
  text("ticket-total", valid ? money(Number(event.price) * count) : "—");
  checkout.disabled = !valid || remainingTickets(event) < count;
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
