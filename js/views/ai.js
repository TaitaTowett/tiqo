import { h, replaceChildren, text } from "../dom.js";
import { money } from "../format.js";

const AI_STORAGE_KEY = "tiqo.ai-chat.v1";

const CATEGORIES = ["Conference", "Concert", "Festival", "Sports", "Class", "Community", "Food & drink", "Other"];

const VENUES_BY_CATEGORY = {
  Conference: ["KICC, Nairobi", "iHub, Nairobi", "Sarit Centre, Nairobi", "Westlands, Nairobi"],
  Concert: ["The Alchemist, Nairobi", "Mombasa Sports Club", "Ngong Road Brewery", "Karen Village"],
  Festival: ["Uhuru Gardens, Nairobi", "Nakuru Showground", "Lamu Waterfront", "Kasarani Stadium"],
  Sports: ["Karura Forest, Nairobi", "Moi Stadium", "City Park, Nairobi", "Ngong Racecourse"],
  Class: ["Karen Village Studios", "Old Town Mombasa", "Nairobi Garage", "Java House, Westlands"],
  Community: ["Kamukunji Grounds", "Village Market, Nairobi", "Community Centre, Nairobi", "Local Park"],
  "Food & drink": ["Uhuru Gardens, Nairobi", "Ngong Road Brewery", "Carnivore, Nairobi", "Tamarind, Nairobi"],
  Other: ["Rooftop, Westlands", "Jambo Beach, Diani", "Skyline Lounge, Nairobi"]
};

const TIER_TEMPLATES = {
  Conference: [
    { id: "regular", name: "Regular", price: 2500, capacity: 300 },
    { id: "vip", name: "VIP", price: 6000, capacity: 80 },
    { id: "vvip", name: "VVIP", price: 12000, capacity: 20 }
  ],
  Concert: [
    { id: "regular", name: "Regular", price: 3000, capacity: 500 },
    { id: "vip", name: "VIP", price: 7000, capacity: 100 },
    { id: "vvip", name: "VVIP", price: 15000, capacity: 25 }
  ],
  Festival: [
    { id: "regular", name: "Regular", price: 1500, capacity: 1000 },
    { id: "vip", name: "VIP", price: 3500, capacity: 200 },
    { id: "vvip", name: "VVIP", price: 8000, capacity: 40 }
  ],
  Sports: [
    { id: "regular", name: "Regular", price: 1000, capacity: 300 },
    { id: "vip", name: "VIP", price: 2500, capacity: 60 }
  ],
  Class: [
    { id: "regular", name: "Regular", price: 3500, capacity: 25 },
    { id: "vip", name: "VIP", price: 5000, capacity: 10 }
  ],
  Community: [
    { id: "regular", name: "Regular", price: 0, capacity: 500 }
  ],
  "Food & drink": [
    { id: "regular", name: "Regular", price: 1000, capacity: 700 },
    { id: "vip", name: "VIP", price: 2500, capacity: 150 }
  ],
  Other: [
    { id: "regular", name: "Regular", price: 1200, capacity: 120 }
  ]
};

function slugifyName(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "event";
}

function pickVenue(category) {
  const list = VENUES_BY_CATEGORY[category] || VENUES_BY_CATEGORY.Other;
  return list[Math.floor(Math.random() * list.length)];
}

function generateEventName(theme, category) {
  const adjectives = ["Grand", "Urban", "Vibrant", "Sunset", "Golden", "Coastal", "City", "Heritage", "Modern", "Night"];
  const nouns = ["Fest", "Fair", "Summit", "Night", "Live", "Market", "Weekend", "Pop-Up", "Gala", "Expo"];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const base = theme ? `${theme} ${noun}` : `${adj} ${noun}`;
  return base;
}

function buildAiEvent(theme, category) {
  const name = generateEventName(theme, category);
  const venue = pickVenue(category);
  const tiers = [...TIER_TEMPLATES[category] || TIER_TEMPLATES.Other];
  return { name, category, venue, ticketTiers: tiers, theme };
}

function draftFromPrompt(prompt) {
  if (!/kenco\s*scf/i.test(prompt)) return null;
  return {
    name: "KENCO SCF",
    category: "Conference",
    venue: "Silver Springs Hotel, Hurlingham, Nairobi",
    date: "2026-12-23",
    time: "09:00",
    price: 2000,
    capacity: 100,
    ticketsSold: 28,
    description: "28 tickets were sold before this event was listed.",
    ticketTiers: [{ id: "regular", name: "Regular", price: 2000, capacity: 100 }]
  };
}

function aiEventToText(event) {
  const tiersText = event.ticketTiers
    .map((t) => `• ${t.name}: ${money(t.price)} × ${t.capacity} seats`)
    .join("\n");
  return `*Suggested event: ${event.name}*
Category: ${event.category}
Venue: ${event.venue}
Theme: ${event.theme || "Not specified"}

Suggested ticket tiers:
${tiersText}

Would you like me to apply this to a new event?`;
}

