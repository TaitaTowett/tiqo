import { h, replaceChildren } from "./dom.js";
import { initials, money, saleReference } from "./format.js";
import {
  addConnection,
  addEvent,
  addSale,
  eventTickets,
  getData,
  getEvent,
  getTicketTiers,
  replaceEvent,
  persist
} from "./store.js";
import { createCloudEvent, getCloudEvent, getVerifiedOrganizer, isCloudEventOwner, isCloudReady, notifyProfileSubscribersAboutEvent, requireOrganizer, updateCloudEvent } from "./auth.js";
import { setView } from "./router.js";
import { toast } from "./ui.js";
import { renderAll, setActiveView } from "./views/index.js";
import { showReceipt } from "./views/receipt.js";
import { pendingAiEvent, takeAiEvent } from "./views/ai.js";

const EVENT_CATEGORIES = new Set(["Conference", "Concert", "Festival", "Sports", "Class", "Community", "Food & drink", "Other"]);
const MAX_TICKETS = 20;
const MAX_PRICE = 10000000;
const MAX_CAPACITY = 20000;
let editingEventId = null;

function dialog(id) {
  return document.getElementById(id);
}

function openDialog(id) {
  const node = dialog(id);
  if (node && !node.open) node.showModal();
}

function closeDialog(id) {
  const node = dialog(id);
  if (node?.open) node.close();
}

function readLogoFile(file) {
  if (!file) return Promise.resolve("");
  if (!new Set(["image/jpeg", "image/png"]).has(file.type)) return Promise.reject(new Error("Choose a JPEG or PNG event logo."));
  if (file.size > 250 * 1024) return Promise.reject(new Error("Event logo must be 250 KB or smaller."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that logo image."));
    reader.readAsDataURL(file);
  });
}

function showEventLogo(source) {
  const preview = document.getElementById("event-logo-preview");
  if (!preview) return;
  preview.hidden = !source;
  if (source) preview.src = source;
  else preview.removeAttribute("src");
}

async function readEventForm(form) {
  const values = new FormData(form);
  const logoFile = values.get("logoFile");
  const entry = {
    name: String(values.get("name") || "").trim(),
    category: String(values.get("category") || "Other"),
    venue: String(values.get("venue") || "").trim(),
    date: String(values.get("date") || ""),
    time: String(values.get("time") || ""),
    logoUrl: await readLogoFile(logoFile instanceof File && logoFile.size ? logoFile : null),
    description: String(values.get("description") || "").trim(),
    ticketsSold: Number(values.get("ticketsSold") || 0),
    initialSales: Number(values.get("initialSales") || 0),
    price: Number(values.get("regularPrice")),
    capacity: 0,
    icon: "✦"
  };
  const tierInputs = [
    { id: "regular", name: "Regular", price: values.get("regularPrice"), capacity: values.get("regularCapacity"), required: true },
    { id: "vip", name: "VIP", price: values.get("vipPrice"), capacity: values.get("vipCapacity") },
    { id: "vvip", name: "VVIP", price: values.get("vvipPrice"), capacity: values.get("vvipCapacity") }
  ];
  const ticketTiers = [];
  let invalidTier = false;
  for (const tier of tierInputs) {
    const hasPrice = String(tier.price || "").trim() !== "";
    const hasCapacity = String(tier.capacity || "").trim() !== "";
    if (!tier.required && !hasPrice && !hasCapacity) continue;
    const price = Number(tier.price);
    const capacity = Number(tier.capacity);
    if (!hasPrice || !hasCapacity || !Number.isSafeInteger(price) || price < 100 || price % 100 !== 0 || price > MAX_PRICE
      || !Number.isSafeInteger(capacity) || capacity < 1 || capacity > MAX_CAPACITY) {
      invalidTier = true;
      break;
    }
    ticketTiers.push({ id: tier.id, name: tier.name, price, capacity });
  }
  entry.ticketTiers = ticketTiers;
  entry.capacity = ticketTiers.reduce((total, tier) => total + tier.capacity, 0);
  const valid = entry.name.length > 0 && entry.name.length <= 80
    && entry.venue.length > 0 && entry.venue.length <= 160
    && (!entry.logoUrl || (entry.logoUrl.length <= 350000 && /^data:image\/(png|jpeg);base64,/i.test(entry.logoUrl)))
    && entry.description.length <= 500
    && EVENT_CATEGORIES.has(entry.category)
    && /^\d{4}-\d{2}-\d{2}$/.test(entry.date)
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time)
    && Number.isSafeInteger(entry.price) && entry.price >= 100 && entry.price % 100 === 0 && entry.price <= MAX_PRICE
    && !invalidTier && ticketTiers.length >= 1 && ticketTiers.length <= 3
    && Number.isSafeInteger(entry.capacity) && entry.capacity >= 1 && entry.capacity <= MAX_CAPACITY;
  const soldIsValid = Number.isSafeInteger(entry.ticketsSold) && entry.ticketsSold >= 0 && entry.ticketsSold <= entry.capacity;
  const salesIsValid = Number.isSafeInteger(entry.initialSales) && entry.initialSales >= 0 && entry.initialSales % 100 === 0 && entry.initialSales <= 1000000000;
  return valid && soldIsValid && salesIsValid ? entry : null;
}

