import { h, replaceChildren, text } from "../dom.js";
import { dateLabel, money, number } from "../format.js";
import { buildClients, getProfiles, getEventsByOrganizer, eventLinkKey, isProfileOwner } from "../store.js";
import { getOrganizerIdToken, getVerifiedOrganizer, requireOrganizer } from "../auth.js";
import { paymentApiBaseUrl } from "../../firebase-config.js";
import { emptyRow } from "./table.js";
import { toast } from "../ui.js";

const COLUMN_COUNT = 4;
const RELATIONSHIPS_API = `${paymentApiBaseUrl.replace(/\/+$/, "")}/api/profile-relationships`;
const relationshipState = new Map();

function profileType(profile) {
  return ({ person: "Artist", dj: "DJ", mc: "MC", singer: "Singer", venue: "Venue", club: "Club", organization: "Event organiser", tour: "Tour & travel" })[profile.type] || "Artist";
}

function safeSocialUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:" ? url.toString() : ""; } catch { return ""; }
}

function validMediaItem(item) {
  if (!item || !["audio", "video"].includes(item.type)) return false;
  const url = safeSocialUrl(item.url);
  if (!url) return false;
  const path = new URL(url).pathname.toLowerCase();
  return item.type === "video" ? /\.(mp4|webm|ogv)$/.test(path) : /\.(mp3|m4a|aac|wav|ogg|opus)$/.test(path);
}

function profileRow(profile) {
  const events = getEventsByOrganizer(profile.ownerId || profile.uid);
  const avatar = profile.avatarUrl || profile.logoUrl;
  return h("tr", {},
    h("td", {},
      h("button", { class: "profile-table-link", type: "button", dataset: { viewProfile: profile.slug || profile.uid } },
        avatar ? h("img", { class: "cell-avatar-img", src: avatar, alt: "", loading: "lazy" }) : h("i", { text: profile.name.slice(0, 2).toUpperCase() }),
        h("span", {}, h("strong", { class: "cell-main", text: profile.name }), h("span", { class: "cell-meta", text: profileType(profile) }))
      )
    ),
    h("td", { text: profile.location || "—" }),
    h("td", { class: "num", text: String(events.length) }),
    h("td", { class: "num", text: money(profile.lifetimeSpend || 0) })
  );
}

export function renderProfiles() {
  const query = document.getElementById("profile-filter")?.value.trim().toLowerCase() || "";
  const profiles = getProfiles();
  const ownerId = getVerifiedOrganizer()?.uid || "";
  const ownProfile = profiles.find((profile) => isProfileOwner(profile, ownerId));
  const ownProfileButton = document.getElementById("my-profile-button");
  if (ownProfileButton) {
    ownProfileButton.hidden = !ownProfile;
    ownProfileButton.onclick = ownProfile ? () => openProfileView(ownProfile.slug || ownProfile.uid) : null;
  }
  text("profile-total", number(profiles.length));
  const rows = profiles.filter((profile) => `${profile.name} ${profile.location || ""} ${profile.type} ${(profile.tags || []).join(" ")}`.toLowerCase().includes(query)).map(profileRow);
  const wrap = document.getElementById("profiles-table");
  if (wrap) replaceChildren(wrap, rows.length ? rows : emptyRow(COLUMN_COUNT, "No profiles yet. Build a public profile from this page."));
}

