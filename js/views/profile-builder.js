import { h } from "../dom.js";
import { addProfile, getProfiles, replaceProfile, removeProfile, isProfileOwner, uniqueProfileSlug } from "../store.js";
import { deleteCloudOrganizerProfile, getVerifiedOrganizer, isCloudReady, requireOrganizer, saveCloudOrganizerProfile } from "../auth.js";
import { toast } from "../ui.js";
import { openProfileView, renderProfiles } from "./profiles.js";

const TYPES = [
  ["person", "Artist"], ["dj", "DJ"], ["mc", "MC"], ["singer", "Singer"],
  ["venue", "Venue"], ["club", "Club"], ["organization", "Event organiser"], ["tour", "Tour & travel"]
];
const LAYOUTS = [["modern", "Modern"], ["classic", "Classic"], ["bold", "Bold"]];
const ACCENTS = ["#c650f2", "#1f9d6b", "#d92d5c", "#e6a8ff", "#7c3aed", "#0ea5e9", "#10b981"];
let editingProfile = null;
let selectedAccent = null;

function dialog(id) { return document.getElementById(id); }
function openDialog(id) { const node = dialog(id); if (node && !node.open) node.showModal(); }
function closeDialog(id) { const node = dialog(id); if (node?.open) node.close(); }

function readImage(file) {
  if (!file) return Promise.resolve("");
  if (!["image/jpeg", "image/png"].includes(file.type)) return Promise.reject(new Error("Choose a JPEG or PNG image."));
  if (file.size > 250 * 1024) return Promise.reject(new Error("Profile and cover images must be 250 KB or smaller."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

function normalizeHttps(value, label) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  let url;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); }
  catch { throw new Error(`${label} must be a valid HTTPS link.`); }
  if (url.protocol !== "https:") throw new Error(`${label} must use HTTPS.`);
  return url.toString();
}

function validMediaSource(type, value) {
  const url = normalizeHttps(value, "Media URL");
  if (!url) return "";
  const pathname = new URL(url).pathname.toLowerCase();
  const supported = type === "video" ? /\.(mp4|webm|ogv)$/.test(pathname) : /\.(mp3|m4a|aac|wav|ogg|opus)$/.test(pathname);
  if (!supported) throw new Error(type === "video" ? "Video links must point directly to an MP4, WebM or OGV file." : "Audio links must point directly to an MP3, M4A, AAC, WAV, OGG or OPUS file.");
  return url;
}

function mediaFields(editing) {
  const media = Array.isArray(editing?.mediaItems) ? editing.mediaItems : [];
  return h("section", { class: "profile-media-editor" },
    h("h3", { text: "Featured media (optional)" }),
    h("p", { class: "note", text: "Add up to three HTTPS audio tracks or promotional videos. Native playback controls only appear for saved media." }),
    ...[0, 1, 2].map((index) => {
      const item = media[index] || {};
      const n = index + 1;
      return h("div", { class: "profile-media-fields" },
        h("label", { class: "field" }, "Type", h("select", { class: "input", name: `media${n}Type` },
          h("option", { value: "audio", selected: item.type !== "video", text: "Music track" }),
          h("option", { value: "video", selected: item.type === "video", text: "Promotional video" })
        )),
        h("label", { class: "field" }, "Title", h("input", { class: "input", name: `media${n}Title`, maxlength: "80", value: item.title || "", placeholder: "Track or video title" })),
        h("label", { class: "field" }, "Media URL", h("input", { class: "input", name: `media${n}Url`, type: "url", value: item.url || "", placeholder: "https://…" })),
        h("label", { class: "field" }, "Artwork URL", h("input", { class: "input", name: `media${n}Artwork`, type: "url", value: item.artworkUrl || "", placeholder: "Optional HTTPS image" }))
      );
    })
  );
}