async function saveEvent(entry) {
  const submit = document.querySelector("#event-form button[type='submit']");
  const status = document.getElementById("event-form-status");
  if (submit) { submit.disabled = true; submit.textContent = "Saving event…"; }
  if (status) status.textContent = "Saving your event to the database…";
  try {
    const organizer = getVerifiedOrganizer();
    if (!organizer) throw new Error("Sign in with Google as an organizer to create events.");
    if (!isCloudReady()) throw new Error("Cloud database is still connecting. Please try again in a moment.");
    let saved;
    if (editingEventId) {
      const current = getEvent(editingEventId);
      if (current && !entry.logoUrl) entry.logoUrl = current.logoUrl || "";
      saved = await updateCloudEvent(editingEventId, entry);
      replaceEvent(editingEventId, saved);
    } else {
      const id = await createCloudEvent(entry);
      saved = addEvent({ ...entry, id, organizerId: organizer.uid, organizerEmail: organizer.email || "" });
      void notifyProfileSubscribersAboutEvent(id);
    }
    setActiveView("events");
    renderAll();
    document.dispatchEvent(new CustomEvent("xperienze:events-updated"));
    const form = document.getElementById("event-form");
    form.reset();
    showEventLogo("");
    closeDialog("event-dialog");
    toast(editingEventId ? `“${entry.name}” was updated.` : `“${entry.name}” was saved and is ready to share.`);
    editingEventId = null;
    document.querySelector("#event-form button[type='submit']").textContent = "Create event";
    setView("events");
  } catch (error) {
    console.warn(editingEventId ? "Event update failed" : "Event creation failed", error);
    const message = error?.code === "permission-denied"
      ? "Firestore denied this change. Confirm that you are signed in as this event’s organizer and the latest rules are deployed."
      : error?.code === "unavailable"
        ? "Firestore is temporarily unavailable. Your event was not saved; please retry."
        : error?.message || "Could not save the event. Check your sign-in and try again.";
    toast(message);
    if (status) status.textContent = message;
  } finally {
    if (submit) { submit.disabled = false; submit.textContent = editingEventId ? "Save changes" : "Create event"; }
  }
}

async function handleEventSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.getElementById("event-form-status");
  try {
    const entry = await readEventForm(form);
    if (!entry) {
      const message = "Check the event details: each price must be a multiple of KES 100, and sold tickets cannot exceed capacity.";
      if (status) status.textContent = message;
      toast(message);
      return;
    }
    if (status) status.textContent = "";
    requireOrganizer(() => saveEvent(entry));
  } catch (error) {
    const message = error?.message || "Could not prepare your event. Check the form and try again.";
    if (status) status.textContent = message;
    toast(message);
  }
}