const SYSTEM_INTRO = `Hello! I'm Xperienze AI, your event planning assistant. I can help you:

• Create event concepts with ticket tiers and pricing
• Choose venues and categories for your event
• Estimate attendance and revenue
• Get marketing and promotion tips

Just tell me what kind of event you'd like to organize, and I'll build a full concept for you.`;

function isGreeting(text) {
  return /^(hi|hello|hey|good (morning|afternoon|evening)|start|help)\b/i.test(text.trim());
}

function extractCategory(text) {
  for (const cat of CATEGORIES) {
    if (new RegExp(cat, "i").test(text)) return cat;
  }
  return null;
}

function extractTheme(text) {
  const t = text.trim();
  if (t.length < 3) return "";
  return t;
}

function aiResponse(userText) {
  const t = userText.trim().toLowerCase();

  if (isGreeting(userText)) {
    return SYSTEM_INTRO;
  }

  if (/apply|use this|create event|make event|build event/i.test(t)) {
    return "I can apply a suggested event to your event creation form. Tell me what kind of event you want (e.g. 'a tech conference in Nairobi' or 'a music festival'), then I'll generate it and you can apply it.";
  }

  if (/price|pricing|cost|charge|fee|kes|ticket/i.test(t)) {
    const category = extractCategory(t) || "Other";
    const tiers = TIER_TEMPLATES[category] || TIER_TEMPLATES.Other;
    const examples = tiers.map((tier) => `• ${tier.name}: ${money(tier.price)}`).join("\n");
    return `Ticket pricing for *${category}* events typically looks like:

${examples}

Prices are in KES. You can adjust these when creating your event. Want me to build a full event concept with these tiers?`;
  }

  if (/venue|location|where|place/i.test(t)) {
    const category = extractCategory(t) || "Other";
    const venues = VENUES_BY_CATEGORY[category] || VENUES_BY_CATEGORY.Other;
    const list = venues.map((v) => `• ${v}`).join("\n");
    return `Great venues for *${category}* events:

${list}

Tell me your preferred venue and I'll include it in your event concept.`;
  }

  if (/market|promot|advertis|ticket sell|attendee|crowd/i.test(t)) {
    return `Marketing tips for your event:

• Post on Instagram and TikTok with event hashtags and venue geotags
• WhatsApp groups and community forums work well in Kenya
• Early-bird pricing helps drive first sales
• Partner with local influencers or artists in your category
• List on M-Pesa-enabled ticket platforms for easy payment

Want help building the event itself?`;
  }

  if (/capacity|how many|attendance|audience|seats/i.test(t)) {
    const category = extractCategory(t) || "Other";
    const tiers = TIER_TEMPLATES[category] || TIER_TEMPLATES.Other;
    const total = tiers.reduce((sum, t) => sum + t.capacity, 0);
    return `For a *${category}* event, a typical capacity range is ${tiers[0]?.capacity || 100}–${total} attendees across ticket tiers. Total potential capacity: ${total} seats.

What audience size are you targeting?`;
  }

  // Default: generate an event concept
  const category = extractCategory(t) || "Other";
  const theme = extractTheme(userText);
  const event = buildAiEvent(theme, category);

  return aiEventToText(event);
}

export let pendingAiEvent = null;

export function takeAiEvent() {
  const event = pendingAiEvent;
  pendingAiEvent = null;
  return event;
}