function buildProfileForm(editing) {
  const owner = getVerifiedOrganizer();
  const socials = editing?.socials || {};
  return h("form", { class: "profile-form", id: "profile-builder-form" },
    h("div", { class: "form-pair" },
      h("label", { class: "field" }, "Profile name", h("input", { class: "input", name: "name", required: true, maxlength: "80", value: editing?.name || "", placeholder: "Artist, venue or organiser" })),
      h("label", { class: "field" }, "Category", h("select", { class: "input", name: "type" }, ...TYPES.map(([value, label]) => h("option", { value, selected: (editing?.type || "person") === value, text: label })))),
      h("label", { class: "field" }, "Location", h("input", { class: "input", name: "location", maxlength: "120", value: editing?.location || "", placeholder: "Nairobi, Kenya" }))
    ),
    h("label", { class: "field" }, "Biography", h("textarea", { class: "input", name: "bio", rows: 3, maxlength: "500", placeholder: "Tell people about this artist, venue or organiser" }, editing?.bio || "")),
    h("label", { class: "field" }, "Genres and tags (comma separated)", h("input", { class: "input", name: "tags", maxlength: "300", value: (editing?.tags || []).join(", "), placeholder: "Afrobeats, live music, rooftop" })),
    h("div", { class: "profile-image-fields" },
      h("label", { class: "field" }, "Profile picture or logo (JPEG/PNG, 250 KB max)", h("input", { class: "input", name: "logoFile", type: "file", accept: "image/jpeg,image/png" }), editing?.logoUrl ? h("span", { class: "note", text: "Current image stays unless replaced." }) : ""),
      h("label", { class: "field" }, "Cover image (JPEG/PNG, 250 KB max)", h("input", { class: "input", name: "coverFile", type: "file", accept: "image/jpeg,image/png" }), editing?.coverUrl ? h("span", { class: "note", text: "Current cover stays unless replaced." }) : "")
    ),
    h("div", { class: "form-pair" },
      h("label", { class: "field" }, "Public contact email", h("input", { class: "input", name: "email", type: "email", maxlength: "254", value: editing?.email || owner?.email || "" })),
      h("label", { class: "field" }, "Contact phone", h("input", { class: "input", name: "phone", type: "tel", maxlength: "30", value: editing?.phone || "", placeholder: "+254…" }))
    ),
    h("h3", { class: "form-section-title", text: "Social links" }),
    h("div", { class: "profile-social-fields" },
      ...[["instagram", "Instagram"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["website", "Website"]].map(([key, label]) => h("label", { class: "field" }, label, h("input", { class: "input", name: `social-${key}`, type: "url", value: socials[key] || "", placeholder: "https://…" })))
    ),
    h("label", { class: "field" }, "Accent color", h("div", { class: "accent-picker" },
      ...ACCENTS.map((color) => h("button", { type: "button", class: "accent-swatch" + (editing?.accentColor === color || (!editing && color === "#c650f2") ? " active" : ""), style: `background:${color}`, dataset: { accent: color } })),
      h("input", { class: "input", name: "accentColor", type: "color", value: editing?.accentColor || "#c650f2", style: "margin-top:8px" })
    )),
    h("label", { class: "field" }, "Page layout", h("select", { class: "input", name: "layout" }, ...LAYOUTS.map(([value, label]) => h("option", { value, selected: (editing?.layout || "modern") === value, text: label })))),
    mediaFields(editing),
    h("p", { class: "note", text: "Verified badges are managed by XPERIENZE." }),
    h("div", { class: "modal-actions", style: "margin-top:14px" },
      h("button", { class: "ghost", type: "button", dataset: { closeDialog: "" }, onclick: () => closeDialog("profile-builder-dialog"), text: "Cancel" }),
      h("button", { class: "primary", type: "submit", text: editing ? "Save profile" : "Create profile" })
    )
  );
}

function wireAccentPicker(form) {
  const colorInput = form.elements.namedItem("accentColor");
  form.querySelectorAll(".accent-swatch").forEach((swatch) => swatch.addEventListener("click", () => {
    form.querySelectorAll(".accent-swatch").forEach((item) => item.classList.remove("active"));
    swatch.classList.add("active");
    selectedAccent = swatch.dataset.accent;
    colorInput.value = selectedAccent;
  }));
  colorInput?.addEventListener("input", () => { selectedAccent = colorInput.value; });
}

async function handleProfileSubmit(event, onSaved) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector("button[type=submit]");
  const user = getVerifiedOrganizer();
  if (!user) { toast("Sign in with Google to manage your profile."); return; }
  if (!isCloudReady()) { toast("Profile database is still connecting. Try again shortly."); return; }
  submit.disabled = true;
  submit.textContent = "Saving profile…";
  const values = new FormData(form);
  const wasEditing = Boolean(editingProfile);
  try {
    const logoFile = values.get("logoFile");
    const coverFile = values.get("coverFile");
    const logoUrl = logoFile?.size ? await readImage(logoFile) : editingProfile?.logoUrl || "";
    const coverUrl = coverFile?.size ? await readImage(coverFile) : editingProfile?.coverUrl || "";
    const socials = {};
    for (const key of ["instagram", "tiktok", "youtube", "website"]) {
      socials[key] = normalizeHttps(values.get(`social-${key}`), `${key} link`);
    }
    const mediaItems = [];
    for (let index = 1; index <= 3; index += 1) {
      const rawUrl = String(values.get(`media${index}Url`) || "").trim();
      const title = String(values.get(`media${index}Title`) || "").trim();
      const artworkUrl = normalizeHttps(values.get(`media${index}Artwork`), "Media artwork link");
      if (!rawUrl) {
        if (title || artworkUrl) throw new Error(`Add a media URL or clear the title and artwork for media item ${index}.`);
        continue;
      }
      const type = values.get(`media${index}Type`) === "video" ? "video" : "audio";
      mediaItems.push({ type, title: title || `Featured ${type}`, url: validMediaSource(type, rawUrl), ...(artworkUrl ? { artworkUrl } : {}) });
    }
    const name = String(values.get("name") || "").trim();
    const profile = {
      uid: user.uid,
      slug: editingProfile?.slug || uniqueProfileSlug(name),
      name,
      type: String(values.get("type") || "person"),
      location: String(values.get("location") || "").trim(),
      bio: String(values.get("bio") || "").trim(),
      tags: String(values.get("tags") || "").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20),
      email: String(values.get("email") || "").trim(),
      phone: String(values.get("phone") || "").trim(),
      socials,
      mediaItems,
      logoUrl,
      avatarUrl: logoUrl,
      coverUrl,
      accentColor: selectedAccent || editingProfile?.accentColor || "#c650f2",
      layout: String(values.get("layout") || "modern"),
      ownerId: user.uid,
      ...(editingProfile?.verified === true ? { verified: true } : {})
    };
    const saved = await saveCloudOrganizerProfile(profile);
    if (editingProfile) replaceProfile({ ...editingProfile, ...saved });
    else addProfile(saved);
    toast(editingProfile ? "Profile updated." : "Profile created and published.");
    closeDialog("profile-builder-dialog");
    renderProfiles();
    if (wasEditing && document.getElementById("profile-view-dialog")?.open) void openProfileView(saved.slug, { updateUrl: false });
    else if (!wasEditing) void openProfileView(saved.slug);
    editingProfile = null;
    if (onSaved) onSaved(saved);
  } catch (error) {
    console.warn("Profile save failed", error);
    toast(error?.message || "Could not save the profile.");
  } finally {
    submit.disabled = false;
    submit.textContent = wasEditing ? "Save profile" : "Create profile";
  }
}

