import { firebaseConfig, firestoreDatabaseId, paymentApiBaseUrl } from "../firebase-config.js";
import { toast } from "./ui.js";

const FIREBASE_VERSION = "13.5.1";
const REQUIRED_CONFIG_KEYS = ["apiKey", "authDomain", "projectId", "appId"];

let firebaseAuth = null;
let firestore = null;
let authApi = null;
let dbApi = null;
let verifiedOrganizer = null;
let pendingAction = null;
let onCloudEvents = () => {};
let onCloudProfiles = () => {};
let firebaseReady = null;
let firebaseReadyResolve = () => {};
let authStateReady = null;
let authStateReadyResolve = () => {};
let authStateSettled = false;

export function isVerifiedOrganizer(user) {
  if (!user) return false;
  const providers = new Set((user.providerData || []).map(({ providerId }) => providerId));
  return providers.has("google.com");
}

export function getVerifiedOrganizer() {
  return verifiedOrganizer;
}

export function isCloudEventOwner(event, user = verifiedOrganizer) {
  if (!event || !user) return false;
  if (event.organizerId === user.uid) return true;
  if (!user.email || user.emailVerified !== true) return false;
  const email = user.email.trim().toLowerCase();
  return String(event.organizerEmail || "").trim().toLowerCase() === email
    || String(event.organizerId || "").trim().toLowerCase() === email;
}

export async function getOrganizerIdToken() {
  if (!verifiedOrganizer) return "";
  return verifiedOrganizer.getIdToken();
}

export function isCloudReady() {
  return Boolean(firebaseAuth && firestore && dbApi);
}

function setAuthStatus(message) {
  const node = document.getElementById("auth-status");
  if (node) node.textContent = message;
}

function signInFailureMessage() {
  return "Google sign-in did not finish. Check the popup, internet connection, and Firebase Authorized domains, then try again.";
}

function updateOrganizerButton(user) {
  const button = document.getElementById("organizer-auth-button");
  if (!button) return;
  button.textContent = user ? "Sign out" : "Organizer sign in";
  button.title = user?.email ? `Signed in as ${user.email}` : "";
  button.setAttribute("aria-label", user ? `Sign out ${user.email || user.displayName || user.phoneNumber || "organizer"}` : "Organizer sign in");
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
  if (!authStateReady) authStateReady = new Promise((resolve) => { authStateReadyResolve = resolve; });
  authStateReady.then(() => {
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
    ...(entry.logoUrl ? { logoUrl: entry.logoUrl } : {}),
    date: entry.date,
    time: entry.time,
    price: entry.price,
    capacity: entry.capacity,
    ...(entry.ticketsSold ? { ticketsSold: entry.ticketsSold } : {}),
    ...(entry.initialSales ? { initialSales: entry.initialSales } : {}),
    ...(entry.description ? { description: entry.description } : {}),
    ticketTiers: entry.ticketTiers,
    icon: entry.icon,
    organizerId: verifiedOrganizer.uid,
    organizerEmail: verifiedOrganizer.email || "",
    createdAt: dbApi.serverTimestamp()
  };
  let eventRef;
  try {
    eventRef = await dbApi.addDoc(dbApi.collection(firestore, "events"), record);
  } catch (error) {
    // Keep event creation compatible with already-deployed rules while the
    // organizerEmail rule update is being deployed.
    if (error?.code !== "permission-denied") throw error;
    const { organizerEmail, ...legacyRecord } = record;
    eventRef = await dbApi.addDoc(dbApi.collection(firestore, "events"), legacyRecord);
  }
  return eventRef.id;
}

export async function getCloudEvent(eventId) {
  if (!firestore || !dbApi) throw new Error("The event database is still connecting. Try again in a moment.");
  const snapshot = await dbApi.getDoc(dbApi.doc(firestore, "events", eventId));
  if (!snapshot.exists()) throw new Error("This event could not be found in Firestore. Refresh the Events list and try again.");
  return { id: snapshot.id, ...snapshot.data() };
}

export async function updateCloudEvent(eventId, entry) {
  if (!firestore || !dbApi || !verifiedOrganizer) throw new Error("Sign in with Google as the event organizer to edit this event.");
  const ref = dbApi.doc(firestore, "events", eventId);
  const current = await dbApi.getDoc(ref);
  if (!current.exists()) throw new Error("This event no longer exists. Refresh the events list and try again.");
  if (!isCloudEventOwner(current.data())) throw new Error("This event belongs to a different Firebase organizer account.");
  const updates = {
    name: entry.name,
    category: entry.category,
    venue: entry.venue,
    date: entry.date,
    time: entry.time,
    price: entry.price,
    capacity: entry.capacity,
    ticketsSold: entry.ticketsSold,
    initialSales: entry.initialSales,
    description: entry.description,
    ticketTiers: entry.ticketTiers,
    organizerId: verifiedOrganizer.uid,
    organizerEmail: verifiedOrganizer.email || "",
    ...(entry.logoUrl ? { logoUrl: entry.logoUrl } : { logoUrl: dbApi.deleteField() })
  };
  try {
    await dbApi.updateDoc(ref, updates);
  } catch (error) {
    if (error?.code !== "permission-denied" || current.data().organizerId !== verifiedOrganizer.uid) throw error;
    const { organizerEmail, ...legacyUpdates } = updates;
    await dbApi.updateDoc(ref, legacyUpdates);
  }
  return { ...entry, id: eventId, organizerId: verifiedOrganizer.uid, organizerEmail: verifiedOrganizer.email || "", createdAt: current.data().createdAt };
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
    email: profile.email || verifiedOrganizer.email || "",
    phone: profile.phone || "",
    socials: profile.socials || {},
    mediaItems: Array.isArray(profile.mediaItems) ? profile.mediaItems : [],
    accentColor: profile.accentColor,
    layout: profile.layout,
    ownerId: verifiedOrganizer.uid,
    ...(current.exists() && current.data().verified === true ? { verified: true } : {}),
    createdAt: current.exists() ? current.data().createdAt : dbApi.serverTimestamp(),
    updatedAt: dbApi.serverTimestamp()
  };
  await dbApi.setDoc(profileRef, record);
  return { uid: verifiedOrganizer.uid, ...profile, ownerId: verifiedOrganizer.uid };
}

