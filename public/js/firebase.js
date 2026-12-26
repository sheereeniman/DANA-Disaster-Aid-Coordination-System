
// =====================================
// DANA - FIREBASE CONFIGURATION
// =====================================

import { initializeApp } from
    "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";

import { getAuth } from
    "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import { getFirestore } from
    "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

import { getFunctions } from
    "https://www.gstatic.com/firebasejs/13.2.0/firebase-functions.js";

// Your DANA Firebase project configuration
const firebaseConfig = {
    apiKey: "AIzaSyBAWvaYmktFZrs_8AEXweF_nmWWI9kosaI",
    authDomain: "dana-e1045.firebaseapp.com",
    projectId: "dana-e1045",
    storageBucket: "dana-e1045.firebasestorage.app",
    messagingSenderId: "185741748138",
    appId: "1:185741748138:web:0777fc7944e22193856dd3"
};


// Initialise Firebase using the original DANA project
const app = initializeApp(firebaseConfig);

// Initialise Firebase services
const auth = getAuth(app);
const db = getFirestore(app);
const functions = getFunctions(app, "asia-southeast1");

// Export services
export { app, auth, db, functions };