export function initProfileBuilder(onSaved) {
  const button = document.getElementById("build-profile-button");
  const holder = document.getElementById("profile-builder-holder");
  if (!button || !holder) return;

  function buildAndReplace(editing) {
    const old = holder.querySelector("form");
    const next = buildProfileForm(editing);
    next.addEventListener("submit", (event) => handleProfileSubmit(event, onSaved));
    wireAccentPicker(next);
    if (old) holder.replaceChild(next, old);
    else holder.appendChild(next);
  }

  button.addEventListener("click", () => requireOrganizer(() => {
    editingProfile = null;
    selectedAccent = null;
    buildAndReplace(null);
    openDialog("profile-builder-dialog");
  }));

  document.getElementById("edit-profile-button")?.addEventListener("click", () => {
    const slug = document.getElementById("profile-slug").value;
    const profile = getProfiles().find((item) => item.slug === slug) || getProfiles().find((item) => item.uid === slug);
    if (!profile) { toast("Profile not found."); return; }
    const user = getVerifiedOrganizer();
    if (!isProfileOwner(profile, user?.uid || "")) { toast("Only the profile creator can edit this profile."); return; }
    editingProfile = profile;
    selectedAccent = profile.accentColor;
    buildAndReplace(profile);
    openDialog("profile-builder-dialog");
  });

  document.getElementById("delete-profile-button")?.addEventListener("click", async () => {
    const slug = document.getElementById("profile-slug").value;
    const profile = getProfiles().find((item) => item.slug === slug) || getProfiles().find((item) => item.uid === slug);
    if (!profile || !confirm(`Delete profile "${profile.name}"?`)) return;
    try {
      await deleteCloudOrganizerProfile(profile.uid);
      removeProfile(profile.uid);
      toast("Profile deleted.");
      closeDialog("profile-view-dialog");
      renderProfiles();
    } catch (error) { toast(error?.message || "Could not delete the profile."); }
  });

  const holderForm = buildProfileForm(null);
  holderForm.addEventListener("submit", (event) => handleProfileSubmit(event, onSaved));
  wireAccentPicker(holderForm);
  holder.appendChild(holderForm);
}

export function openProfileBuilderForEdit(profile) {
  const holder = document.getElementById("profile-builder-holder");
  if (!holder) return;
  editingProfile = profile;
  selectedAccent = profile.accentColor;
  const next = buildProfileForm(profile);
  next.addEventListener("submit", (event) => handleProfileSubmit(event));
  wireAccentPicker(next);
  const old = holder.querySelector("form");
  if (old) holder.replaceChild(next, old);
  else holder.appendChild(next);
  openDialog("profile-builder-dialog");
}
