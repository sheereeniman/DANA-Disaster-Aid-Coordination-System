import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import { doc, getDoc, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const alertBox = $("dashboardAlert");
let stopListeners = [];

function showAlert(message) {
    if (!alertBox) return;
    alertBox.textContent = message;
    alertBox.hidden = false;
}

function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
}

function showAccessDenied(message = "This account does not have active administrator access.") {
    showAlert(message);
    setText("sessionStatus", "Access denied");
    setText("welcomeAdminName", "Administrator");
    setTimeout(async () => {
        await signOut(auth);
        window.location.replace("login.html");
    }, 2200);
}

function listenToCollection(collectionName, callback) {
    const unsubscribe = onSnapshot(
        collection(db, collectionName),
        (snapshot) => callback(snapshot),
        (error) => {
            console.error(`Unable to load ${collectionName}:`, error);
            showAlert(`Some dashboard information could not be loaded (${collectionName}). Check Firestore permissions.`);
        }
    );
    stopListeners.push(unsubscribe);
}

onAuthStateChanged(auth, async (user) => {
    stopListeners.forEach((unsubscribe) => unsubscribe());
    stopListeners = [];

    if (!user) {
        window.location.replace("login.html");
        return;
    }

    try {
        const adminSnapshot = await getDoc(doc(db, "admin_users", user.uid));
        if (!adminSnapshot.exists()) {
            showAccessDenied();
            return;
        }

        const admin = adminSnapshot.data();
        if (admin.role !== "admin" || admin.status !== "active" || admin.is_verified !== true) {
            showAccessDenied();
            return;
        }

        const displayName = admin.name || user.displayName || "Administrator";
        setText("adminName", displayName);
        setText("welcomeAdminName", displayName);
        setText("adminAvatar", displayName.trim().charAt(0).toUpperCase());
        setText("adminTopAvatar", displayName.trim().charAt(0).toUpperCase());
        setText("sessionStatus", "Authenticated administrator");

        listenToCollection("evacuation_center", (snapshot) => {
            const centres = snapshot.docs.map((item) => item.data());
            setText("totalCentres", centres.length);
            setText("totalVictims", centres.reduce((sum, centre) => sum + (Number(centre.total_victim) || 0), 0).toLocaleString());
        });

        listenToCollection("centre_submissions", (snapshot) => {
            const pending = snapshot.docs.filter((item) => {
                const application = item.data();
                return String(application.status || "").toLowerCase() === "pending";
            }).length;

            setText("pendingApprovals", pending);
            setText("priorityApprovals", pending);
            setText("approvalNavCount", pending);
        });

        listenToCollection("pps_manager", (snapshot) => {
            const activeManagers = snapshot.docs.filter((item) => {
                const data = item.data();
                return data.role === "pps_manager" && data.status === "active" && data.is_verified === true;
            }).length;
            setText("totalManagers", activeManagers);
        });

        const logoutButton = $("adminLogout");
        if (logoutButton) {
            logoutButton.addEventListener("click", async () => {
                logoutButton.disabled = true;
                logoutButton.textContent = "Logging out...";
                try {
                    await signOut(auth);
                    window.location.replace("login.html");
                } catch (error) {
                    console.error("Admin logout failed:", error);
                    logoutButton.disabled = false;
                    logoutButton.textContent = "↪  Log Out";
                    showAlert("Unable to log out. Please try again.");
                }
            }, { once: true });
        }
    } catch (error) {
        console.error("Admin authentication check failed:", error);
        showAccessDenied("Unable to verify administrator access. Please check the Firestore security rules and try again.");
    }
});
