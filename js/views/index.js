import { renderOverview } from "./overview.js";
import { renderEvents } from "./events.js";
import { renderSales } from "./sales.js";
import { renderPeople } from "./people.js";
import { renderProfiles } from "./profiles.js";
import { renderPayments } from "./payments.js";

const RENDERERS = {
  overview: renderOverview,
  events: renderEvents,
  transactions: renderSales,
  clients: renderPeople,
  profiles: renderProfiles,
  pos: renderPayments,
};

let activeView = null;

export function setActiveView(name) {
  activeView = name;
}

export function renderAll() {
  const renderer = RENDERERS[activeView];
  if (renderer) renderer();
}

export function renderActiveView() {
  renderAll();
}
