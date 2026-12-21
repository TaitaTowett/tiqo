import { firebaseConfig, firestoreDatabaseId } from "../firebase-config.js";
import { toast } from "./ui.js";

const FIREBASE_VERSION = "13.5.1";
const REQUIRED_CONFIG_KEYS = ["apiKey", "authDomain", "projectId", "appId"];

let firebaseAuth = null;
let firestore = null;
let authApi = null;
let dbApi = null;
let verifiedOrganizer = null;
let emailVerifiedUid = null;
let pendingAction = null;
let onCloudEvents = () => {};
let onCloudProfiles = () => {};
let firebaseReady = null;
let firebaseReadyResolve = () => {};

export function isVerifiedOrganizer(user) {
  if (!user) return false;
  const providers = new Set((user.providerData || []).map(({ providerId }) => providerId));
  return providers.has("google.com") && user.emailVerified === true && emailVerifiedUid === user.uid;
}

export function getVerifiedOrganizer() {
  return verifiedOrganizer;
}

export function isCloudReady() {
  return Boolean(firebaseAuth && firestore && dbApi);
}

function setAuthStatus(message) {
  const node = document.getElementById("auth-status");
  if (node) node.textContent = message;
}

function signInFailureMessage() {
  return "We couldn't complete sign-in. Please try again or use another sign-in option.";
}

function updateOrganizerButton(user) {
  const button = document.getElementById("organizer-auth-button");
  if (!button) return;
  button.textContent = user ? "Sign out" : "Organizer sign in";
  button.setAttribute("aria-label", user ? `Sign out ${user.displayName || user.phoneNumber || "organizer"}` : "Organizer sign in");
}

function openOrganizerDialog(message) {
  const dialog = document.getElementById("organizer-auth-dialog");
  if (message) setAuthStatus(message);
  if (!dialog.open) dialog.showModal();
  if (!firebaseAuth) {
    setAuthStatus("Sign-in is temporarily unavailable. Please try again later.");
  }
}

function closeOrganizerDialog() {
  const dialog = document.getElementById("organizer-auth-dialog");
  if (dialog.open) dialog.close();
}

export function requireOrganizer(action) {
  if (verifiedOrganizer) {
    action();
    return;
  }
  if (!firebaseReady) {
    firebaseReady = new Promise((resolve) => { firebaseReadyResolve = resolve; });
  }
  firebaseReady.then(() => {
    if (verifiedOrganizer) {
      action();
      return;
    }
    pendingAction = action;
    openOrganizerDialog("Sign in to continue.");
  }).catch(() => {
    pendingAction = action;
    openOrganizerDialog("Sign in to continue.");
  });
}

async function loadCloudEvents() {
  if (!firestore || !dbApi) return;
  try {
    const snapshot = await dbApi.getDocs(dbApi.collection(firestore, "events"));
    const events = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
    onCloudEvents(events);
  } catch (error) {
    console.warn("Public events could not be loaded", error);
    toast("Events could not be loaded. Check the Firestore rules.");
  }
}

async function loadCloudProfiles() {
  if (!firestore || !dbApi) return;
  try {
    const snapshot = await dbApi.getDocs(dbApi.collection(firestore, "organizers"));
    onCloudProfiles(snapshot.docs.map((entry) => ({ uid: entry.id, ...entry.data() })));
  } catch (error) {
    console.warn("Organizer profiles could not be loaded", error);
  }
}

export async function createCloudEvent(entry) {
  if (!firestore || !dbApi || !verifiedOrganizer) {
    throw new Error("Organizer sign-in is required.");
  }
  const record = {
    name: entry.name,
    category: entry.category,
    venue: entry.venue,
    date: entry.date,
    time: entry.time,
    price: entry.price,
    capacity: entry.capacity,
    ticketTiers: entry.ticketTiers,
    icon: entry.icon,
    organizerId: verifiedOrganizer.uid,
    createdAt: dbApi.serverTimestamp()
  };
  const baseSlug = entry.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "event";
  for (let suffix = 1; suffix < 100; suffix += 1) {
    const slug = suffix === 1 ? baseSlug : `${baseSlug}-${suffix}`;
    const eventRef = dbApi.doc(firestore, "events", slug);
    try {
      await dbApi.runTransaction(firestore, async (transaction) => {
        const existing = await transaction.get(eventRef);
        if (existing.exists()) throw new Error("An event with this name already exists. Choose a distinct event name.");
        transaction.set(eventRef, record);
      });
      return slug;
    } catch (error) {
      if (error?.message?.includes("An event with this name already exists")) continue;
      const existing = await dbApi.getDoc(eventRef);
      if (existing.exists()) continue;
      throw error;
    }
  }
  throw new Error("Could not create a unique event link. Add a distinctive word to the event name.");
}

