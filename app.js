import { initAuth } from "./js/auth.js";
import { downloadCsv } from "./js/format.js";
import { editEventFromId, initForms } from "./js/forms.js";
import { setView } from "./js/router.js";
import { startSnow } from "./js/snow.js";
import { debounce } from "./js/dom.js";
import { buildClients, getData, getEvent, replaceData } from "./js/store.js";
import { toast } from "./js/ui.js";
import { renderSharedEvent, startTicketCheckout, updateRouteLink, updateTicketTotal } from "./js/views/event-page.js";
import { renderAll, setActiveView } from "./js/views/index.js";
import { renderEvents } from "./js/views/events.js";
import { renderPeople } from "./js/views/people.js";
import { renderProfiles, openProfileView, openMyConnections } from "./js/views/profiles.js";
import { initProfileBuilder } from "./js/views/profile-builder.js";
import { renderSales, setChannelFilter } from "./js/views/sales.js";
import { checkPayHeroReadiness } from "./js/views/payments.js";
import { showReceipt, openReceiptValidator } from "./js/views/receipt.js";
import { initAi } from "./js/views/ai.js";
import { startAmbientEventGraphics } from "./js/ambient-event.js";

const DATE_OPTIONS = { timeZone: "Africa/Nairobi", weekday: "long", day: "numeric", month: "long" };

function sharedEventId() {
  return new URLSearchParams(window.location.search).get("event");
}

function clearSharedParam() {
  if (!sharedEventId()) return;
  const url = new URL(window.location.href);
  url.searchParams.delete("event");
  window.history.replaceState(null, "", url);
}

function navigate(view) {
  clearSharedParam();
  setView(view);
  setActiveView(view);
  renderAll();
}

function wireNavigation() {
  document.querySelectorAll(".nav-link").forEach((button) => {
    button.addEventListener("click", () => navigate(button.dataset.view));
  });
  document.querySelectorAll("[data-open-view]").forEach((button) => {
    button.addEventListener("click", () => navigate(button.dataset.openView));
  });
}

function wireFilters() {
  const renderEventsDebounced = debounce(renderEvents, 150);
  const renderSalesDebounced = debounce(renderSales, 150);
  const renderPeopleDebounced = debounce(renderPeople, 150);
  const renderProfilesDebounced = debounce(renderProfiles, 150);

  document.getElementById("event-filter").addEventListener("input", renderEventsDebounced);
  for (const id of ["event-location-filter", "event-date-filter", "event-category-filter"]) {
    document.getElementById(id)?.addEventListener("input", renderEventsDebounced);
    document.getElementById(id)?.addEventListener("change", renderEventsDebounced);
  }
  document.getElementById("transaction-search").addEventListener("input", renderSalesDebounced);
  document.getElementById("client-search").addEventListener("input", renderPeopleDebounced);
  document.getElementById("profile-filter").addEventListener("input", renderProfilesDebounced);
  const discoverySearch = document.getElementById("discovery-search");
  const runDiscoverySearch = () => {
    const query = discoverySearch.value.trim();
    if (!query) return;
    const profileMatches = getData().profiles.some((profile) => `${profile.name} ${profile.type} ${profile.location} ${(profile.tags || []).join(" ")}`.toLowerCase().includes(query.toLowerCase()));
    const target = profileMatches ? "profiles" : "events";
    const inputId = profileMatches ? "profile-filter" : "event-filter";
    document.getElementById(inputId).value = query;
    navigate(target);
    document.getElementById(inputId).dispatchEvent(new Event("input", { bubbles: true }));
  };
  discoverySearch?.addEventListener("keydown", (event) => { if (event.key === "Enter") runDiscoverySearch(); });
  document.getElementById("discovery-submit")?.addEventListener("click", runDiscoverySearch);
  document.querySelectorAll("[data-transaction-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-transaction-filter]").forEach((tab) => {
        tab.classList.toggle("active", tab === button);
      });
      setChannelFilter(button.dataset.transactionFilter);
    });
  });
}

function wireExports() {
  document.getElementById("export-transactions").addEventListener("click", () => {
    const rows = [["Reference", "Client", "Phone", "Event", "Channel", "Method", "Date", "Amount KES", "Tickets"]];
    for (const transaction of getData().transactions) {
      rows.push([
        transaction.id,
        transaction.client,
        transaction.phone,
        getEvent(transaction.eventId)?.name || "",
        transaction.channel,
        transaction.method || "",
        transaction.date,
        transaction.amount,
        transaction.quantity
      ]);
    }
    downloadCsv("xperienze-sales.csv", rows);
  });

  document.getElementById("export-clients").addEventListener("click", () => {
    const rows = [["Client", "Phone", "Visits", "Total spend KES", "First seen", "Last purchase"]];
    for (const client of buildClients()) {
      rows.push([client.name, client.phone, client.visits, client.spend, client.first, client.last]);
    }
    downloadCsv("xperienze-people.csv", rows);
  });
}

