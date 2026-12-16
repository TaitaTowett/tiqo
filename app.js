const KEY = "tiqo.venue-preview.v1";
const seed = {
  events: [
    { id: "evt_001", name: "Nairobi Design Week", category: "Conference", venue: "KICC, Nairobi", date: "2026-12-18", time: "09:00", price: 1500, capacity: 200, icon: "✳" },
    { id: "evt_002", name: "Karura Holiday Run", category: "Sports", venue: "Karura Forest, Nairobi", date: "2026-12-20", time: "07:00", price: 800, capacity: 120, icon: "↗" },
    { id: "evt_003", name: "Jamhuri Food Market", category: "Food & drink", venue: "Uhuru Gardens, Nairobi", date: "2026-12-27", time: "10:00", price: 500, capacity: 500, icon: "✳" }
  ],
  transactions: [
    { id: "TQ-84291", client: "Amina Kilonzo", phone: "+254 712 345 678", initials: "AK", eventId: "evt_001", amount: 42000, quantity: 85, channel: "Online", method: "M-Pesa", date: "2026-12-10T11:42:00+03:00", status: "Completed" },
    { id: "TQ-84290", client: "James Mwangi", phone: "+254 722 456 789", initials: "JM", eventId: "evt_001", amount: 32500, quantity: 66, channel: "POS", method: "Card", date: "2026-12-10T11:15:00+03:00", status: "Completed" },
    { id: "TQ-84287", client: "Miriam Otieno", phone: "+254 733 567 890", initials: "MO", eventId: "evt_002", amount: 28000, quantity: 52, channel: "Online", method: "M-Pesa", date: "2026-12-10T10:48:00+03:00", status: "Completed" },
    { id: "TQ-84283", client: "Brian Wanjala", phone: "+254 701 234 567", initials: "BW", eventId: "evt_002", amount: 18000, quantity: 34, channel: "POS", method: "M-Pesa", date: "2026-12-10T09:54:00+03:00", status: "Completed" },
    { id: "TQ-84279", client: "Zawadi Njeri", phone: "+254 711 222 333", initials: "ZN", eventId: "evt_003", amount: 15000, quantity: 28, channel: "Online", method: "M-Pesa", date: "2026-12-10T09:17:00+03:00", status: "Completed" },
    { id: "TQ-84277", client: "Peter Kamau", phone: "+254 722 111 000", initials: "PK", eventId: "evt_001", amount: 13000, quantity: 21, channel: "POS", method: "Cash", date: "2026-12-10T08:33:00+03:00", status: "Completed" }
  ],
  pos: [
    { id: "pos_1", name: "Main bar till", provider: "ClubTill", initials: "CT", status: "Connected", description: "Door and bar counter · Last sync 4 min ago", contact: "" },
    { id: "pos_2", name: "Second floor terminal", provider: "Setup request", initials: "+", status: "Setup needed", description: "Connect a second point of sale", contact: "" }
  ]
};
let data = readStore();
let activeTransactionFilter = "all";
let toastTimer;

function readStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.events) && Array.isArray(saved.transactions) && Array.isArray(saved.pos)) return saved;
  } catch {}
  return structuredClone(seed);
}
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch { toast("Could not save this preview in the browser. Check available storage."); }
}
function money(value) { return "KES " + new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 }).format(value); }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function getEvent(id) { return data.events.find(event => event.id === id); }
function eventSales(id) { return data.transactions.filter(tx => tx.eventId === id && tx.status === "Completed").reduce((sum, tx) => sum + tx.amount, 0); }
function eventTickets(id) { return data.transactions.filter(tx => tx.eventId === id && tx.status === "Completed").reduce((sum, tx) => sum + tx.quantity, 0); }
function dateLabel(value, options = { day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("en-KE", options).format(new Date(value + (value.length === 10 ? "T12:00:00" : "")));
}
function initials(name) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase(); }
function toast(message) {
  const node = document.getElementById("toast");
  node.textContent = message;
  node.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("visible"), 3800);
}
function setView(name) {
  document.querySelectorAll(".page").forEach(page => page.classList.toggle("active", page.id === "view-" + name));
  document.querySelectorAll(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.view === name));
  const titles = { overview: "Overview", events: "Events", transactions: "Transactions", clients: "Clients", pos: "POS connections" };
  document.getElementById("breadcrumb-current").textContent = titles[name] || "Overview";
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function renderOverview() {
  const gross = data.transactions.filter(tx => tx.status === "Completed").reduce((sum, tx) => sum + tx.amount, 0);
  const count = data.transactions.filter(tx => tx.status === "Completed").reduce((sum, tx) => sum + tx.quantity, 0);
  const people = new Set(data.transactions.map(tx => tx.phone));
  document.getElementById("metric-gross").textContent = money(gross);
  document.getElementById("metric-tickets").textContent = count.toLocaleString("en-KE");
  document.getElementById("metric-clients").textContent = people.size.toLocaleString("en-KE");
  document.getElementById("metric-pos").innerHTML = escapeHtml(String(data.pos.filter(pos => pos.status === "Connected").length)) + " <em>of " + escapeHtml(String(Math.max(data.pos.length, 2))) + "</em>";
  document.getElementById("metric-pos").nextElementSibling.innerHTML = '<span class="connection-status">● ' + data.pos.filter(pos => pos.status === "Connected").length + ' active</span> · ' + data.pos.filter(pos => pos.status !== "Connected").length + ' setup needed';
  document.getElementById("nav-event-count").textContent = String(data.events.length);
  const events = [...data.events].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  document.getElementById("overview-event-list").innerHTML = events.map(event => {
    const date = new Date(event.date + "T12:00:00");
    return '<article class="compact-event"><span class="event-datebox"><small>' + date.toLocaleDateString("en-KE", { month: "short" }).toUpperCase() + '</small><b>' + date.getDate() + '</b></span><span class="compact-event-info"><strong>' + escapeHtml(event.name) + '</strong><small>' + escapeHtml(event.venue) + ' · ' + escapeHtml(event.time) + '</small></span><span class="event-sales"><strong>' + money(eventSales(event.id)) + '</strong><small>' + eventTickets(event.id) + ' tickets sold</small></span></article>';
  }).join("") || '<p class="empty-copy">Create your first event to start your line-up.</p>';
  document.getElementById("overview-transaction-list").innerHTML = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map(tx => {
    const event = getEvent(tx.eventId);
    return '<article class="activity-row"><span class="activity-avatar">' + escapeHtml(tx.initials || initials(tx.client)) + '</span><span class="activity-info"><strong>' + escapeHtml(tx.client) + '</strong><small>' + escapeHtml(event?.name || "Event") + ' · ' + escapeHtml(tx.channel) + '</small></span><span class="activity-amount">' + money(tx.amount) + '<small>Completed</small></span></article>';
  }).join("");
}
function renderEvents() {
  const query = document.getElementById("event-filter").value.trim().toLowerCase();
  const events = [...data.events].filter(event => (event.name + event.venue + (event.category || "Other")).toLowerCase().includes(query)).sort((a,b) => a.date.localeCompare(b.date));
  document.getElementById("event-total").textContent = String(data.events.length);
  document.getElementById("events-table").innerHTML = events.map(event => {
    const sold = eventTickets(event.id);
    return '<tr><td><span class="event-cell"><span class="event-thumb">' + escapeHtml(event.icon || "✳") + '</span>' + escapeHtml(event.name) + '</span></td><td><span class="event-category">' + escapeHtml(event.category || "Other") + '</span></td><td>' + escapeHtml(dateLabel(event.date, { day: "numeric", month: "short", year: "numeric" })) + ' · ' + escapeHtml(event.time) + '</td><td><span class="status-tag">On sale</span></td><td>' + sold + ' / ' + Number(event.capacity).toLocaleString("en-KE") + '</td><td>' + money(eventSales(event.id)) + '</td><td><button class="row-link" data-copy-event="' + escapeHtml(event.id) + '">Copy link</button></td></tr>';
  }).join("") || '<tr><td colspan="7" class="muted-cell">No matching events.</td></tr>';
}
function renderTransactions() {
  const query = document.getElementById("transaction-search").value.trim().toLowerCase();
  const all = [...data.transactions].sort((a,b) => b.date.localeCompare(a.date));
  const rows = all.filter(tx => {
    const event = getEvent(tx.eventId);
    const matchesFilter = activeTransactionFilter === "all" || tx.channel.toLowerCase() === activeTransactionFilter;
    return matchesFilter && (tx.id + tx.client + tx.phone + (event?.name || "")).toLowerCase().includes(query);
  });
  const online = all.filter(tx => tx.channel === "Online").reduce((sum, tx) => sum + tx.amount, 0);
  const pos = all.filter(tx => tx.channel === "POS").reduce((sum, tx) => sum + tx.amount, 0);
  document.getElementById("transaction-volume").textContent = money(online + pos);
  document.getElementById("transaction-total").textContent = String(all.length);
  document.getElementById("pos-volume").textContent = money(pos);
  document.querySelector("#view-transactions .summary-strip > div:nth-child(3) strong").textContent = money(online);
  document.getElementById("all-transactions-count").textContent = String(all.length);
  document.getElementById("transactions-table").innerHTML = rows.map(tx => {
    const event = getEvent(tx.eventId);
    return '<tr><td><strong>' + escapeHtml(tx.id) + '</strong></td><td><span class="client-cell"><i>' + escapeHtml(tx.initials || initials(tx.client)) + '</i>' + escapeHtml(tx.client) + '</span><small class="phone-cell">' + escapeHtml(tx.phone) + '</small></td><td>' + escapeHtml(event?.name || "Event") + '</td><td><span class="channel-tag ' + (tx.channel === "POS" ? "pos" : "") + '">' + escapeHtml(tx.channel) + ' · ' + escapeHtml(tx.method) + '</span></td><td>' + escapeHtml(new Date(tx.date).toLocaleDateString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })) + '</td><td><strong>' + money(tx.amount) + '</strong></td><td><span class="status-tag">Completed</span></td></tr>';
  }).join("") || '<tr><td colspan="7" class="muted-cell">No matching transactions.</td></tr>';
}
function buildClients() {
  const map = new Map();
  data.transactions.forEach(tx => {
    const key = tx.phone;
    const current = map.get(key) || { name: tx.client, phone: tx.phone, visits: 0, spend: 0, first: tx.date, last: tx.date };
    current.visits += 1;
    current.spend += tx.amount;
    if (tx.date < current.first) current.first = tx.date;
    if (tx.date > current.last) current.last = tx.date;
    map.set(key, current);
  });
  return [...map.values()].sort((a,b) => b.spend - a.spend);
}
function renderClients() {
  const query = document.getElementById("client-search").value.trim().toLowerCase();
  const clients = buildClients();
  document.getElementById("client-total").textContent = String(clients.length);
  document.getElementById("transactions-table").dataset.clientCount = String(clients.length);
  const matching = clients.filter(client => (client.name + client.phone).toLowerCase().includes(query));
  document.getElementById("clients-table").innerHTML = matching.map(client => '<tr><td><span class="client-cell"><i>' + escapeHtml(initials(client.name)) + '</i><strong>' + escapeHtml(client.name) + '</strong></span></td><td>' + escapeHtml(client.phone) + '</td><td>' + escapeHtml(new Date(client.first).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })) + '</td><td>' + client.visits + '</td><td><strong>' + money(client.spend) + '</strong></td><td>' + escapeHtml(new Date(client.last).toLocaleDateString("en-KE", { day: "numeric", month: "short" })) + '</td></tr>').join("") || '<tr><td colspan="6" class="muted-cell">No matching clients.</td></tr>';
}
function renderPos() {
  document.getElementById("pos-list").innerHTML = data.pos.map(pos => {
    const connected = pos.status === "Connected";
    return '<article class="pos-card"><span class="pos-logo">' + escapeHtml(pos.initials || initials(pos.provider)) + '</span><div class="pos-card-body"><div class="pos-card-head"><h3>' + escapeHtml(pos.name) + '</h3><span class="pos-state ' + (connected ? "" : "pending") + '">● ' + escapeHtml(pos.status) + '</span></div><p>' + escapeHtml(pos.provider) + ' · ' + escapeHtml(pos.description || pos.contact || "Setup request saved") + '</p><div class="pos-card-foot"><span>' + (connected ? "Sales and ticket scans enabled" : "Awaiting integration setup") + '</span><button type="button" data-pos-action="' + escapeHtml(pos.id) + '">' + (connected ? "Connection details" : "View request") + '</button></div></div></article>';
  }).join("");
}
function renderAll() { renderOverview(); renderEvents(); renderTransactions(); renderClients(); renderPos(); }
function openDialog(id) {
  if (id === "sale-dialog") {
    const select = document.getElementById("sale-event");
    select.innerHTML = data.events.map(event => '<option value="' + escapeHtml(event.id) + '">' + escapeHtml(event.name) + ' — ' + money(Number(event.price)) + '</option>').join("");
  }
  document.getElementById(id).showModal();
}
function exportCsv(filename, rows) {
  const csv = rows.map(row => row.map(value => '"' + String(value ?? "").replaceAll('"', '""') + '"').join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
}
document.querySelectorAll(".nav-item").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
document.querySelectorAll("[data-open-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.openView)));
document.getElementById("create-event-button").addEventListener("click", () => openDialog("event-dialog"));
document.getElementById("event-form").addEventListener("submit", event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const entry = { id: "evt_" + crypto.randomUUID().slice(0, 8), name: String(form.get("name")).trim(), venue: String(form.get("venue")).trim(), category: String(form.get("category")) || "Other", date: String(form.get("date")), time: String(form.get("time")), price: Number(form.get("price")), capacity: Number(form.get("capacity")), icon: "✳" };
  if (!entry.name || !entry.venue || !entry.date || !Number.isSafeInteger(entry.price) || !Number.isSafeInteger(entry.capacity) || entry.capacity < 1) return;
  data.events.push(entry); persist(); renderAll(); event.currentTarget.reset(); document.getElementById("event-dialog").close(); toast("Event added to this browser's demo workspace."); setView("events");
});
document.getElementById("record-sale").addEventListener("click", () => openDialog("sale-dialog"));
document.getElementById("record-sale-top").addEventListener("click", () => openDialog("sale-dialog"));
document.getElementById("sale-form").addEventListener("submit", event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const phone = String(form.get("phone")).trim();
  const eventItem = getEvent(String(form.get("event")));
  const quantity = Number(form.get("quantity"));
  if (!eventItem || !phone || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) return;
  const existing = data.transactions.find(tx => tx.phone === phone);
  const client = String(form.get("name")).trim() || existing?.client || "Guest client";
  const sale = { id: "TQ-" + Math.floor(10000 + Math.random() * 89999), client, phone, initials: initials(client), eventId: eventItem.id, amount: Number(eventItem.price) * quantity, quantity, channel: "POS", method: String(form.get("method")), date: new Date().toISOString(), status: "Completed" };
  data.transactions.unshift(sale); persist(); renderAll(); event.currentTarget.reset(); document.getElementById("sale-dialog").close(); toast("Demo sale recorded. No payment was taken."); setView("transactions");
});
document.getElementById("request-pos").addEventListener("click", () => openDialog("pos-dialog"));
document.getElementById("pos-form").addEventListener("submit", event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const provider = String(form.get("provider")).trim();
  const name = String(form.get("name")).trim();
  const contact = String(form.get("contact")).trim();
  if (!provider || !name) return;
  data.pos.push({ id: "pos_" + crypto.randomUUID().slice(0, 8), provider, name, initials: initials(provider), status: "Setup needed", description: contact ? "Contact: " + contact : "Setup request saved", contact });
  persist(); renderAll(); event.currentTarget.reset(); document.getElementById("pos-dialog").close(); toast("POS setup request saved in this demo workspace.");
});
document.getElementById("event-filter").addEventListener("input", renderEvents);
document.getElementById("transaction-search").addEventListener("input", renderTransactions);
document.getElementById("client-search").addEventListener("input", renderClients);
document.querySelectorAll("[data-transaction-filter]").forEach(button => button.addEventListener("click", () => {
  activeTransactionFilter = button.dataset.transactionFilter;
  document.querySelectorAll("[data-transaction-filter]").forEach(tab => tab.classList.toggle("active", tab === button));
  renderTransactions();
}));
document.getElementById("export-transactions").addEventListener("click", () => exportCsv("xperienze-transactions.csv", [["Reference","Client","Phone","Event","Channel","Method","Date","Amount KES","Tickets"], ...data.transactions.map(tx => [tx.id,tx.client,tx.phone,getEvent(tx.eventId)?.name,tx.channel,tx.method,tx.date,tx.amount,tx.quantity])]));
document.getElementById("export-clients").addEventListener("click", () => exportCsv("xperienze-clients.csv", [["Client","Phone","Visits","Total spend KES","First seen","Last purchase"], ...buildClients().map(client => [client.name,client.phone,client.visits,client.spend,client.first,client.last])]));
document.addEventListener("click", async event => {
  const link = event.target.closest("[data-copy-event]");
  if (link) {
    const item = getEvent(link.dataset.copyEvent);
    const url = new URL(window.location.href); url.search = ""; url.hash = "";
    url.searchParams.set("event", item.id);
    try { await navigator.clipboard.writeText(url.href); toast("Preview event link copied."); }
    catch { toast("Copy is unavailable in this browser."); }
  }
  const posButton = event.target.closest("[data-pos-action]");
  if (posButton) toast("Live POS credentials will be available after the production backend is connected.");
});
document.getElementById("workspace-date").textContent = new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()).toUpperCase();
renderAll();
