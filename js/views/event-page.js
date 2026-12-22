import { text } from "../dom.js";
import { dateLabel, money } from "../format.js";
import { eventTickets, getEvent, getProfiles, getTicketTiers } from "../store.js";
import { paymentApiBaseUrl } from "../../firebase-config.js";

const PAYMENT_API = paymentApiBaseUrl.replace(/\/+$/, "");

let activeEventId = null;
let checkoutBusy = false;
let activePaymentRequestId = null;

const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

async function pollPayHeroStatus(requestId, note, button) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    await wait(5000);
    let response;
    let result;
    try {
      response = await fetch(`${PAYMENT_API}/api/payhero-stk-status?requestId=${encodeURIComponent(requestId)}`, { headers: { Accept: "application/json" } });
      result = await response.json();
    } catch {
      note.textContent = "Payment is still being confirmed. Keep this page open and check again shortly.";
      break;
    }
    if (response.status === 404) {
      activePaymentRequestId = null;
      note.textContent = "No payment request was recorded. You can safely try again.";
      button.disabled = false;
      button.textContent = "Pay with PayHero";
      return false;
    }
    if (!response.ok) {
      note.textContent = result?.error || "Payment status could not be checked yet.";
      break;
    }
    if (result.status === "succeeded") {
      note.textContent = "Payment confirmed by PayHero. Your event payment is complete.";
      activePaymentRequestId = null;
      button.disabled = false;
      button.textContent = "Pay with PayHero";
      return true;
    }
    if (result.status === "failed") {
      note.textContent = result.message || "Payment was not completed. You can try again.";
      activePaymentRequestId = null;
      button.disabled = false;
      button.textContent = "Pay with PayHero";
      return false;
    }
    note.textContent = result.message || "Waiting for PayHero to confirm the M-Pesa payment…";
  }
  button.disabled = false;
  button.textContent = "Check payment status";
  note.textContent = "Still waiting for confirmation. Use Check payment status to continue checking; don’t start another payment.";
  return null;
}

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
    if (event.logoUrl) {
      logo.src = event.logoUrl;
      logo.alt = `${event.name} flyer or logo`;
    }
    else logo.removeAttribute("src");
  }
  text("shared-event-name", event.name);
  text("shared-event-meta", `${dateLabel(event.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${event.time}`);
  const host = getProfiles().find((profile) => profile.uid === event.organizerId || profile.ownerId === event.organizerId);
  const hostNode = document.getElementById("shared-event-organizer");
  if (hostNode) {
    hostNode.replaceChildren();
    if (host) {
      hostNode.append("Hosted by ");
      if (host.avatarUrl || host.logoUrl) {
        const image = document.createElement("img");
        image.className = "shared-event-host-avatar";
        image.src = host.avatarUrl || host.logoUrl;
        image.alt = "";
        hostNode.append(image);
      }
      const link = document.createElement("button");
      link.className = "link";
      link.type = "button";
      link.dataset.viewProfile = host.slug || host.uid;
      link.textContent = host.name;
      hostNode.append(link);
    }
  }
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

export async function startTicketCheckout() {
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
  if (activePaymentRequestId) {
    checkoutBusy = true;
    button.disabled = true;
    button.textContent = "Checking payment…";
    await pollPayHeroStatus(activePaymentRequestId, note, button);
    checkoutBusy = false;
    return;
  }

  activePaymentRequestId = crypto.randomUUID();
  checkoutBusy = true;
  button.disabled = true;
  button.textContent = "Sending M-Pesa prompt…";
  note.textContent = "Requesting a secure M-Pesa prompt from PayHero…";
  try {
    const response = await fetch(`${PAYMENT_API}/api/payhero-stk-push`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        requestId: activePaymentRequestId,
        eventId: event.id,
        tierId: tier.id,
        quantity: count,
        phone: normalizedPhone
      })
    });
    const result = await response.json();
    if (!response.ok) {
      activePaymentRequestId = null;
      note.textContent = result?.error || "PayHero could not start this payment. Please try again.";
      button.disabled = false;
      button.textContent = "Pay with PayHero";
      return;
    }
    note.textContent = result.message || "Check your phone and enter your M-Pesa PIN.";
    button.textContent = "Waiting for payment…";
    await pollPayHeroStatus(activePaymentRequestId, note, button);
  } catch (error) {
    note.textContent = "Could not reach PayHero. Your payment status is unknown; check status before retrying.";
    button.disabled = false;
    button.textContent = "Check payment status";
  } finally {
    checkoutBusy = false;
  }
}