function loadAiHistory() {
  try {
    const raw = localStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAiHistory(messages) {
  try {
    localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(messages.slice(-50)));
  } catch {
    // ignore quota errors
  }
}

function messageBubble(role, content, isAiEvent = false, aiEvent = null) {
  const isUser = role === "user";
  const bubble = h("div", {
    class: `ai-message ${isUser ? "ai-user" : "ai-bot"}`,
    style: isUser
      ? "margin:8px 0;display:flex;flex-direction:column;align-items:flex-end;"
      : "margin:8px 0;display:flex;flex-direction:column;align-items:flex-start;"
  },
    h("div", {
      class: `ai-bubble ${isUser ? "ai-bubble-user" : "ai-bubble-bot"}`,
      style: isUser
        ? "background:var(--rose);color:#fff;padding:10px 14px;border-radius:14px 14px 4px 14px;max-width:80%;"
        : "background:var(--surface);color:var(--text);padding:10px 14px;border-radius:14px 14px 14px 4px;max-width:85%;white-space:pre-line;line-height:1.5;"
    }, content)
  );

  if (isAiEvent && aiEvent) {
    const applyBtn = h("button", {
      type: "button",
      class: "primary",
      style: "margin-top:10px;padding:8px 16px;font-size:12px;"
    }, "Apply to new event");
    applyBtn.addEventListener("click", () => {
      pendingAiEvent = { ...aiEvent, category: aiEvent.category, name: aiEvent.name, venue: aiEvent.venue, ticketTiers: aiEvent.ticketTiers };
      const dialog = document.getElementById("ai-dialog");
      dialog.close();
      const eventDialog = document.getElementById("event-dialog");
      const form = document.getElementById("event-form");
      if (form) {
        const name = form.elements.namedItem("name");
        const cat = form.elements.namedItem("category");
        const venue = form.elements.namedItem("venue");
        const date = form.elements.namedItem("date");
        const time = form.elements.namedItem("time");
        const description = form.elements.namedItem("description");
        const ticketsSold = form.elements.namedItem("ticketsSold");
        if (name) name.value = aiEvent.name || "";
        if (cat) cat.value = aiEvent.category || "Other";
        if (venue) venue.value = aiEvent.venue || "";
        if (date) date.value = aiEvent.date || "";
        if (time) time.value = aiEvent.time || "09:00";
        if (description) description.value = aiEvent.description || "";
        if (ticketsSold) ticketsSold.value = aiEvent.ticketsSold || 0;
        const tierInputs = form.querySelectorAll(".ticket-tier-fields input");
        const tiers = aiEvent.ticketTiers || [];
        tierInputs.forEach((input) => {
          const tier = tiers.find((t) => t.id === input.name.replace(/Price|Capacity$/i, ""));
          if (!tier) return;
          if (input.name.endsWith("Price")) input.value = tier.price;
          if (input.name.endsWith("Capacity")) input.value = tier.capacity;
        });
      }
      if (eventDialog && !eventDialog.open) eventDialog.showModal();
      toast("Event concept applied to the event form.");
    });
    bubble.appendChild(applyBtn);
  }

  return bubble;
}

export function openAiDialog() {
    const dialog = document.getElementById("ai-dialog");
    const holder = document.getElementById("ai-chat-holder");
    if (!dialog || !holder) return;

    let messages = loadAiHistory();
    if (messages.length === 0) {
      messages = [{ role: "bot", content: SYSTEM_INTRO }];
      saveAiHistory(messages);
    }

    replaceChildren(holder, ...messages.map((m) => messageBubble(m.role, m.content, m.isAiEvent, m.aiEvent)));

    const input = h("input", {
      class: "input",
      type: "text",
      placeholder: "Ask me about event planning…",
      style: "width:100%;min-height:44px;margin-top:12px;"
    });
    const send = h("button", {
      type: "button",
      class: "primary",
      style: "margin-top:10px;width:100%;min-height:44px;"
    }, "Send");

    let typing = false;
    function scrollBottom() {
      holder.scrollTop = holder.scrollHeight;
    }

    async function sendMessage() {
      if (typing) return;
      const value = input.value.trim();
      if (!value) return;
      input.value = "";

      const userMsg = { role: "user", content: value };
      messages.push(userMsg);
      saveAiHistory(messages);
      holder.appendChild(messageBubble("user", value));
      scrollBottom();

      typing = true;
      const thinking = h("div", {
        class: "ai-message ai-bot",
        style: "margin:8px 0;display:flex;flex-direction:column;align-items:flex-start;opacity:0.7;"
      },
        h("div", {
          class: "ai-bubble ai-bubble-bot",
          style: "background:var(--surface);color:var(--muted);padding:10px 14px;border-radius:14px 14px 14px 4px;max-width:85%;"
        }, "Xperienze AI is typing…")
      );
      holder.appendChild(thinking);
      scrollBottom();

      try {
        const preparedDraft = draftFromPrompt(value);
        const response = preparedDraft
          ? `Suggested event: ${preparedDraft.name}\n${preparedDraft.category} at ${preparedDraft.venue}\n23 December 2026 at 9:00 AM\nKES 2,000 · capacity 100 · 28 already sold\n\nApply this event draft to the creation form?`
          : aiResponse(value);
        const isEvent = /Suggested event:/.test(response);
        let aiEvent = null;
        if (isEvent) {
          const category = extractCategory(value) || "Other";
          const theme = extractTheme(value);
          aiEvent = preparedDraft || buildAiEvent(theme, category);
        }
        const botMsg = { role: "bot", content: response, isAiEvent: !!aiEvent, aiEvent };
        messages.push(botMsg);
        saveAiHistory(messages);
        thinking.remove();
        holder.appendChild(messageBubble("bot", response, !!aiEvent, aiEvent));
      } catch {
        thinking.remove();
        holder.appendChild(messageBubble("bot", "Something went wrong. Try again."));
      } finally {
        typing = false;
      }
      scrollBottom();
      input.focus();
    }

    send.addEventListener("click", sendMessage);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") sendMessage();
    });

    replaceChildren(holder,
      ...messages.map((m) => messageBubble(m.role, m.content, m.isAiEvent, m.aiEvent)),
      h("div", { style: "display:flex;flex-direction:column;gap:8px;margin-top:16px;" }, input, send)
    );

    input.focus();
    scrollBottom();

    if (!dialog.open) dialog.showModal();
}

export function initAi() {
  document.getElementById("ai-button")?.addEventListener("click", openAiDialog);
}