export async function deleteCloudOrganizerProfile(profileId) {
  if (!firestore || !dbApi || !verifiedOrganizer || profileId !== verifiedOrganizer.uid) {
    throw new Error("Only the signed-in profile owner can delete this profile.");
  }
  await dbApi.deleteDoc(dbApi.doc(firestore, "organizers", profileId));
}

export async function notifyProfileSubscribersAboutEvent(eventId) {
  const token = await getOrganizerIdToken();
  if (!token) return;
  try {
    const response = await fetch(`${paymentApiBaseUrl.replace(/\/+$/, "")}/api/profile-relationships`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ action: "event-created", eventId })
    });
    if (!response.ok) console.warn("Profile subscribers could not be notified", { status: response.status });
  } catch (error) {
    console.warn("Profile subscribers could not be notified", { name: error?.name || "Error" });
  }
}

async function signInWithGoogle() {
  if ((!firebaseAuth || !authApi) && firebaseReady) {
    setAuthStatus("Connecting to Google sign-in…");
    await firebaseReady;
  }
  if (!firebaseAuth || !authApi) {
    setAuthStatus(signInFailureMessage());
    return;
  }
  try {
    const provider = new authApi.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await authApi.signInWithPopup(firebaseAuth, provider);
  } catch (error) {
    console.error("Google sign-in did not complete", error);
    const messages = {
      "auth/unauthorized-domain": "This site is not on Firebase’s Authorized domains list.",
      "auth/popup-blocked": "Allow popups for this site, then try Google sign-in again.",
      "auth/operation-not-allowed": "Google sign-in is disabled in Firebase Authentication settings.",
      "auth/network-request-failed": "Could not reach Google sign-in. Check your connection and try again."
    };
    setAuthStatus(messages[error?.code] || `${signInFailureMessage()} ${error?.code || ""}`.trim());
  }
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

  document.getElementById("organizer-auth-button").addEventListener("click", () => {
    if (verifiedOrganizer) signOutOrganizer();
    else openOrganizerDialog();
  });
}

async function startFirebase() {
  const ready = REQUIRED_CONFIG_KEYS.every((key) => typeof firebaseConfig[key] === "string" && firebaseConfig[key].trim());
  if (!ready) {
    setAuthStatus("Google sign-in is not configured for this site.");
    firebaseReadyResolve();
    authStateSettled = true;
    authStateReadyResolve();
    return;
  }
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

    try {
      await authLibrary.setPersistence(firebaseAuth, authLibrary.browserLocalPersistence);
    } catch (error) {
      console.warn("Could not enable persistent organizer sign-in", error);
    }

    authLibrary.onAuthStateChanged(firebaseAuth, async (user) => {
      verifiedOrganizer = isVerifiedOrganizer(user) ? user : null;
      updateOrganizerButton(verifiedOrganizer);
      if (user && !verifiedOrganizer) {
        setAuthStatus("Use the Google button to sign in with a Google account.");
        if (!authStateSettled) {
          authStateSettled = true;
          authStateReadyResolve();
        }
        return;
      }
      if (verifiedOrganizer) {
        closeOrganizerDialog();
        setAuthStatus(`Signed in with Google${verifiedOrganizer.email ? ` as ${verifiedOrganizer.email}` : ""}.`);
        // Re-read the canonical Firestore records before running an edit action.
        // The local event list may have been loaded before this session returned.
        await loadCloudEvents();
        await loadCloudProfiles();
        if (verifiedOrganizer?.uid !== user.uid) return;
      } else {
        pendingAction = null;
      }
      if (!authStateSettled) {
        authStateSettled = true;
        authStateReadyResolve();
      }
      if (verifiedOrganizer) {
        const action = pendingAction;
        pendingAction = null;
        if (action) action();
      }
    });

    firebaseReadyResolve();
    // Auth must become usable independently of public data reads. Firestore
    // collection loading can be slow or denied without blocking sign-in.
    void Promise.all([loadCloudEvents(), loadCloudProfiles()]);
  } catch (error) {
    console.error("Firebase setup failed", error);
    setAuthStatus("Sign-in could not start. Check the web config and authorized domains.");
    firebaseReadyResolve();
    authStateSettled = true;
    authStateReadyResolve();
  }
}

export async function initAuth(options = {}) {
  if (typeof options.onCloudEvents === "function") onCloudEvents = options.onCloudEvents;
  if (typeof options.onCloudProfiles === "function") onCloudProfiles = options.onCloudProfiles;
  updateOrganizerButton(null);
  wireAuthDialog();
  if (!firebaseReady) firebaseReady = new Promise((resolve) => { firebaseReadyResolve = resolve; });
  if (!authStateReady) authStateReady = new Promise((resolve) => { authStateReadyResolve = resolve; });
  // Firebase loads in the background; it does not block initial page render.
  void startFirebase();
}

