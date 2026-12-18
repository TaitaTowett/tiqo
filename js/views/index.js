import { renderOverview } from "./overview.js";
import { renderEvents } from "./events.js";
import { renderSales } from "./sales.js";
import { renderPeople } from "./people.js";
import { renderProfiles } from "./profiles.js";
import { renderPayments } from "./payments.js";

export function renderAll() {
  renderOverview();
  renderEvents();
  renderSales();
  renderPeople();
  renderProfiles();
  renderPayments();
}