function wireRowActions() {
  document.addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit-event]");
    if (editButton) {
      editEventFromId(editButton.dataset.editEvent);
      return;
    }
    const copyButton = event.target.closest("[data-copy-event]");
    if (copyButton) {
      const url = new URL(window.location.href);
      url.search = "";
      url.hash = "";
      url.searchParams.set("event", copyButton.dataset.copyEvent);
      try {
        await navigator.clipboard.writeText(url.href);
        toast("Event link copied.");
      } catch {
        toast("Copy is not available in this browser.");
      }
      return;
    }
    const paymentAction = event.target.closest("[data-pos-action]");
    if (paymentAction) {
      if (paymentAction.dataset.posAction === "mpesa") await checkPayHeroReadiness();
      else toast("This payment connection is not configured yet. PayHero M-Pesa is the current live checkout channel.");
      return;
    }
    const viewProfile = event.target.closest("[data-view-profile]");
    if (viewProfile) {
      openProfileView(viewProfile.dataset.viewProfile);
      return;
    }
  });
}

function openProfileRouteFromUrl() {
  const profile = new URLSearchParams(window.location.search).get("profile");
  if (profile) openProfileView(profile, { updateUrl: false });
  else document.getElementById("profile-view-dialog")?.close();
}

function wireEventPage() {
  document.getElementById("route-origin").addEventListener("input", updateRouteLink);
  document.getElementById("ticket-tier").addEventListener("change", updateTicketTotal);
  document.getElementById("ticket-quantity").addEventListener("input", updateTicketTotal);
  document.getElementById("payment-phone").addEventListener("input", updateTicketTotal);
  document.getElementById("continue-ticket-checkout").addEventListener("click", () => {
    updateTicketTotal();
    if (!document.getElementById("continue-ticket-checkout").disabled) startTicketCheckout();
  });
}

function renderDateKicker() {
  const today = new Intl.DateTimeFormat("en-KE", DATE_OPTIONS).format(new Date()).toUpperCase();
  const node = document.getElementById("workspace-date");
  if (node) node.textContent = `${today} · NAIROBI`;
}

function bootStep(label, action) {
  try { action(); }
  catch (error) { console.error(`Xperienze could not initialize ${label}`, error); }
}

function boot() {
  // Wire sign-in first so a later view failure cannot disable organizer access.
  bootStep("Google sign-in", () => initAuth({
    onCloudEvents: (events) => {
      replaceData({ events, transactions: [], pos: [] });
      renderAll();
      if (sharedEventId()) renderSharedEvent(sharedEventId());
    },
    onCloudProfiles: (profiles) => {
      const current = getData();
      replaceData({ events: current.events, transactions: current.transactions, pos: current.pos, profiles });
      renderAll();
      openProfileRouteFromUrl();
      const sharedId = sharedEventId();
      if (sharedId) renderSharedEvent(sharedId);
    }
  }));
  bootStep("date", renderDateKicker);
  bootStep("background motion", startSnow);
  bootStep("event spectrum and county globe", startAmbientEventGraphics);
  bootStep("navigation", wireNavigation);
  bootStep("search and filters", wireFilters);
  bootStep("exports", wireExports);
  bootStep("row actions", wireRowActions);
  document.getElementById("profile-view-dialog")?.addEventListener("close", () => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("profile")) return;
    url.searchParams.delete("profile");
    window.history.replaceState(null, "", url);
  });
  window.addEventListener("popstate", openProfileRouteFromUrl);
  document.getElementById("my-connections-button")?.addEventListener("click", openMyConnections);
  bootStep("event page", wireEventPage);
  bootStep("event forms", initForms);
  bootStep("profiles", initProfileBuilder);
  bootStep("Xperienze AI", initAi);
  bootStep("ticket validation", () => document.getElementById("validate-ticket")?.addEventListener("click", openReceiptValidator));
  setActiveView("overview");
  renderAll();

  const eventId = sharedEventId();
  if (eventId) {
    setView("public-event");
    setActiveView("public-event");
    renderSharedEvent(eventId);
  }

}

boot();
