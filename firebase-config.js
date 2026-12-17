// Firebase web configuration is public. Restrict its API key to your site domains
// in Google Cloud Console. Never place service-account credentials in this file.
export const firebaseConfig = {
  apiKey: "AIzaSyCfybJTbWy9x2QM1Vi2GqPRqc9L9mNk_iI",
  authDomain: "xperienze-t.firebaseapp.com",
  projectId: "xperienze-t",
  storageBucket: "xperienze-t.firebasestorage.app",
  messagingSenderId: "582330911790",
  appId: "1:582330911790:web:ccbee8db572fcc5f0c23bf",
  measurementId: "G-XSW8PEMMVV"
};

// The project's existing Firestore database ID is "default" (distinct from
// Firestore's special "(default)" database).
export const firestoreDatabaseId = "default";

// Set this to the separate HTTPS serverless API origin when deployed.
export const paymentApiBaseUrl = "https://tiqo-4tep.netlify.app";