async function relationshipRequest(profileId, action = "", notifications) {
  const token = await getOrganizerIdToken();
  const response = await fetch(RELATIONSHIPS_API, {
    method: action ? "POST" : "GET",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(action ? { "Content-Type": "application/json" } : {}), Accept: "application/json" },
    ...(action ? { body: JSON.stringify({ profileId, action, ...(typeof notifications === "boolean" ? { notifications } : {}) }) } : { })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Profile connection could not be updated.");
  return result;
}

function renderMedia(mediaItems) {
  const host = document.getElementById("profile-media-content");
  if (!host || !mediaItems.length) return;
  let index = 0;
  const render = () => {
    const item = mediaItems[index];
    const media = item.type === "video"
      ? h("video", { class: "profile-media-player", src: item.url, controls: true, preload: "metadata", playsInline: true, ...(item.artworkUrl ? { poster: item.artworkUrl } : {}) })
      : h("audio", { class: "profile-media-player", src: item.url, controls: true, preload: "metadata" });
    replaceChildren(host,
      h("div", { class: "profile-media-card" },
        item.artworkUrl ? h("img", { class: "profile-media-art", src: item.artworkUrl, alt: `${item.title} artwork`, loading: "lazy" }) : "",
        h("div", { class: "profile-media-info" }, h("span", { class: "kicker", text: item.type === "video" ? "FEATURED VIDEO" : "FEATURED TRACK" }), h("h3", { text: item.title }), media)
      ),
      mediaItems.length > 1 ? h("div", { class: "profile-media-nav" },
        h("button", { class: "ghost", type: "button", text: "Previous", onclick: () => { index = (index + mediaItems.length - 1) % mediaItems.length; render(); } }),
        h("span", { text: `${index + 1} / ${mediaItems.length}` }),
        h("button", { class: "ghost", type: "button", text: "Next", onclick: () => { index = (index + 1) % mediaItems.length; render(); } })
      ) : ""
    );
  };
  render();
}

function eventLink(event, label, className = "") {
  return h("a", { class: className, href: `?event=${encodeURIComponent(eventLinkKey(event))}`, text: label });
}

function eventCard(event) {
  const image = event.logoUrl ? h("img", { class: "profile-event-image", src: event.logoUrl, alt: `${event.name} event artwork`, loading: "lazy" }) : h("div", { class: "profile-event-image profile-event-placeholder", text: event.icon || "✦" });
  return h("article", { class: "profile-event-card" },
    eventLink(event, image, "profile-event-image-link"),
    h("div", { class: "profile-event-copy" },
      h("span", { class: "profile-event-date", text: dateLabel(event.date, { day: "numeric", month: "short", year: "numeric" }) }),
      h("h4", {}, eventLink(event, event.name)),
      h("p", { text: event.venue || "Venue to be announced" }),
      h("div", { class: "profile-event-buy" }, h("strong", { text: `From ${money(event.price || 0)}` }), eventLink(event, "Book Now", "primary"))
    )
  );
}

function previousEvent(event) {
  return h("article", { class: "profile-previous-event" },
    h("span", { class: "profile-previous-date", text: dateLabel(event.date, { day: "numeric", month: "short" }) }),
    event.logoUrl ? h("img", { src: event.logoUrl, alt: "", loading: "lazy" }) : h("span", { class: "profile-previous-placeholder", text: event.icon || "✦" }),
    h("div", {}, eventLink(event, event.name, "profile-previous-name"), h("span", { class: "cell-meta", text: event.venue || "Venue to be announced" })),
    eventLink(event, "View", "profile-previous-link")
  );
}

async function changeRelationship(profile, action, button, state, followButton, subscribeButton, notificationsWrap, notificationsInput) {
  if (!getVerifiedOrganizer()) {
    requireOrganizer(() => changeRelationship(profile, action, button, state, followButton, subscribeButton, notificationsWrap, notificationsInput));
    toast("Sign in with Google to follow or subscribe.");
    return;
  }
  button.disabled = true;
  const previous = button.textContent;
  button.textContent = "Saving…";
  try {
    const result = await relationshipRequest(profile.uid, action);
    Object.assign(state, result);
    text("profile-followers", number(result.followerCount));
    text("profile-subscribers", number(result.subscriberCount));
    followButton.textContent = result.following ? "Following" : "Follow";
    subscribeButton.textContent = result.subscribed ? "Subscribed" : "Subscribe";
    notificationsWrap.hidden = !result.subscribed;
    notificationsInput.checked = result.notifications !== false;
    relationshipState.set(profile.uid, state);
    toast(action === "follow" ? `Following ${profile.name}.` : action === "unfollow" ? `Unfollowed ${profile.name}.` : action === "subscribe" ? `Subscribed to ${profile.name}.` : `Unsubscribed from ${profile.name}.`);
  } catch (error) {
    button.textContent = previous;
    toast(error.message || "Could not save this profile connection.");
  } finally { button.disabled = false; }
}

function renderProfileHeader(profile) {
  const preview = document.getElementById("profile-preview");
  const avatarUrl = profile.avatarUrl || profile.logoUrl;
  const state = relationshipState.get(profile.uid) || { following: false, subscribed: false };
  const owner = isProfileOwner(profile, getVerifiedOrganizer()?.uid || "");
  const followButton = h("button", { class: "ghost", type: "button", id: "profile-follow-button", text: state.following ? "Following" : "Follow" });
  const subscribeButton = h("button", { class: "primary", type: "button", id: "profile-subscribe-button", text: state.subscribed ? "Subscribed" : "Subscribe" });
  const notificationsInput = h("input", { id: "profile-notifications", type: "checkbox", checked: state.notifications !== false });
  const notificationsWrap = h("label", { class: "profile-notifications", id: "profile-notifications-wrap", hidden: !state.subscribed }, notificationsInput, " Email me about new events and announcements");
  const createEventButton = owner ? h("button", {
    class: "primary",
    type: "button",
    text: "Create event",
    onclick: () => {
      document.getElementById("profile-view-dialog")?.close();
      document.getElementById("create-event-button")?.click();
    }
  }) : null;
  followButton.hidden = owner;
  subscribeButton.hidden = owner;
  if (!owner) {
    followButton.disabled = true;
    subscribeButton.disabled = true;
  }
  followButton.addEventListener("click", () => changeRelationship(profile, state.following ? "unfollow" : "follow", followButton, state, followButton, subscribeButton, notificationsWrap, notificationsInput));
  subscribeButton.addEventListener("click", () => changeRelationship(profile, state.subscribed ? "unsubscribe" : "subscribe", subscribeButton, state, followButton, subscribeButton, notificationsWrap, notificationsInput));
  notificationsInput.addEventListener("change", async () => {
    try { await relationshipRequest(profile.uid, "notification-preference", notificationsInput.checked); toast("Notification preference saved."); }
    catch (error) { notificationsInput.checked = !notificationsInput.checked; toast(error.message); }
  });
  const socials = Object.entries(profile.socials || {}).filter(([, value]) => safeSocialUrl(value));
  replaceChildren(preview,
    h("div", { class: `profile-cover${profile.coverUrl ? " has-cover" : ""}` }, profile.coverUrl ? h("img", { src: profile.coverUrl, alt: `${profile.name} cover`, loading: "lazy" }) : ""),
    h("div", { class: "profile-hero-content" },
      avatarUrl ? h("img", { id: "profile-avatar", class: "profile-avatar", src: avatarUrl, alt: `${profile.name} profile picture` }) : h("div", { id: "profile-avatar", class: "profile-avatar", text: profile.name.slice(0, 2).toUpperCase() }),
      h("div", { class: "profile-heading" },
        h("div", { class: "profile-name-line" }, h("h3", { id: "profile-name", text: profile.name }), profile.verified ? h("span", { class: "profile-verified", text: "✓ Verified" }) : ""),
        h("p", { id: "profile-type", text: `${profileType(profile)}${profile.location ? ` · ${profile.location}` : ""}` }),
        h("p", { id: "profile-bio", text: profile.bio || "Experiences worth sharing." }),
        h("div", { class: "profile-tags", id: "profile-tags" }, (profile.tags || []).map((tag) => h("span", { class: "profile-tag", text: tag })))
      ),
      h("div", { class: "profile-socials", id: "profile-socials" }, socials.map(([key, value]) => h("a", { href: safeSocialUrl(value), target: "_blank", rel: "noopener noreferrer", text: key[0].toUpperCase() + key.slice(1) })))
    ),
    h("div", { class: "profile-stats-row" },
      h("div", { class: "profile-stat" }, h("strong", { id: "profile-followers", text: number(state.followerCount || 0) }), h("span", { text: "followers" })),
      h("div", { class: "profile-stat" }, h("strong", { id: "profile-subscribers", text: number(state.subscriberCount || 0) }), h("span", { text: "subscribers" })),
      h("div", { class: "profile-stat" }, h("strong", { id: "profile-events-count", text: "0" }), h("span", { text: "events" }))
    ),
    h("div", { class: "profile-actions" }, followButton, subscribeButton, createEventButton), notificationsWrap
  );
  return { followButton, subscribeButton, notificationsWrap, notificationsInput, state };
}

function renderProfileEvents(profile) {
  const container = document.getElementById("profile-events-list");
  if (!container) return;
  const events = getEventsByOrganizer(profile.ownerId || profile.uid).slice().sort((a, b) => a.date.localeCompare(b.date));
  const mediaItems = (Array.isArray(profile.mediaItems) ? profile.mediaItems : []).filter(validMediaItem);
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = events.filter((event) => event.date >= today);
  const previous = events.filter((event) => event.date < today).reverse();
  text("profile-events-count", number(events.length));
  const featured = upcoming[0];
  const contactLinks = [];
  if (profile.email) contactLinks.push(h("a", { href: `mailto:${profile.email}`, text: profile.email }));
  if (profile.phone) contactLinks.push(h("a", { href: `tel:${profile.phone.replace(/[^+\d]/g, "")}`, text: profile.phone }));
  replaceChildren(container,
    h("div", { class: "profile-quick-cards" },
      h("article", { class: "profile-quick-card profile-open-event" },
        h("div", { class: "profile-quick-copy" }, h("span", { class: "kicker", text: "OPEN EVENTS" }),
          featured ? eventLink(featured, featured.name, "profile-feature-title") : h("h3", { class: "profile-feature-title", text: "New experiences coming soon" }),
          h("p", { text: featured ? `${featured.venue} · ${dateLabel(featured.date, { day: "numeric", month: "short" })}` : "Check back for upcoming events." }),
          featured ? eventLink(featured, "Book Now", "primary") : ""),
        featured?.logoUrl ? h("img", { class: "profile-feature-art", src: featured.logoUrl, alt: `${featured.name} poster`, loading: "lazy" }) : ""
      ),
      h("article", { class: "profile-quick-card profile-contact-card" },
        h("span", { class: "kicker", text: "CONTACT" }), h("h3", { text: profile.name }),
        profile.location ? h("p", { text: profile.location }) : "",
        contactLinks.length ? contactLinks : h("p", { class: "empty", text: "Contact details not provided." }),
        profile.email ? h("a", { class: "ghost", href: `mailto:${profile.email}`, text: "Contact" }) : ""
      )
    ),
    h("div", { class: "profile-event-columns" },
      h("section", { class: "profile-previous-section" },
        h("header", { class: "profile-section-head" }, h("h3", { text: "Previous Events" }), h("span", { text: String(previous.length) })),
        previous.length ? h("div", { class: "profile-previous-list" }, previous.slice(0, 8).map(previousEvent)) : h("p", { class: "empty", text: "No previous events yet." }),
        previous.length > 8 ? h("button", { class: "link", type: "button", text: `View all ${previous.length} previous events`, onclick: () => { document.getElementById("profile-all-previous")?.hidden && (document.getElementById("profile-all-previous").hidden = false); } }) : "",
        previous.length > 8 ? h("div", { id: "profile-all-previous", hidden: true }, previous.slice(8).map(previousEvent)) : ""
      ),
      h("section", { class: "profile-upcoming-section" },
        h("header", { class: "profile-section-head" }, h("h3", { text: "Upcoming Events" }), h("span", { text: String(upcoming.length) })),
        upcoming.length ? h("div", { class: "profile-upcoming-grid" }, upcoming.map(eventCard)) : h("p", { class: "empty", text: "No upcoming events yet." })
      )
    ),
    mediaItems.length
      ? h("section", { class: "profile-media-section" }, h("header", { class: "profile-section-head" }, h("h3", { text: "Featured Media" }), h("span", { text: String(mediaItems.length) })), h("div", { id: "profile-media-content" }))
      : ""
  );
  if (mediaItems.length) renderMedia(mediaItems);
}

export async function openProfileView(slug, options = {}) {
  const profile = getProfiles().find((item) => item.slug === slug) || getProfiles().find((item) => item.uid === slug);
  if (!profile) { toast("Profile not found. Try again after profiles finish loading."); return; }
  const key = profile.slug || profile.uid;
  if (options.updateUrl !== false) {
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("profile", key);
    window.history.pushState(null, "", url);
  }
  document.getElementById("profile-slug").value = key;
  document.getElementById("profile-view-title").textContent = profile.name;
  const controls = renderProfileHeader(profile);
  renderProfileEvents(profile);
  if (!isProfileOwner(profile, getVerifiedOrganizer()?.uid || "")) {
    relationshipRequest(profile.uid).then((result) => {
      Object.assign(controls.state, result);
      text("profile-followers", number(result.followerCount));
      text("profile-subscribers", number(result.subscriberCount));
      controls.followButton.textContent = result.following ? "Following" : "Follow";
      controls.subscribeButton.textContent = result.subscribed ? "Subscribed" : "Subscribe";
      controls.followButton.disabled = false;
      controls.subscribeButton.disabled = false;
      controls.notificationsWrap.hidden = !result.subscribed;
      controls.notificationsInput.checked = result.notifications !== false;
      relationshipState.set(profile.uid, controls.state);
    }).catch((error) => {
      controls.followButton.disabled = false;
      controls.subscribeButton.disabled = false;
      toast(error.message || "Profile counts could not be loaded.");
    });
  }
  const dialog = document.getElementById("profile-view-dialog");
  const canEdit = isProfileOwner(profile, getVerifiedOrganizer()?.uid || "");
  document.getElementById("edit-profile-button").hidden = !canEdit;
  document.getElementById("delete-profile-button").hidden = !canEdit;
  if (dialog && !dialog.open) dialog.showModal();
}

export async function openMyConnections() {
  const user = getVerifiedOrganizer();
  if (!user) {
    requireOrganizer(() => openMyConnections());
    toast("Sign in with Google to view your follows and subscriptions.");
    return;
  }
  const dialog = document.getElementById("my-connections-dialog");
  if (!dialog.open) dialog.showModal();
  const token = await getOrganizerIdToken();
  const load = async (listName, targetId, emptyText) => {
    const target = document.getElementById(targetId);
    target.textContent = "Loading…";
    try {
      const response = await fetch(`${RELATIONSHIPS_API}?list=${listName}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load this list.");
      const profiles = result.profileIds.map((id) => getProfiles().find((item) => item.uid === id)).filter(Boolean);
      replaceChildren(target, profiles.length ? profiles.map((profile) => h("button", { class: "connection-profile", type: "button", dataset: { connectionProfile: profile.slug || profile.uid } },
        profile.avatarUrl || profile.logoUrl ? h("img", { src: profile.avatarUrl || profile.logoUrl, alt: "", loading: "lazy" }) : h("span", { text: profile.name.slice(0, 2).toUpperCase() }),
        h("strong", { text: profile.name }), h("small", { text: profile.location || profileType(profile) })
      )) : h("p", { class: "empty", text: emptyText }));
    } catch (error) { replaceChildren(target, h("p", { class: "empty", text: error.message })); }
  };
  await Promise.all([load("following", "my-following-list", "You are not following profiles yet."), load("subscriptions", "my-subscriptions-list", "You have no subscriptions yet.")]);
  dialog.querySelectorAll("[data-connection-profile]").forEach((button) => button.addEventListener("click", () => {
    dialog.close();
    openProfileView(button.dataset.connectionProfile);
  }));
}
