import { h, replaceChildren, text } from "../dom.js";
import { money, number } from "../format.js";
import { buildClients, getProfiles } from "../store.js";
import { emptyRow } from "./table.js";

const COLUMN_COUNT = 4;

function profileRow(profile) {
  const clients = buildClients().filter((client) => client.phone === profile.uid).length;
  return h("tr", {},
    h("td", {},
      h("span", { class: "cell-avatar" },
        profile.logoUrl ? h("img", { class: "cell-avatar-img", src: profile.logoUrl, alt: "" })
          : h("i", { text: profile.initials || profile.name.slice(0, 2).toUpperCase() }),
        h("strong", { class: "cell-main", text: profile.name })
      ),
        h("span", { class: "cell-meta", text: profile.type === "club" ? "Club" : "Person" }),
        h("button", { class: "link", type: "button", dataset: { viewProfile: profile.slug || profile.uid }, text: "View" })
    ),
    h("td", { text: profile.location || "—" }),
    h("td", { class: "num", text: String(clients) }),
    h("td", { class: "num", text: money(profile.lifetimeSpend || 0) })
  );
}

export function renderProfiles() {
  const query = document.getElementById("profile-filter")?.value.trim().toLowerCase() || "";
  const profiles = getProfiles();

  const total = document.getElementById("profile-total");
  if (total) text("profile-total", number(profiles.length));

  const rows = profiles
    .filter((profile) => `${profile.name} ${profile.location || ""} ${profile.type}`.toLowerCase().includes(query))
    .map(profileRow);

  const wrap = document.getElementById("profiles-table");
  if (!wrap) return;
  replaceChildren(
    wrap,
    rows.length ? rows : emptyRow(COLUMN_COUNT, "No profiles yet. Build one from the People view.")
  );
}

export function renderProfileHeader(profile) {
  const nameNode = document.getElementById("profile-name");
  const typeNode = document.getElementById("profile-type");
  const bioNode = document.getElementById("profile-bio");
  const avatarNode = document.getElementById("profile-avatar");
  if (nameNode) nameNode.textContent = profile.name;
  if (typeNode) typeNode.textContent = `${profile.type === "club" ? "Club" : "Person"} · ${profile.location || "No location"}`;
  if (bioNode) bioNode.textContent = profile.bio || "No bio yet.";
  if (avatarNode) {
    if (profile.logoUrl) { avatarNode.src = profile.logoUrl; avatarNode.hidden = false; }
    else { avatarNode.hidden = true; avatarNode.textContent = profile.name.slice(0, 2).toUpperCase(); }
  }
  document.documentElement.style.setProperty("--profile-accent", profile.accentColor || "#c650f2");
}

export function openProfileView(slug) {
  const profiles = getProfiles();
  const profile = profiles.find((p) => p.slug === slug) || profiles.find((p) => p.uid === slug);
  if (!profile) {
    toast("Profile not found.");
    return;
  }
  document.getElementById("profile-slug").value = profile.slug || profile.uid;
  renderProfileHeader(profile);
  const tagsWrap = document.getElementById("profile-tags");
  if (tagsWrap) {
    replaceChildren(tagsWrap, (profile.tags || []).map((tag) =>
      h("span", { style: "font-size:12px;color:var(--profile-accent,var(--rose));border:1px solid var(--profile-accent,var(--rose));padding:2px 8px;border-radius:999px;text-transform:uppercase;letter-spacing:0.08em;" }, tag)
    ));
  }
  const dialog = document.getElementById("profile-view-dialog");
  if (dialog && !dialog.open) dialog.showModal();
}