export async function saveCloudOrganizerProfile(profile) {
  if (!firestore || !dbApi || !verifiedOrganizer) {
    throw new Error("Verified organizer sign-in is required.");
  }
  const profileRef = dbApi.doc(firestore, "organizers", verifiedOrganizer.uid);
  const current = await dbApi.getDoc(profileRef);
  const record = {
    name: profile.name,
    slug: profile.slug,
    type: profile.type,
    bio: profile.bio,
    location: profile.location,
    tags: profile.tags,
    avatarUrl: profile.avatarUrl,
    coverUrl: profile.coverUrl,
    logoUrl: profile.logoUrl,
    accentColor: profile.accentColor,
    layout: profile.layout,
    ownerId: verifiedOrganizer.uid,
    createdAt: current.exists() ? current.data().createdAt : dbApi.serverTimestamp(),
    updatedAt: dbApi.serverTimestamp()
  };
  await dbApi.setDoc(profileRef, record);
  return { uid: verifiedOrganizer.uid, ...profile, ownerId: verifiedOrganizer.uid };
}

async function signInWithGoogle() {
  if (!firebaseAuth || !authApi) {
    setAuthStatus(signInFailureMessage());
    return;
  }
  try {
    const provider = new authApi.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await authApi.signInWithPopup(firebaseAuth, provider);
  } catch (error) {
    console.warn("Google sign-in did not complete", error);
    setAuthStatus(signInFailureMessage());
  }
}

async function confirmEmailCode() {
  const code = document.getElementById("organizer-code").value.trim();
  const user = firebaseAuth?.currentUser;
  if (!user?.email || !/^\d{6}$/.test(code)) { setAuthStatus("Enter the 6-digit code sent to your email."); return; }
  try {
    const response = await fetch("/api/otp-verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: user.email, code }) });
    const result = await response.json();
    if (!response.ok || !result.verified) throw new Error(result.error || "Code verification failed.");
    emailVerifiedUid = user.uid; verifiedOrganizer = user; updateOrganizerButton(user); closeOrganizerDialog();
    const action = pendingAction; pendingAction = null; if (action) action();
  } catch (error) { setAuthStatus(error.message || "That code could not be verified."); }
}
async function signOutOrganizer() {
  if (!firebaseAuth || !authApi) {
    openOrganizerDialog("Sign-in is not configured for this build yet.");
    return;
  }
  try {
    await authApi.signOut(firebaseAuth);
    toast("Signed out.");
  } catch {
    toast("Could not sign out. Try again.");
  }
}

function wireAuthDialog() {
  document.getElementById("close-auth-dialog").addEventListener("click", () => {
    pendingAction = null;
    closeOrganizerDialog();
  });
  document.getElementById("organizer-auth-dialog").addEventListener("cancel", () => {
    pendingAction = null;
  });
document.getElementById("google-sign-in").addEventListener("click", signInWithGoogle);

  document.getElementById("confirm-email-code").addEventListener("click", confirmEmailCode);
  document.getElementById("organizer-auth-button").addEventListener("click", () => {
    if (verifiedOrganizer) signOutOrganizer();
    else openOrganizerDialog();
  });
}

async function startFirebase() {
  const ready = REQUIRED_CONFIG_KEYS.every((key) => typeof firebaseConfig[key] === "string" && firebaseConfig[key].trim());
  if (!ready) return;
  try {
    const [appApi, authLibrary, dbLibrary] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
    ]);
    const app = appApi.initializeApp(firebaseConfig);
    authApi = authLibrary;
    dbApi = dbLibrary;
    firebaseAuth = authLibrary.getAuth(app);
    firestore = dbLibrary.getFirestore(app, firestoreDatabaseId);

    authLibrary.onAuthStateChanged(firebaseAuth, async (user) => {
      verifiedOrganizer = isVerifiedOrganizer(user) ? user : null;
      if (user?.emailVerified && !emailVerifiedUid) {
        const dialog = document.getElementById("organizer-auth-dialog");
        if (!dialog.open) dialog.showModal();
        document.getElementById("email-code-field").hidden = false;
        setAuthStatus(`Sending verification code to ${user.email}…`);
        void fetch("/api/otp-send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: user.email }) }).then(async (response) => { const result = await response.json(); setAuthStatus(response.ok ? `Code sent to ${user.email}. It expires in 5 minutes.` : result.error || "Could not send code."); }).catch(() => setAuthStatus("Could not send code. Check email configuration."));
      }
      updateOrganizerButton(verifiedOrganizer);
      if (user && !verifiedOrganizer) {
        setAuthStatus("Complete email verification to finish organizer sign-in.");
        return;
      }
      if (verifiedOrganizer) {
        closeOrganizerDialog();
        setAuthStatus("Your account is verified.");
        const action = pendingAction;
        pendingAction = null;
        if (action) action();
      }
    });

    await Promise.all([loadCloudEvents(), loadCloudProfiles()]);
    firebaseReadyResolve();
  } catch (error) {
    console.error("Firebase setup failed", error);
    setAuthStatus("Sign-in could not start. Check the web config and authorized domains.");
    firebaseReadyResolve();
  }
}

export async function initAuth(options = {}) {
  if (typeof options.onCloudEvents === "function") onCloudEvents = options.onCloudEvents;
  if (typeof options.onCloudProfiles === "function") onCloudProfiles = options.onCloudProfiles;
  updateOrganizerButton(null);
  wireAuthDialog();
  // Firebase loads in the background; it does not block initial page render.
  void startFirebase();
}

