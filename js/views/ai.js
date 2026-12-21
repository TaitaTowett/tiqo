import { h, replaceChildren, text } from "../dom.js";
import { money } from "../format.js";
import { getData } from "../store.js";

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
  const source = prompt.trim();
  const category = extractCategory(source) || (/conference|summit|workshop|scf/i.test(source) ? "Conference" : "Other");
  const named = source.match(/(?:called|named)\s+["“]?(.+?)["”]?(?=\s+(?:to be hosted|hosted|at|in|on|for|with|from)\b|$)/i);
  const venueMatch = source.match(/(?:hosted\s+in|venue\s+(?:is|at)|at)\s+(.+?)(?=\s+(?:from|on|with|capacity|price|fee|cost|tickets?)\b|$)/i);
  const capacity = Number(source.match(/capacity(?:\s+of)?\s*([\d,]+)/i)?.[1]?.replaceAll(",", "")) || 100;
  const sold = Number(source.match(/([\d,]+)\s+(?:already\s+)?(?:purchased|sold|booked)\s+tickets?/i)?.[1]?.replaceAll(",", "")) || 0;
  const priceText = source.match(/(?:kes|ksh)\s*([\d,]+)/i)?.[1]
    || source.match(/([\d,]+)\s*(?:kes|ksh)?\s*(?:entrance\s+fee|ticket\s+price|per\s+ticket|fee|price)/i)?.[1];
  const price = Number(priceText?.replaceAll(",", "")) || TIER_TEMPLATES[category]?.[0]?.price || 1200;
  const hourMatch = source.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?m?\.?|p\.?m?\.?)\b/i);
  let time = "09:00";
  if (hourMatch) {
    let hour = Number(hourMatch[1]) % 12;
    if (/p/i.test(hourMatch[3])) hour += 12;
    time = `${String(hour).padStart(2, "0")}:${hourMatch[2] || "00"}`;
  }
  const namedDate = source.match(/\bon\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?))?/i)
    || source.match(/\bdate\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?))?/i);
  let date = "";
  if (namedDate && /\b(?:on|date|from)\b/i.test(source)) {
    const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
    const month = namedDate[2] ? months.findIndex((value) => value.startsWith(namedDate[2].toLowerCase().slice(0, 3))) + 1 : 12;
    date = `2026-${String(month).padStart(2, "0")}-${String(Number(namedDate[1])).padStart(2, "0")}`;
  }
  const tiers = [{ id: "regular", name: "Regular", price, capacity }];
  const titleIdea = source.replace(/^(please\s+)?(help me\s+)?(create|draft|plan|organize|host|make)\s+(me\s+)?(an?\s+)?/i, "")
    .split(/\s+(?:at|in|on|for|with|from|to be hosted)\b/i)[0].trim();
  return {
    name: named?.[1]?.trim() || (source.match(/\bkenco\s*scf\b/i) ? "KENCO SCF" : /^(?:an?\s+)?event$/i.test(titleIdea) || !titleIdea ? generateEventName("", category) : titleIdea.slice(0, 80)),
    category,
    venue: venueMatch?.[1]?.trim() || pickVenue(category),
    date,
    time,
    price,
    capacity,
    ticketsSold: Math.min(sold, capacity),
    description: sold ? `${sold} tickets were already sold before this event was listed.` : "",
    ticketTiers: tiers,
    theme: source
  };
}

function discoverEvents(prompt) {
  const words = prompt.toLowerCase().split(/\W+/).filter((word) => word.length > 2 && !["find", "show", "what", "events", "near", "for", "the", "with"].includes(word));
  const matches = getData().events.filter((event) => words.length === 0 || words.some((word) => `${event.name} ${event.venue || ""} ${event.category || ""}`.toLowerCase().includes(word)));
  if (!matches.length) return "I don’t see a matching event in the current listings yet. Try another town or category, or tell me what you want to create.";
  return `Here are events you can explore:\n\n${matches.slice(0, 6).map((event) => `• ${event.name} — ${event.date}, ${event.venue || "venue to be announced"} · from ${money(event.price || 0)}`).join("\n")}\n\nOpen Events and use search to view details or book.`;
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

  if (/discover|find (?:an? )?event|what events|show me events|list events|events in\b/i.test(userText)) return discoverEvents(userText);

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

  // Event planning requests produce a complete form draft with an Apply action.
  if (/create|draft|plan|organize|host|make an event|event called|event named/i.test(userText)) {
    const event = draftFromPrompt(userText);
    return `Suggested event: ${event.name}\nCategory: ${event.category}\nVenue: ${event.venue}\n${event.date ? `Date: ${event.date}\n` : "Date: choose a date in the form\n"}Time: ${event.time}\nTicket price: ${money(event.price)} · capacity ${event.capacity}${event.ticketsSold ? ` · ${event.ticketsSold} already sold` : ""}\n\nApply this draft to the event form and adjust any details before saving.`;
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
        const eventIntent = /create|draft|plan|organize|host|make an event|event called|event named/i.test(value);
        const preparedDraft = eventIntent ? draftFromPrompt(value) : null;
        const response = preparedDraft
          ? `Suggested event: ${preparedDraft.name}\n${preparedDraft.category} at ${preparedDraft.venue}\n${preparedDraft.date ? `Date: ${preparedDraft.date}` : "Date: choose a date"} · ${preparedDraft.time}\n${money(preparedDraft.price)} · capacity ${preparedDraft.capacity}${preparedDraft.ticketsSold ? ` · ${preparedDraft.ticketsSold} already sold` : ""}\n\nApply this draft to the creation form?`
          : aiResponse(value);
        const isEvent = eventIntent && /Suggested event:/.test(response);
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
      } catch (error) {
        console.error("Xperienze AI could not prepare a reply", error);
        thinking.remove();
        const errorReply = { role: "bot", content: "I hit a problem preparing that reply. Please try again or ask me to draft an event." };
        messages.push(errorReply);
        saveAiHistory(messages);
        holder.appendChild(messageBubble("bot", errorReply.content));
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

    const promptActions = h("div", {
      class: "ai-chat-actions",
      style: "display:flex;flex-wrap:wrap;justify-content:flex-start;gap:8px;margin:14px 0 8px;"
    });
    for (const prompt of ["Help me plan an event", "Find events", "Suggest ticket prices"]) {
      const promptButton = h("button", { type: "button", class: "ghost", style: "min-height:36px;padding:0 12px;font-size:12px;" }, prompt);
      promptButton.addEventListener("click", () => {
        input.value = prompt;
        void sendMessage();
      });
      promptActions.appendChild(promptButton);
    }

    replaceChildren(holder, [
      ...messages.map((m) => messageBubble(m.role, m.content, m.isAiEvent, m.aiEvent)),
      promptActions,
      h("div", { style: "display:flex;flex-direction:column;gap:8px;margin-top:16px;" }, input, send)
    ]);

    input.focus();
    scrollBottom();

    if (!dialog.open) dialog.showModal();
}

export function initAi() {
  document.getElementById("ai-button")?.addEventListener("click", openAiDialog);
}
