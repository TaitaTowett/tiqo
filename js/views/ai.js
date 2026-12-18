const CATEGORIES = ["Conference", "Concert", "Festival", "Sports", "Class", "Community", "Food & drink", "Other"];

const IDEAS = {
  Conference: [
    { name: "Nairobi Tech Summit 2027", venue: "KICC, Nairobi", tiers: [{ id: "regular", name: "Regular", price: 2500, capacity: 300 }, { id: "vip", name: "VIP", price: 6000, capacity: 80 }, { id: "vvip", name: "VVIP", price: 12000, capacity: 20 }] },
    { name: "Digital Marketing Masterclass", venue: "iHub, Nairobi", tiers: [{ id: "regular", name: "Regular", price: 1800, capacity: 150 }, { id: "vip", name: "VIP", price: 4500, capacity: 40 }] }
  ],
  Concert: [
    { name: "Coastal Sounds Live", venue: "Mombasa Sports Club", tiers: [{ id: "regular", name: "Regular", price: 3000, capacity: 500 }, { id: "vip", name: "VIP", price: 7000, capacity: 100 }, { id: "vvip", name: "VVIP", price: 15000, capacity: 25 }] },
    { name: "Nairobi Jazz Night", venue: "The Alchemist, Nairobi", tiers: [{ id: "regular", name: "Regular", price: 2000, capacity: 250 }, { id: "vip", name: "VIP", price: 5000, capacity: 60 }] }
  ],
  Festival: [
    { name: "Rift Valley Food & Music Festival", venue: "Nakuru Showground", tiers: [{ id: "regular", name: "Regular", price: 1500, capacity: 1000 }, { id: "vip", name: "VIP", price: 3500, capacity: 200 }, { id: "vvip", name: "VVIP", price: 8000, capacity: 40 }] },
    { name: "Lamu Cultural Festival", venue: "Lamu Waterfront", tiers: [{ id: "regular", name: "Regular", price: 1200, capacity: 600 }, { id: "vip", name: "VIP", price: 3000, capacity: 120 }] }
  ],
  Sports: [
    { name: "Karura 10K Charity Run", venue: "Karura Forest, Nairobi", tiers: [{ id: "regular", name: "Regular", price: 1000, capacity: 300 }, { id: "vip", name: "VIP", price: 2500, capacity: 60 }] },
    { name: "Nairobi Basketball Invitational", venue: "Moi Stadium", tiers: [{ id: "regular", name: "Regular", price: 800, capacity: 400 }, { id: "vip", name: "VIP", price: 2000, capacity: 80 }, { id: "vvip", name: "VVIP", price: 4500, capacity: 20 }] }
  ],
  Class: [
    { name: "Pottery Weekend Workshop", venue: "Karen Village Studios", tiers: [{ id: "regular", name: "Regular", price: 3500, capacity: 25 }] },
    { name: "Swahili Cooking Class", venue: "Old Town Mombasa", tiers: [{ id: "regular", name: "Regular", price: 2500, capacity: 30 }, { id: "vip", name: "VIP", price: 5000, capacity: 10 }] }
  ],
  Community: [
    { name: "Neighborhood Clean-up & Fair", venue: "Kamukunji Grounds", tiers: [{ id: "regular", name: "Regular", price: 0, capacity: 500 }] },
    { name: "Local Artisans Market", venue: "Village Market, Nairobi", tiers: [{ id: "regular", name: "Regular", price: 500, capacity: 400 }] }
  ],
  "Food & drink": [
    { name: "Nyama Choma Fest", venue: "Uhuru Gardens, Nairobi", tiers: [{ id: "regular", name: "Regular", price: 1000, capacity: 700 }, { id: "vip", name: "VIP", price: 2500, capacity: 150 }] },
    { name: "Craft Beer & Chill", venue: "Ngong Road Brewery", tiers: [{ id: "regular", name: "Regular", price: 1500, capacity: 200 }, { id: "vip", name: "VIP", price: 3500, capacity: 50 }] }
  ],
  Other: [
    { name: "Pop-Up Community Cinema", venue: "Rooftop, Westlands", tiers: [{ id: "regular", name: "Regular", price: 1200, capacity: 120 }] }
  ]
};

export let pendingAiEvent = null;

export function takeAiEvent() {
  const event = pendingAiEvent;
  pendingAiEvent = null;
  return event;
}

function pickIdea(category) {
  const list = IDEAS[category] || IDEAS.Other;
  return list[Math.floor(Math.random() * list.length)];
}

function money(value) {
  return `KES ${new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 }).format(Number(value) || 0)}`;
}

export function openAiDialog() {
  const dialog = document.getElementById("ai-dialog");
  const theme = document.getElementById("ai-theme").value.trim() || "Community";
  const categorySelect = document.getElementById("ai-category");
  const category = categorySelect.value;
  const result = document.getElementById("ai-result");
  const applyBtn = document.getElementById("ai-apply");

  const idea = pickIdea(category);
  const tiersHtml = idea.tiers.map((t) =>
    `<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px;"><span>${t.name}</span><strong>${money(t.price)} · ${t.capacity} seats</strong></div>`
  ).join("");

  result.innerHTML = `
    <p style="margin:0 0 10px;color:var(--muted);font-size:13px;"><strong>Suggested event:</strong> ${idea.name}</p>
    <p style="margin:0 0 12px;color:var(--muted);font-size:13px;"><strong>Category:</strong> ${category} &nbsp;·&nbsp; <strong>Suggested venue:</strong> ${idea.venue}</p>
    <p style="margin:0 0 10px;color:var(--muted);font-size:13px;"><strong>Theme:</strong> ${theme}</p>
    <div style="margin-bottom:10px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;">Suggested ticket tiers</p>
      ${tiersHtml}
    </div>
  `;

  applyBtn.onclick = () => {
    const idea = pickIdea(category);
    pendingAiEvent = { ...idea, category, name: idea.name, venue: idea.venue, ticketTiers: idea.tiers };
    const form = document.getElementById("event-form");
    if (form) {
      const name = form.elements.namedItem("name");
      const cat = form.elements.namedItem("category");
      const venue = form.elements.namedItem("venue");
      if (name) name.value = idea.name || "";
      if (cat) cat.value = idea.category || category;
      if (venue) venue.value = idea.venue || "";
      const tiers = idea.tiers || [];
      const map = {
        regularPrice: "regular", regularCapacity: "regular",
        vipPrice: "vip", vipCapacity: "vip",
        vvipPrice: "vvip", vvipCapacity: "vvip"
      };
      for (const [field, tierId] of Object.entries(map)) {
        const input = form.elements.namedItem(field);
        const tier = tiers.find((t) => t.id === tierId);
        if (input && tier) {
          input.value = field.endsWith("Price") ? tier.price : tier.capacity;
        }
      }
    }
    const eventDialog = document.getElementById("event-dialog");
    dialog.close();
    if (eventDialog && !eventDialog.open) eventDialog.showModal();
  };

  if (!dialog.open) dialog.showModal();
}

export function initAi() {
  document.getElementById("ai-button")?.addEventListener("click", openAiDialog);
}
