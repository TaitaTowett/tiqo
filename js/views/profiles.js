import { h, replaceChildren, text } from "../dom.js";
import { money, number } from "../format.js";
import { buildClients, getProfiles, getEventsByOrganizer, toggleFollowProfile, toggleLikeProfile, isProfileOwner } from "../store.js";
import { getVerifiedOrganizer } from "../auth.js";
import { emptyRow } from "./table.js";
import { toast } from "../ui.js";

const COLUMN_COUNT = 4;

function profileRow(profile) {
  const clients = buildClients().filter((client) => client.phone === profile.uid).length;
  const events = getEventsByOrganizer(profile.ownerId || profile.uid);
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
    h("td", { class: "num", text: String(events.length) }),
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

export function renderProfileHeader(profile, viewerId) {
  const nameNode = document.getElementById("profile-name");
  const typeNode = document.getElementById("profile-type");
  const bioNode = document.getElementById("profile-bio");
  const avatarNode = document.getElementById("profile-avatar");
  const followersNode = document.getElementById("profile-followers");
  const likesNode = document.getElementById("profile-likes");
  const eventsNode = document.getElementById("profile-events-count");
  const followBtn = document.getElementById("profile-follow-button");
  const likeBtn = document.getElementById("profile-like-button");
  const editBtn = document.getElementById("edit-profile-button");
  const deleteBtn = document.getElementById("delete-profile-button");

  if (nameNode) nameNode.textContent = profile.name;
  if (typeNode) typeNode.textContent = `${profile.type === "club" ? "Club" : profile.type === "organization" ? "Organization" : "Person"} · ${profile.location || "No location"}`;
  if (bioNode) bioNode.textContent = profile.bio || "No bio yet.";
  if (avatarNode) {
    if (profile.logoUrl) {
      avatarNode.innerHTML = `<img src="${profile.logoUrl}" class="avatar-ring" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;border:3px solid var(--rose);">`;
      avatarNode.hidden = false;
    } else {
      avatarNode.innerHTML = "";
      avatarNode.textContent = profile.name.slice(0, 2).toUpperCase();
      avatarNode.hidden = false;
    }
  }
  if (followersNode) text("profile-followers", number(profile.followers ? profile.followers.length : 0));
  if (likesNode) text("profile-likes", number(profile.likes || 0));
  if (eventsNode) {
    const events = getEventsByOrganizer(profile.ownerId || profile.uid);
    text("profile-events-count", number(events.length));
  }

  const owner = isProfileOwner(profile, viewerId);
  if (editBtn) {
    editBtn.hidden = !owner;
    editBtn.textContent = owner ? "Edit profile" : "View as owner";
  }
  if (deleteBtn) {
    deleteBtn.hidden = !owner;
  }

  if (followBtn) {
    if (owner) {
      followBtn.hidden = true;
    } else {
      followBtn.hidden = false;
      followBtn.textContent = (profile.followers || []).includes(viewerId) ? "Unfollow" : "Follow";
      followBtn.onclick = () => {
        const updated = toggleFollowProfile(profile.uid, viewerId);
        if (updated) {
          text("profile-followers", number(updated.followers ? updated.followers.length : 0));
          followBtn.textContent = (updated.followers || []).includes(viewerId) ? "Unfollow" : "Follow";
          toast(`${(updated.followers || []).includes(viewerId) ? "Following" : "Unfollowed"} ${profile.name}.`);
        }
      };
    }
  }

  if (likeBtn) {
    if (owner) {
      likeBtn.hidden = true;
    } else {
      likeBtn.hidden = false;
      likeBtn.textContent = (profile.likers || []).includes(viewerId) ? "Liked" : "Like";
      likeBtn.onclick = () => {
        const updated = toggleLikeProfile(profile.uid, viewerId);
        if (updated) {
          text("profile-likes", number(updated.likes || 0));
          likeBtn.textContent = (updated.likers || []).includes(viewerId) ? "Liked" : "Like";
          toast(`${(updated.likers || []).includes(viewerId) ? "Liked" : "Unliked"} ${profile.name}.`);
        }
      };
    }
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
  const viewer = getVerifiedOrganizer();
  const viewerId = viewer ? viewer.uid : "";
  document.getElementById("profile-slug").value = profile.slug || profile.uid;
  renderProfileHeader(profile, viewerId);
  const tagsWrap = document.getElementById("profile-tags");
  if (tagsWrap) {
    replaceChildren(tagsWrap, (profile.tags || []).map((tag) =>
      h("span", { style: "font-size:12px;color:var(--profile-accent,var(--rose));border:1px solid var(--profile-accent,var(--rose));padding:2px 8px;border-radius:999px;text-transform:uppercase;letter-spacing:0.08em;" }, tag)
    ));
  }
  const eventsList = document.getElementById("profile-events-list");
  if (eventsList) {
    const events = getEventsByOrganizer(profile.ownerId || profile.uid).slice().sort((a, b) => a.date.localeCompare(b.date));
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = events.filter((event) => event.date >= today);
    const previous = events.filter((event) => event.date < today).reverse();
    const card = (event) => h("article", { class: "organizer-event-card" },
      event.logoUrl ? h("img", { class: "organizer-event-art", src: event.logoUrl, alt: `${event.name} logo`, loading: "lazy" }) : h("div", { class: "organizer-event-art", text: event.icon || "✦" }), h("h4", { text: event.name }),
      h("p", { text: event.venue || "Venue to be announced" }), h("strong", { text: `From ${money(event.price || 0)}` }),
      h("a", { class: "primary", href: `?event=${encodeURIComponent(event.name)}`, text: "Book Now" }));
    replaceChildren(eventsList,
      events.length
        ? h("div", { class: "organizer-page" },
          h("header", { class: "organizer-banner" }, h("div", { class: "organizer-banner-avatar", text: profile.name.slice(0, 2).toUpperCase() }), h("div", {}, h("p", { class: "kicker", text: profile.location || "XPERIENZE ORGANIZER" }), h("h2", { text: profile.name }), h("p", { text: profile.bio || "Experiences worth sharing." }), (profile.tags || []).map((tag) => h("span", { class: "profile-tag", text: tag })))),
          h("div", { class: "organizer-feature-grid" }, h("article", { class: "organizer-feature open-events" }, h("span", { class: "kicker", text: "FEATURED" }), h("h3", { text: "Open Events" }), h("p", { text: upcoming[0]?.name || "New experiences coming soon" }), upcoming[0] ? h("a", { class: "primary", href: `?event=${encodeURIComponent(upcoming[0].id || upcoming[0].name)}`, text: "Book Now" }) : ""), h("article", { class: "organizer-feature" }, h("span", { class: "kicker", text: "GET IN TOUCH" }), h("h3", { text: "Contact" }), h("p", { text: profile.location || "Nairobi, Kenya" }))),
          h("div", { class: "organizer-columns" }, h("section", {}, h("h3", { text: "Previous Events" }), previous.length ? previous.map((event) => h("div", { class: "previous-event" }, h("b", { text: event.date }), h("span", { text: event.name }))) : h("p", { class: "empty", text: "No previous events." })), h("section", {}, h("h3", { text: "Upcoming Events" }), upcoming.length ? h("div", { class: "upcoming-grid" }, upcoming.map(card)) : h("p", { class: "empty", text: "No upcoming events yet." }))),
          h("footer", { class: "organizer-footer" }, ["Discover", "Events", "Contact", "XPERIENZE"].map((label) => h("span", { text: label }))))
        : h("p", { class: "empty", style: "font-size:13px;color:var(--faint);" }, "No events yet. Create your first event.")
    );
  }
  const dialog = document.getElementById("profile-view-dialog");
  if (dialog && !dialog.open) dialog.showModal();
}
