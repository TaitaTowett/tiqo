const STORAGE_KEY = "tiqo.venue-preview.v1";

import { randomDigits } from "./format.js";

const SEED = {
  events: [
    { id: "nairobi-design-week", name: "Nairobi Design Week", category: "Conference", venue: "KICC, Nairobi", date: "2026-12-18", time: "09:00", price: 1500, capacity: 200, ticketTiers: [
      { id: "regular", name: "Regular", price: 1500, capacity: 120 },
      { id: "vip", name: "VIP", price: 3500, capacity: 60 },
      { id: "vvip", name: "VVIP", price: 7500, capacity: 20 }
    ] },
    { id: "karura-holiday-run", name: "Karura Holiday Run", category: "Sports", venue: "Karura Forest, Nairobi", date: "2026-12-20", time: "07:00", price: 800, capacity: 120, ticketTiers: [
      { id: "regular", name: "Regular", price: 800, capacity: 90 },
      { id: "vip", name: "VIP", price: 1800, capacity: 25 },
      { id: "vvip", name: "VVIP", price: 3500, capacity: 5 }
    ] },
    { id: "jamhuri-food-market", name: "Jamhuri Food Market", category: "Food & drink", venue: "Uhuru Gardens, Nairobi", date: "2026-12-27", time: "10:00", price: 500, capacity: 500, ticketTiers: [
      { id: "regular", name: "Regular", price: 500, capacity: 350 },
      { id: "vip", name: "VIP", price: 1200, capacity: 120 },
      { id: "vvip", name: "VVIP", price: 2500, capacity: 30 }
    ] }
  ],
  transactions: [
    { id: "TQ-84291", client: "Amina Kilonzo", phone: "+254 712 345 678", initials: "AK", eventId: "nairobi-design-week", amount: 42000, quantity: 85, channel: "Online", method: "M-Pesa", date: "2026-12-10T11:42:00+03:00", status: "Completed" },
    { id: "TQ-84290", client: "James Mwangi", phone: "+254 722 456 789", initials: "JM", eventId: "nairobi-design-week", amount: 32500, quantity: 66, channel: "POS", method: "Card", date: "2026-12-10T11:15:00+03:00", status: "Completed" },
    { id: "TQ-84287", client: "Miriam Otieno", phone: "+254 733 567 890", initials: "MO", eventId: "karura-holiday-run", amount: 28000, quantity: 52, channel: "Online", method: "M-Pesa", date: "2026-12-10T10:48:00+03:00", status: "Completed" },
    { id: "TQ-84283", client: "Brian Wanjala", phone: "+254 701 234 567", initials: "BW", eventId: "karura-holiday-run", amount: 18000, quantity: 34, channel: "POS", method: "M-Pesa", date: "2026-12-10T09:54:00+03:00", status: "Completed" },
    { id: "TQ-84279", client: "Zawadi Njeri", phone: "+254 711 222 333", initials: "ZN", eventId: "jamhuri-food-market", amount: 15000, quantity: 28, channel: "Online", method: "M-Pesa", date: "2026-12-10T09:17:00+03:00", status: "Completed" },
    { id: "TQ-84277", client: "Peter Kamau", phone: "+254 722 111 000", initials: "PK", eventId: "nairobi-design-week", amount: 13000, quantity: 21, channel: "POS", method: "Cash", date: "2026-12-10T08:33:00+03:00", status: "Completed" }
  ],
  profiles: [],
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

function isProfile(value) {
  return isRecord(value) && typeof value.uid === "string" && typeof value.name === "string"
    && typeof value.slug === "string" && typeof value.type === "string";
}

function normalizeStore(saved) {
  return {
    events: saved.events.filter(isEvent),
    transactions: saved.transactions.filter(isTransaction),
    profiles: Array.isArray(saved.profiles) ? saved.profiles.filter(isProfile) : [],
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
    profiles: Array.isArray(next.profiles) ? next.profiles : data.profiles,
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
  const key = String(id || "").trim();
  const normalizedKey = key.toLocaleLowerCase();
  return data.events.find((event) => event.id === key)
    || data.events.find((event) => event.name.trim().toLocaleLowerCase() === normalizedKey);
}

export function getProfiles() {
  return data.profiles;
}

export function getProfileBySlug(slug) {
  const key = String(slug || "").trim().toLocaleLowerCase();
  return data.profiles.find((profile) => profile.slug.toLocaleLowerCase() === key);
}

export function getProfileByUid(uid) {
  return data.profiles.find((profile) => profile.uid === uid);
}

export function replaceProfile(profile) {
  data.profiles = [...data.profiles.filter((item) => item.uid !== profile.uid), profile];
  persist();
}

export function uniqueProfileSlug(name, existing = data.profiles) {
  const base = slugifyName(name);
  let id = base;
  let suffix = 1;
  while (existing.some((item) => item.slug === id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

export function addProfile(profile) {
  const next = {
    uid: profile.uid || `prof_${crypto.randomUUID().slice(0, 8)}`,
    name: String(profile.name || "").trim(),
    slug: profile.slug || uniqueProfileSlug(profile.name),
    type: profile.type || "person",
    bio: String(profile.bio || ""),
    location: String(profile.location || ""),
    tags: Array.isArray(profile.tags) ? profile.tags : [],
    avatarUrl: profile.avatarUrl || "",
    coverUrl: profile.coverUrl || "",
    logoUrl: profile.logoUrl || "",
    email: profile.email || "",
    phone: profile.phone || "",
    socials: profile.socials && typeof profile.socials === "object" ? profile.socials : {},
    mediaItems: Array.isArray(profile.mediaItems) ? profile.mediaItems : [],
    accentColor: profile.accentColor || "#c650f2",
    layout: profile.layout || "modern",
    ownerId: profile.ownerId || "",
    followers: Array.isArray(profile.followers) ? profile.followers : [],
    likes: Number.isFinite(Number(profile.likes)) ? Number(profile.likes) : 0,
    createdAt: profile.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (!next.name) throw new Error("Profile name is required.");
  if (!["person", "dj", "mc", "singer", "venue", "club", "organization", "tour"].includes(next.type)) next.type = "person";
  data.profiles = [...data.profiles, next];
  persist();
  return next;
}

export function removeProfile(uid) {
  data.profiles = data.profiles.filter((item) => item.uid !== uid);
  persist();
}

export function eventLinkKey(event) {
  if (!event) return "";
  return event.name;
}

export function getTicketTiers(event) {
  if (Array.isArray(event?.ticketTiers) && event.ticketTiers.length) return event.ticketTiers;
  if (!event) return [];
  return [{ id: "regular", name: "Regular", price: Number(event.price) || 0, capacity: Number(event.capacity) || 0 }];
}

export function completedTransactions() {
  return data.transactions.filter((transaction) => transaction.status === "Completed");
}

export function eventSales(eventId) {
  return Number(getEvent(eventId)?.initialSales || 0) + completedTransactions()
    .filter((transaction) => transaction.eventId === eventId)
    .reduce((total, transaction) => total + Number(transaction.amount), 0);
}

export function eventTickets(eventId, tierId = null) {
  const recorded = completedTransactions()
    .filter((transaction) => transaction.eventId === eventId
      && (tierId === null
        || transaction.ticketTierId === tierId
        || (tierId === "regular" && !transaction.ticketTierId)))
    .reduce((total, transaction) => total + Number(transaction.quantity), 0);
  const event = getEvent(eventId);
  const advanceSold = tierId === null || tierId === "regular" ? Number(event?.ticketsSold || 0) : 0;
  return recorded + advanceSold;
}

export function totalSales() {
  return completedTransactions().reduce((total, transaction) => total + Number(transaction.amount), 0);
}

export function totalTickets() {
  return completedTransactions().reduce((total, transaction) => total + Number(transaction.quantity), 0);
}

export function getSaleById(id) {
  return data.transactions.find((transaction) => transaction.id === id);
}

export function getSaleByReceipt(receiptCode) {
  const key = String(receiptCode || "").trim();
  return data.transactions.find((transaction) => transaction.receiptCode === key || transaction.id === key);
}

export function markReceiptUsed(receiptCode) {
  const sale = getSaleByReceipt(receiptCode);
  if (!sale) return null;
  sale.receiptUsed = true;
  persist();
  return sale;
}

export function markReceiptSent(receiptCode) {
  const sale = getSaleByReceipt(receiptCode);
  if (!sale) return null;
  sale.receiptSent = true;
  persist();
  return sale;
}

export function receiptValid(receiptCode) {
  const sale = getSaleByReceipt(receiptCode);
  return Boolean(sale && sale.status === "Completed" && !sale.receiptUsed);
}

export function attendeeCount() {
  return new Set(data.transactions.map((transaction) => transaction.phone)).size;
}

export function slugifyName(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "event";
}

export function uniqueEventId(name, existing = data.events) {
  const base = slugifyName(name);
  let id = base;
  let suffix = 1;
  while (existing.some((event) => event.id === id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

export function addEvent(event) {
  const next = { ...event, organizerId: event.organizerId || "" };
  if (!next.id || /^evt_\d+$/.test(String(next.id))) {
    next.id = uniqueEventId(next.name);
  } else if (data.events.some((item) => item.id === next.id)) {
    next.id = uniqueEventId(next.name);
  }
  data.events.push(next);
  return next;
}

export function replaceEvent(eventId, updates) {
  const index = data.events.findIndex((event) => event.id === eventId);
  if (index < 0) return null;
  data.events[index] = { ...data.events[index], ...updates, id: eventId };
  return data.events[index];
}

export function addSale(sale) {
  const next = {
    ...sale,
    id: sale.id || `TQ-${randomDigits(6)}`,
    receiptCode: sale.receiptCode || sale.id || `TQ-${randomDigits(6)}`,
    receiptUsed: Boolean(sale.receiptUsed),
    receiptSent: Boolean(sale.receiptSent),
    issuedAt: sale.issuedAt || new Date().toISOString()
  };
  // Guarantee a unique reference and receipt code so tickets cannot be duplicated.
  let id = next.id;
  let suffix = 1;
  while (data.transactions.some((item) => item.id === id)) {
    id = `TQ-${randomDigits(6)}-${suffix}`;
    suffix += 1;
  }
  next.id = id;
  while (data.transactions.some((item) => item.receiptCode === next.receiptCode && item.id !== id)) {
    next.receiptCode = `TQ-${randomDigits(6)}`;
  }
  data.transactions.unshift(next);
  return next;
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

export function getEventsByOrganizer(organizerId) {
  if (!organizerId) return [];
  return data.events.filter((event) => event.organizerId === organizerId);
}

export function toggleFollowProfile(profileUid, followerId) {
  const profile = data.profiles.find((p) => p.uid === profileUid);
  if (!profile) return null;
  if (!profile.followers) profile.followers = [];
  const index = profile.followers.indexOf(followerId);
  if (index >= 0) {
    profile.followers.splice(index, 1);
  } else {
    profile.followers.push(followerId);
  }
  replaceProfile(profile);
  return profile;
}

export function toggleLikeProfile(profileUid, likerId) {
  const profile = data.profiles.find((p) => p.uid === profileUid);
  if (!profile) return null;
  if (!profile.likers) profile.likers = [];
  const index = profile.likers.indexOf(likerId);
  if (index >= 0) {
    profile.likers.splice(index, 1);
    profile.likes = Math.max(0, (profile.likes || 0) - 1);
  } else {
    profile.likers.push(likerId);
    profile.likes = (profile.likes || 0) + 1;
  }
  replaceProfile(profile);
  return profile;
}

export function isProfileOwner(profile, userId) {
  if (!profile || !userId) return false;
  return String(profile.ownerId || profile.uid) === String(userId);
}
