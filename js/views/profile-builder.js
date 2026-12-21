import { h, replaceChildren, text } from "../dom.js";
import { initials } from "../format.js";
import { addProfile, getProfiles, replaceProfile, removeProfile, isProfileOwner } from "../store.js";
import { getVerifiedOrganizer } from "../auth.js";
import { toast } from "../ui.js";

const TYPES = [{ value: "person", label: "Person" }, { value: "dj", label: "DJ" }, { value: "mc", label: "MC" }, { value: "singer", label: "Singer" }, { value: "venue", label: "Venue" }, { value: "club", label: "Club" }, { value: "organization", label: "Organization" }];
const LAYOUTS = [{ value: "modern", label: "Modern" }, { value: "classic", label: "Classic" }, { value: "bold", label: "Bold" }];
const ACCENTS = ["#c650f2", "#1f9d6b", "#d92d5c", "#e6a8ff", "#7c3aed", "#0ea5e9", "#10b981"];

function dialog(id) {
  return document.getElementById(id);
}

function openDialog(id) {
  const node = dialog(id);
  if (node && !node.open) node.showModal();
}

function closeDialog(id) {
  const node = dialog(id);
  if (node?.open) node.close();
}

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(file);
  });
}

function buildProfileForm(editing) {
  const fields = [
    h("label", { class: "field" },
      h("span", {}, "Name"),
      h("input", { class: "input", name: "name", required: true, placeholder: "e.g. The Junction Club", value: editing ? editing.name : "" })
    ),
    h("label", { class: "field" },
      h("span", {}, "Type"),
      h("select", { class: "input", name: "type" },
        ...TYPES.map((t) => h("option", { value: t.value, selected: (editing && editing.type === t.value) || (!editing && t.value === "person"), text: t.label }))
      )
    ),
    h("label", { class: "field" },
      h("span", {}, "Location"),
      h("input", { class: "input", name: "location", placeholder: "Nairobi, Kenya", value: editing ? editing.location : "" })
    ),
    h("label", { class: "field" },
      h("span", {}, "Bio / tagline"),
      h("textarea", { class: "input", name: "bio", rows: 3, placeholder: "What this club or person is about…" }, editing ? editing.bio : "")
    ),
    h("label", { class: "field" },
      h("span", {}, "Tags (comma separated)"),
      h("input", { class: "input", name: "tags", placeholder: "live music, jazz, rooftop", value: editing ? (editing.tags || []).join(", ") : "" })
    ),
    h("label", { class: "field" },
      h("span", {}, "Accent color"),
      h("div", { class: "accent-picker" },
        ...ACCENTS.map((color) =>
          h("button", {
            type: "button",
            class: "accent-swatch" + ((editing && editing.accentColor === color) || (!editing && color === "#c650f2") ? " active" : ""),
            style: `background:${color}`,
            "data-accent": color
          })
        ),
        h("input", { class: "input", name: "accentColor", type: "color", value: (editing && editing.accentColor) || "#c650f2", style: "margin-top:8px" })
      )
    ),
    h("label", { class: "field" },
      h("span", {}, "Layout"),
      h("select", { class: "input", name: "layout" },
        ...LAYOUTS.map((l) => h("option", { value: l.value, selected: (editing && editing.layout === l.value) || (!editing && l.value === "modern"), text: l.label }))
      )
    ),
    h("label", { class: "field" },
      h("span", {}, "Logo / brand mark (optional)"),
      h("input", { class: "input", name: "logoFile", type: "file", accept: "image/*" }),
      editing && editing.logoUrl ? h("p", { class: "note" }, "Current logo set. Upload a new image to replace it.") : null
    )
  ];
  return h("form", { class: "profile-form", id: "profile-builder-form" },
    h("div", { class: "form-pair" }, fields.slice(0, 4)),
    h("div", { class: "form-pair" }, fields.slice(4, 7)),
    h("div", {}, fields[7]),
    h("div", {}, fields[8]),
    h("div", { class: "modal-actions", style: "margin-top:14px" },
      h("button", { class: "ghost", type: "button", "data-close-dialog": "" }, "Cancel"),
      h("button", { class: "primary", type: "submit" }, editing ? "Save profile" : "Create profile")
    )
  );
}

