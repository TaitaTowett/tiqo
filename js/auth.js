import { firebaseConfig, firestoreDatabaseId } from "../firebase-config.js";
import { normalizeE164Phone } from "./format.js";
import { toast } from "./ui.js";

const FIREBASE_VERSION = "13.5.1";
const REQUIRED_CONFIG_KEYS = ["apiKey", "authDomain", "projectId", "appId"];

let firebaseAuth = null;
let firestore = null;
let authApi = null;
let dbApi = null;
let verifiedOrganizer = null;
let phoneConfirmation = null;
let recaptchaVerifier = null;
let pendingAction = null;
let onCloudEvents = () => {};

export function isVerifiedOrganizer(user) {
  if (!user) return false;
  const providers = new Set((user.providerData || []).map(({ providerId }) => providerId));
  return providers.has("phone") || (providers.has("google.com") && user.emailVerified === true);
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

function phoneRequestErrorMessage(error) {
  switch (error?.code) {
    case "auth/invalid-phone-number":
      return "Enter a valid phone number in international format, such as +254 712 345 678.";
    case "auth/operation-not-allowed":
      return "Phone sign-in is disabled in Firebase Authentication. Enable the Phone provider.";
    case "auth/unauthorized-domain":
      return "This site is not authorized for Firebase phone sign-in. Add its domain in Firebase Authentication settings.";
    case "auth/captcha-check-failed":
    case "auth/missing-app-credential":
    case "auth/invalid-app-credential":
      return "reCAPTCHA verification failed. Reload the page and try again from the HTTPS site.";
    case "auth/quota-exceeded":
    case "auth/too-many-requests":
      return "Firebase temporarily blocked SMS requests. Check the SMS quota and billing settings, then try again later.";
    case "auth/network-request-failed":
      return "Firebase could not be reached. Check your connection and try again.";
    default:
      return `Could not send the code (${error?.code || "unknown error"}). Check Firebase Phone sign-in, SMS region policy, billing and reCAPTCHA settings.`;
  }
}

function googleSignInErrorMessage(error) {
  switch (error?.code) {
    case "auth/operation-not-allowed":
      return "Google sign-in is disabled in Firebase Authentication. Enable the Google provider.";
    case "auth/unauthorized-domain":
      return "This site is not authorized for Firebase sign-in. Add its domain in Firebase Authentication settings.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.";
    case "auth/popup-closed-by-user":
      return "The Google sign-in window was closed before sign-in finished. Try again and complete the Google prompt.";
    case "auth/cancelled-popup-request":
      return "Another Google sign-in window is already open. Finish or close it, then try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method. Sign in with that method first.";
    case "auth/network-request-failed":
      return "Firebase could not be reached. Check your connection and try again.";
    default:
      return `Google sign-in failed (${error?.code || "unknown error"}). Check the Firebase Google provider and OAuth configuration.`;
  }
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
    setAuthStatus("Organizer sign-in is not configured for this build yet.");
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
  pendingAction = action;
  openOrganizerDialog("Sign in to continue.");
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
    icon: entry.icon,
    organizerId: verifiedOrganizer.uid,
    createdAt: dbApi.serverTimestamp()
  };
  const saved = await dbApi.addDoc(dbApi.collection(firestore, "events"), record);
  return saved.id;
}

function resetRecaptcha() {
  if (recaptchaVerifier) {
    recaptchaVerifier.clear();
    recaptchaVerifier = null;
  }
  const holder = document.getElementById("phone-recaptcha");
  if (holder) holder.replaceChildren();
}

async function signInWithGoogle() {
  if (!firebaseAuth || !authApi) {
    setAuthStatus("Sign-in needs the Firebase web config and an enabled Google provider.");
    return;
  }
  try {
    const provider = new authApi.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await authApi.signInWithPopup(firebaseAuth, provider);
  } catch (error) {
    console.warn("Google sign-in did not complete", error);
    setAuthStatus(googleSignInErrorMessage(error));
  }
}

async function requestPhoneCode() {
  if (!firebaseAuth || !authApi) {
    setAuthStatus("Sign-in needs the Firebase web config and an enabled Phone provider.");
    return;
  }
  const phone = normalizeE164Phone(document.getElementById("organizer-phone").value);
  if (!phone) {
    setAuthStatus("Enter a valid number with country code, such as +254 712 345 678.");
    return;
  }
  try {
    resetRecaptcha();
    recaptchaVerifier = new authApi.RecaptchaVerifier(firebaseAuth, "phone-recaptcha", { size: "normal" });
    phoneConfirmation = await authApi.signInWithPhoneNumber(firebaseAuth, phone, recaptchaVerifier);
    document.getElementById("phone-code-field").hidden = false;
    setAuthStatus("Code sent. Enter the 6 digit code from your SMS.");
  } catch (error) {
    console.warn("Phone verification request failed", error);
    resetRecaptcha();
    setAuthStatus(phoneRequestErrorMessage(error));
  }
}

async function confirmPhoneCode() {
  const code = document.getElementById("organizer-code").value.trim();
  if (!phoneConfirmation || !/^\d{6}$/.test(code)) {
    setAuthStatus("Enter the 6 digit code from your SMS.");
    return;
  }
  try {
    await phoneConfirmation.confirm(code);
    phoneConfirmation = null;
    setAuthStatus("Phone verified. Signing you in…");
  } catch (error) {
    console.warn("Phone verification failed", error);
    setAuthStatus("That code could not be verified. Check it and try again.");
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
  document.getElementById("organizer-auth-dialog").addEventListener("close", () => {
    resetRecaptcha();
  });
  document.getElementById("google-sign-in").addEventListener("click", signInWithGoogle);
  document.getElementById("send-phone-code").addEventListener("click", requestPhoneCode);
  document.getElementById("confirm-phone-code").addEventListener("click", confirmPhoneCode);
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
      updateOrganizerButton(verifiedOrganizer);
      if (user && !verifiedOrganizer) {
        setAuthStatus("Use a verified Google account or verify your phone number.");
        await authLibrary.signOut(firebaseAuth);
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

    await loadCloudEvents();
  } catch (error) {
    console.error("Firebase setup failed", error);
    setAuthStatus("Sign-in could not start. Check the web config and authorized domains.");
  }
}

export async function initAuth(options = {}) {
  if (typeof options.onCloudEvents === "function") onCloudEvents = options.onCloudEvents;
  updateOrganizerButton(null);
  wireAuthDialog();
  await startFirebase();
}
