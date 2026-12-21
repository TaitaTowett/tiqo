import { text } from "../dom.js";
import { dateLabel, money } from "../format.js";
import { eventTickets, getEvent, getTicketTiers } from "../store.js";

let activeEventId = null;
let checkoutBusy = false;

function selectedTier(event) {
  return getTicketTiers(event).find((tier) => tier.id === document.getElementById("ticket-tier").value)
    || getTicketTiers(event)[0];
}

function remainingTickets(event, tier) {
  return Math.max(0, Number(tier.capacity) - eventTickets(event.id, tier.id));
}

export function renderSharedEvent(eventId) {
  const event = getEvent(eventId);
  const quantity = document.getElementById("ticket-quantity");
  const tierSelect = document.getElementById("ticket-tier");
  const checkout = document.getElementById("continue-ticket-checkout");
  const note = document.getElementById("ticket-note");

  if (!event) {
    activeEventId = eventId;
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

  activeEventId = event.id;
  const tiers = getTicketTiers(event);
  tierSelect.replaceChildren(...tiers.map((tier) => {
    const option = document.createElement("option");
    option.value = tier.id;
    option.textContent = `${tier.name} · ${money(tier.price)}`;
    return option;
  }));
  tierSelect.value = tiers[0]?.id || "regular";
  quantity.value = "1";
  text("shared-event-category", event.category || "Event");
  const logo = document.getElementById("shared-event-logo");
  if (logo) {
    logo.hidden = !event.logoUrl;
    if (event.logoUrl) logo.src = event.logoUrl;
    else logo.removeAttribute("src");
  }
  text("shared-event-name", event.name);
  text("shared-event-meta", `${dateLabel(event.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${event.time}`);
  text("shared-event-venue", event.venue);
  text("shared-event-price", money(tiers[0]?.price || event.price));
  const totalRemaining = Math.max(0, Number(event.capacity) - eventTickets(event.id));
  checkout.disabled = totalRemaining < 1;
  note.textContent = totalRemaining > 0 ? "" : "This event is sold out.";
  checkout.textContent = totalRemaining > 0 ? "Pay with PayHero" : "Sold out";
  updateRouteLink();
  updateTicketTotal();
}

export function updateTicketTotal() {
  const event = getEvent(activeEventId);
  const quantity = document.getElementById("ticket-quantity");
  const tierSelect = document.getElementById("ticket-tier");
  const phone = document.getElementById("payment-phone");
  const checkout = document.getElementById("continue-ticket-checkout");
  if (!event || !quantity || !tierSelect || !phone) return;

  const tier = selectedTier(event);
  if (!tier) return;
  const remaining = remainingTickets(event, tier);
  quantity.max = String(Math.max(1, Math.min(20, remaining)));
  const count = Number(quantity.value);
  const max = Number(quantity.max) || 1;
  const valid = Number.isSafeInteger(count) && count >= 1 && count <= max;
  text("shared-event-price", money(tier.price));
  text("ticket-total", valid ? money(Number(tier.price) * count) : "—");
  checkout.disabled = !valid || !phone.value.trim() || remaining < count;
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
  const map = document.getElementById("shared-event-map");
  if (map) {
    const embed = new URL("https://www.google.com/maps");
    embed.searchParams.set("q", event?.venue || "Nairobi, Kenya");
    embed.searchParams.set("output", "embed");
    map.src = embed.toString();
  }
}

export function startTicketCheckout() {
  const event = getEvent(activeEventId);
  const quantity = document.getElementById("ticket-quantity");
  const tierSelect = document.getElementById("ticket-tier");
  const phone = document.getElementById("payment-phone");
  const button = document.getElementById("continue-ticket-checkout");
  const note = document.getElementById("ticket-note");
  if (!event || !quantity || !tierSelect || !phone || !button || !note || checkoutBusy) return;

  const count = Number(quantity.value);
  const tier = selectedTier(event);
  if (!tier) return;
  const phoneValue = phone.value.trim();
  const normalizedPhone = phoneValue.replace(/[\s()-]/g, "").replace(/^\+/, "").replace(/^0/, "254");
  const amount = Number(tier.price) * count;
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
    checkoutUrl.searchParams.set("reference", `TQ-${event.id.slice(0, 12)}-${tier.id.toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);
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