function fillSaleEvents() {
  const select = document.getElementById("sale-event");
  const options = getData().events.map((item) => h("option", {
    value: item.id,
    text: `${item.name} — ${money(item.price)}`
  }));
  replaceChildren(select, options);
}

function fillSaleTiers() {
  const event = getEvent(String(document.getElementById("sale-event").value || ""));
  const options = getTicketTiers(event).map((tier) => h("option", {
    value: tier.id,
    text: `${tier.name} · ${money(tier.price)}`
  }));
  replaceChildren(document.getElementById("sale-tier"), options);
}

function handleSaleSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const phone = String(values.get("phone") || "").trim();
  const eventItem = getEvent(String(values.get("event") || ""));
  const ticketTier = getTicketTiers(eventItem).find((tier) => tier.id === String(values.get("tier") || ""));
  const quantity = Number(values.get("quantity"));
  if (!eventItem || !ticketTier || !phone || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS) {
    toast("Check the sale details.");
    return;
  }
  if (quantity > Number(ticketTier.capacity) - eventTickets(eventItem.id, ticketTier.id)) {
    toast("Not enough tickets remain for this event.");
    return;
  }
  const existing = getData().transactions.find((transaction) => transaction.phone === phone);
  const client = String(values.get("name") || "").trim() || existing?.client || "Guest";
  addSale({
    id: saleReference(),
    client,
    phone,
    initials: initials(client),
    eventId: eventItem.id,
    ticketTierId: ticketTier.id,
    ticketTierName: ticketTier.name,
    amount: Number(ticketTier.price) * quantity,
    quantity,
    channel: "POS",
    method: String(values.get("method") || "M-Pesa"),
    date: new Date().toISOString(),
    status: "Completed"
  });
  const saved = persist();
  renderAll();
  form.reset();
  closeDialog("sale-dialog");
  toast(saved ? "Sale recorded." : "Sale recorded for this session only.");
  const sale = getData().transactions[0];
  if (sale) showReceipt(sale);
  setView("transactions");
}

function handleConnectionSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const provider = String(values.get("provider") || "").trim();
  const name = String(values.get("name") || "").trim();
  const contact = String(values.get("contact") || "").trim();
  if (!provider || !name) {
    toast("Provider and connection name are required.");
    return;
  }
  addConnection({
    id: `pos_${crypto.randomUUID().slice(0, 8)}`,
    provider,
    name,
    initials: initials(provider),
    status: "Setup needed",
    contact
  });
  const saved = persist();
  renderAll();
  form.reset();
  closeDialog("pos-dialog");
  toast(saved ? "Connection request saved." : "Saved for this session only.");
}