let editingProfile = null;
let selectedAccent = null;
let pendingLogo = null;

function wireAccentPicker(form) {
  const swatches = form.querySelectorAll(".accent-swatch");
  const colorInput = form.elements.namedItem("accentColor");
  swatches.forEach((swatch) => {
    swatch.addEventListener("click", () => {
      swatches.forEach((s) => s.classList.remove("active"));
      swatch.classList.add("active");
      selectedAccent = swatch.dataset.accent;
      colorInput.value = selectedAccent;
    });
  });
  colorInput.addEventListener("input", () => {
    swatches.forEach((s) => s.classList.remove("active"));
    selectedAccent = colorInput.value;
  });
}

async function handleProfileSubmit(event, onSaved) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const file = values.get("logoFile");
  let logoUrl = editingProfile ? editingProfile.logoUrl : "";
  if (file && file.size) {
    try { logoUrl = await readImageAsDataUrl(file); } catch (error) { toast(error.message); return; }
  }
  const tags = String(values.get("tags") || "")
    .split(",").map((t) => t.trim()).filter(Boolean);
  const profile = {
    ...(editingProfile ? { uid: editingProfile.uid, createdAt: editingProfile.createdAt, followers: editingProfile.followers, likers: editingProfile.likers, likes: editingProfile.likes } : {}),
    name: String(values.get("name") || "").trim(),
    type: String(values.get("type") || "person"),
    location: String(values.get("location") || "").trim(),
    bio: String(values.get("bio") || "").trim(),
    tags,
    accentColor: selectedAccent || (editingProfile ? editingProfile.accentColor : "#c650f2"),
    layout: String(values.get("layout") || "modern"),
    logoUrl,
    ownerId: editingProfile ? editingProfile.ownerId : (getVerifiedOrganizer() ? getVerifiedOrganizer().uid : ""),
  };
  try {
    if (editingProfile) replaceProfile(profile);
    else addProfile(profile);
    toast(editingProfile ? "Profile updated." : "Profile created.");
    closeDialog("profile-builder-dialog");
    if (onSaved) onSaved(profile);
  } catch (error) {
    console.warn("Profile save failed", error);
    toast(error?.message || "Could not save the profile.");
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
    return next;
  }

  button.addEventListener("click", () => {
    editingProfile = null;
    selectedAccent = null;
    pendingLogo = null;
    buildAndReplace(null);
    openDialog("profile-builder-dialog");
  });

  document.getElementById("edit-profile-button")?.addEventListener("click", () => {
    const slug = document.getElementById("profile-slug").value;
    const profile = getProfiles().find((p) => p.slug === slug) || getProfiles().find((p) => p.uid === slug);
    if (!profile) { toast("Profile not found."); return; }
    const viewer = getVerifiedOrganizer();
    if (!isProfileOwner(profile, viewer ? viewer.uid : "")) {
      toast("Only the profile creator can edit this profile.");
      return;
    }
    editingProfile = profile;
    selectedAccent = profile.accentColor;
    buildAndReplace(profile);
    openDialog("profile-builder-dialog");
  });

  document.getElementById("delete-profile-button")?.addEventListener("click", () => {
    const slug = document.getElementById("profile-slug").value;
    const profile = getProfiles().find((p) => p.slug === slug) || getProfiles().find((p) => p.uid === slug);
    if (!profile) return;
    const viewer = getVerifiedOrganizer();
    if (!isProfileOwner(profile, viewer ? viewer.uid : "")) {
      toast("Only the profile creator can delete this profile.");
      return;
    }
    if (!confirm(`Delete profile "${profile.name}"?`)) return;
    removeProfile(profile.uid);
    toast("Profile deleted.");
    closeDialog("profile-view-dialog");
    renderProfiles();
  });

  buildAndReplace(null);

  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => {
      button.closest("dialog")?.close();
    });
  });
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
