import { auth, db } from "./firebase.js";
import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

let currentAdmin = null;
let authInitialised = false;
let authPromiseResolve;

const authReady = new Promise((resolve) => {
    authPromiseResolve = resolve;
});

function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
}

function showMessage(message, isError = false) {
    let alertBox = $("adminAlert");

    if (!alertBox) {
        alertBox = document.createElement("div");
        alertBox.id = "adminAlert";
        alertBox.className = "admin-alert";
        alertBox.setAttribute("role", "status");

        const content = document.querySelector(".admin-content");
        if (content) content.prepend(alertBox);
    }

    alertBox.textContent = message;
    alertBox.hidden = false;

    alertBox.style.borderColor = isError ? "#e4b5b5" : "";
    alertBox.style.background = isError ? "#fff0f0" : "";
    alertBox.style.color = isError ? "#9b3030" : "";
}

function showAdminIdentity(admin, user) {
    const displayName =
        admin.name ||
        user.displayName ||
        "Administrator";

    const initial = displayName.trim().charAt(0).toUpperCase();

    setText("adminName", displayName);
    setText("adminAvatar", initial);
    setText("adminTopAvatar", initial);

    return displayName;
}

async function logoutAdmin(button = null) {
    if (button) {
        button.disabled = true;
        button.textContent = "Logging out...";
    }

    try {
        await signOut(auth);
        window.location.replace("login.html");
    } catch (error) {
        console.error("Admin logout failed:", error);

        if (button) {
            button.disabled = false;
            button.textContent = "Log Out";
        }

        showMessage("Unable to log out. Please try again.", true);
    }
}

function initialiseLogout() {
    const logoutButtons = [
        $("adminLogoutBtn"),
        $("adminLogout")
    ].filter(Boolean);

    logoutButtons.forEach((button) => {
        button.addEventListener("click", () => {
            logoutAdmin(button);
        });
    });
}

async function verifyAdmin(user) {
    if (!user) {
        window.location.replace("login.html");
        return null;
    }

    const adminSnapshot = await getDoc(
        doc(db, "admin_users", user.uid)
    );

    if (!adminSnapshot.exists()) {
        throw new Error("Administrator profile was not found.");
    }

    const admin = adminSnapshot.data();

    if (
        admin.role !== "admin" ||
        admin.status !== "active" ||
        admin.is_verified !== true
    ) {
        throw new Error("This account does not have active administrator access.");
    }

    currentAdmin = {
        uid: user.uid,
        email: user.email || "",
        name: admin.name || user.displayName || "Administrator",
        ...admin
    };

    showAdminIdentity(admin, user);
    initialiseLogout();

    return currentAdmin;
}

onAuthStateChanged(auth, async (user) => {
    if (authInitialised) return;
    authInitialised = true;

    try {
        await verifyAdmin(user);
        authPromiseResolve(currentAdmin);
    } catch (error) {
        console.error("Admin authentication failed:", error);

        showMessage(error.message, true);

        setTimeout(async () => {
            try {
                await signOut(auth);
            } finally {
                window.location.replace("login.html");
            }
        }, 2200);

        authPromiseResolve(null);
    }
});

export {
    auth,
    db,
    $,
    authReady,
    currentAdmin,
    showMessage,
    logoutAdmin
};