export function initForms() {
  document.getElementById("eco-create")?.addEventListener("click", () => document.getElementById("ai-button")?.click());
  const beginEventCreation = () => {
      editingEventId = null;
      document.getElementById("event-form").reset();
      showEventLogo("");
      document.getElementById("event-form-status").textContent = "";
      document.querySelector("#event-form button[type='submit']").textContent = "Create event";
      openDialog("event-dialog");
      const suggestion = takeAiEvent();
      if (suggestion) {
        const form = document.getElementById("event-form");
        const name = form.elements.namedItem("name");
        const category = form.elements.namedItem("category");
        const venue = form.elements.namedItem("venue");
        const date = form.elements.namedItem("date");
        const time = form.elements.namedItem("time");
        const description = form.elements.namedItem("description");
        const ticketsSold = form.elements.namedItem("ticketsSold");
        if (name) name.value = suggestion.name || "";
        if (category) category.value = suggestion.category || "Other";
        if (venue) venue.value = suggestion.venue || "";
        if (date) date.value = suggestion.date || "";
        if (time) time.value = suggestion.time || "09:00";
        if (description) description.value = suggestion.description || "";
        if (ticketsSold) ticketsSold.value = suggestion.ticketsSold || 0;
        const tierInputs = form.querySelectorAll(".ticket-tier-fields input");
        const tiers = suggestion.ticketTiers || [];
        tierInputs.forEach((input) => {
          const tier = tiers.find((t) => t.id === input.name.replace(/Price|Capacity$/i, ""));
          if (!tier) return;
          if (input.name.endsWith("Price")) input.value = tier.price;
          if (input.name.endsWith("Capacity")) input.value = tier.capacity;
        });
      }
  };
  document.getElementById("create-event-button").addEventListener("click", beginEventCreation);
  document.getElementById("home-create-event")?.addEventListener("click", beginEventCreation);
  document.getElementById("event-form").addEventListener("submit", handleEventSubmit);
  document.querySelector("#event-form [name='logoFile']")?.addEventListener("change", async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) { showEventLogo(""); return; }
    try {
      showEventLogo(await readLogoFile(file));
      document.getElementById("event-form-status").textContent = "Logo selected. It will be saved with your event.";
    } catch (error) {
      input.value = "";
      showEventLogo("");
      document.getElementById("event-form-status").textContent = error.message;
    }
  });
  document.getElementById("record-sale").addEventListener("click", () => {
    fillSaleEvents();
    fillSaleTiers();
    openDialog("sale-dialog");
  });
  document.getElementById("sale-event").addEventListener("change", fillSaleTiers);
  document.getElementById("sale-form").addEventListener("submit", handleSaleSubmit);
  document.getElementById("request-pos").addEventListener("click", () => openDialog("pos-dialog"));
  document.getElementById("pos-form").addEventListener("submit", handleConnectionSubmit);
  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => {
      button.closest("dialog")?.close();
    });
  });
}

export function editEventFromId(eventId) {
  requireOrganizer(async () => {
    try {
      // Check canonical Firestore data instead of a possibly stale browser copy.
      const item = await getCloudEvent(eventId);
      const organizer = getVerifiedOrganizer();
      if (!isCloudEventOwner(item, organizer)) {
        toast(`This event is not linked to ${organizer?.email || "the signed-in Google account"}. Sign in with the Google account that created it, or ask XPERIENZE support to verify and migrate its owner.`);
        return;
      }
      if (!replaceEvent(item.id, item)) addEvent(item);
      editingEventId = item.id;
      const form = document.getElementById("event-form");
      form.reset();
      form.elements.namedItem("name").value = item.name || "";
      form.elements.namedItem("description").value = item.description || "";
      showEventLogo(item.logoUrl || "");
      form.elements.namedItem("category").value = item.category || "Other";
      form.elements.namedItem("date").value = item.date || "";
      form.elements.namedItem("time").value = item.time || "09:00";
      form.elements.namedItem("venue").value = item.venue || "";
      form.elements.namedItem("regularPrice").value = item.price || "";
      form.elements.namedItem("ticketsSold").value = item.ticketsSold || 0;
      form.elements.namedItem("initialSales").value = item.initialSales || 0;
      const tiers = item.ticketTiers || [{ id: "regular", price: item.price, capacity: item.capacity }];
      for (const tier of ["regular", "vip", "vvip"]) {
        const configured = tiers.find((value) => value.id === tier);
        const price = form.elements.namedItem(`${tier}Price`);
        const capacity = form.elements.namedItem(`${tier}Capacity`);
        if (price) price.value = configured?.price ?? "";
        if (capacity) capacity.value = configured?.capacity ?? "";
      }
      document.getElementById("event-form-status").textContent = item.logoUrl ? "Current logo is saved. Choose another JPEG or PNG to replace it." : "";
      document.querySelector("#event-form button[type='submit']").textContent = "Save changes";
      openDialog("event-dialog");
    } catch (error) {
      console.warn("Could not open event for editing", error);
      toast(error?.code === "permission-denied"
        ? "Firestore did not allow this event to be read. Confirm public event reads are enabled in the deployed rules."
        : error?.message || "Could not load this event for editing. Please try again.");
    }
  });
}
