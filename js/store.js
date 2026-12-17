const STORAGE_KEY = "tiqo.venue-preview.v1";

const SEED = {
  events: [
    { id: "evt_001", name: "Nairobi Design Week", category: "Conference", venue: "KICC, Nairobi", date: "2026-12-18", time: "09:00", price: 1500, capacity: 200 },
    { id: "evt_002", name: "Karura Holiday Run", category: "Sports", venue: "Karura Forest, Nairobi", date: "2026-12-20", time: "07:00", price: 800, capacity: 120 },
    { id: "evt_003", name: "Jamhuri Food Market", category: "Food & drink", venue: "Uhuru Gardens, Nairobi", date: "2026-12-27", time: "10:00", price: 500, capacity: 500 }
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
    { id: "pos_1", name: "Main bar till", provider: "ClubTill", initials: "CT", status: "Connected" },
    { id: "pos_2", name: "Second floor terminal", provider: "Setup request", initials: "+", status: "Setup needed" }
  ]
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isEvent(value) {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string" && typeof value.date === "string";
}

function isTransaction(value) {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.client === "string"
    && typeof value.phone === "string"
    && typeof value.date === "string"
    && typeof value.channel === "string"
    && Number.isFinite(Number(value.amount))
    && Number.isFinite(Number(value.quantity));
}

function isConnection(value) {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string" && typeof value.provider === "string";
}

function normalizeStore(saved) {
  return {
    events: saved.events.filter(isEvent),
    transactions: saved.transactions.filter(isTransaction),
    pos: saved.pos.filter(isConnection)
  };
}

function readStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (isRecord(saved) && Array.isArray(saved.events) && Array.isArray(saved.transactions) && Array.isArray(saved.pos)) {
      return normalizeStore(saved);
    }
  } catch {
    // A corrupt or unreadable preview falls back to the seed data.
  }
  return structuredClone(SEED);
}

let data = readStore();

export function getData() {
  return data;
}

export function replaceData(next) {
  data = normalizeStore({
    events: Array.isArray(next.events) ? next.events : [],
    transactions: Array.isArray(next.transactions) ? next.transactions : [],
    pos: Array.isArray(next.pos) ? next.pos : []
  });
}

export function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getEvent(id) {
  return data.events.find((event) => event.id === id);
}

export function completedTransactions() {
  return data.transactions.filter((transaction) => transaction.status === "Completed");
}

export function eventSales(eventId) {
  return completedTransactions()
    .filter((transaction) => transaction.eventId === eventId)
    .reduce((total, transaction) => total + Number(transaction.amount), 0);
}

export function eventTickets(eventId) {
  return completedTransactions()
    .filter((transaction) => transaction.eventId === eventId)
    .reduce((total, transaction) => total + Number(transaction.quantity), 0);
}

export function totalSales() {
  return completedTransactions().reduce((total, transaction) => total + Number(transaction.amount), 0);
}

export function totalTickets() {
  return completedTransactions().reduce((total, transaction) => total + Number(transaction.quantity), 0);
}

export function attendeeCount() {
  return new Set(data.transactions.map((transaction) => transaction.phone)).size;
}

export function addEvent(event) {
  data.events.push(event);
}

export function addSale(sale) {
  data.transactions.unshift(sale);
}

export function addConnection(connection) {
  data.pos.push(connection);
}

export function buildClients() {
  const map = new Map();
  for (const transaction of data.transactions) {
    const current = map.get(transaction.phone) || {
      name: transaction.client,
      phone: transaction.phone,
      visits: 0,
      spend: 0,
      first: transaction.date,
      last: transaction.date
    };
    current.visits += 1;
    current.spend += Number(transaction.amount);
    if (transaction.date < current.first) current.first = transaction.date;
    if (transaction.date > current.last) current.last = transaction.date;
    map.set(transaction.phone, current);
  }
  return [...map.values()].sort((a, b) => b.spend - a.spend);
}
