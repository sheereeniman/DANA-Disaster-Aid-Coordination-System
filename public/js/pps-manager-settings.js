// DANA PPS Manager Settings — Firebase-connected, read-only account page
import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs, query, where } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// Prevent logged-out users from viewing cached PPS Manager pages.
window.addEventListener("pageshow", async (event) => {
    if (!event.persisted) return;

    try {
        await auth.authStateReady();

        if (!auth.currentUser) {
            window.location.replace("login.html");
            return;
        }

        window.location.reload();
    } catch (error) {
        console.error("Authentication restoration check failed:", error);
        window.location.replace("login.html");
    }
});

const $ = id => document.getElementById(id);

function showMessage(text, error = false) {
    const el = $("settingsMessage");
    el.textContent = text;
    el.classList.toggle("error", error);
}
function setText(id, value, fallback = "Not provided") {
    $(id).textContent = value === undefined || value === null || String(value).trim() === ""
        ? fallback
        : String(value);
}
function setIdentity(name) {
    const safeName = String(name || "PPS Manager").trim() || "PPS Manager";
    const initial = safeName.charAt(0).toUpperCase() || "M";
    $("managerName").textContent = safeName;
    $("managerAvatar").textContent = initial;
    $("managerTopAvatar").textContent = initial;
}
function statusValue(active) {
    const span = document.createElement("span");
    span.className = `settings-status${active ? "" : " inactive"}`;
    span.textContent = active ? "● Active" : "● Inactive";
    return span;
}
function renderCentres(centres) {
    const container = $("assignedCentres");
    container.replaceChildren();

    if (!centres.length) {
        const empty = document.createElement("p");
        empty.className = "settings-loading";
        empty.textContent = "No evacuation centres are currently assigned to your account.";
        container.appendChild(empty);
        return;
    }

    centres.forEach(centre => {
        const item = document.createElement("div");
        item.className = "settings-centre-item";

        const details = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = centre.center_name || "Unnamed Evacuation Centre";
        const district = document.createElement("small");
        district.textContent = centre.district || "District not provided";
        details.append(name, district);

        const tag = document.createElement("span");
        tag.className = "settings-centre-tag";

        tag.textContent = centre.status
            ? String(centre.status)
            : "Status not set";

        item.append(details, tag);
        container.appendChild(item);
    });
}

async function loadSettings(user) {
    $("connectionLabel").textContent = "LOADING...";
    try {
        const managerSnap = await getDoc(doc(db, "pps_manager", user.uid));
        if (!managerSnap.exists()) {
            throw new Error("Your PPS Manager profile was not found. Contact the DANA administrator.");
        }

        const manager = managerSnap.data();
        const isActive = String(manager.role || "").trim() === "pps_manager"
            && String(manager.status || "").trim() === "active"
            && manager.is_verified === true;

        if (!isActive) {
            throw new Error("Your manager account is not active or verified. Contact the DANA administrator.");
        }

        const managerName = manager.name || user.displayName || "PPS Manager";
        setIdentity(managerName);

        setText("profileName", manager.name || user.displayName, "Name not provided");
        setText("profileEmail", manager.email || user.email, "Email not provided");
        setText("profileStaffId", manager.staff_id);
        setText("profileState", manager.state);
        setText("profileRole", manager.role);
        $("profileStatus").replaceChildren(statusValue(String(manager.status || "").toLowerCase() === "active"));
        $("verificationStatus").replaceChildren(statusValue(manager.is_verified === true));
        setText("authEmail", user.email, "No email available");

        // Query by manager_id first; validate every fallback centre against the signed-in UID.
        const centreQuery = query(
            collection(db, "evacuation_center"),
            where("manager_id", "==", user.uid)
        );
        const centreSnapshot = await getDocs(centreQuery);
        let centres = centreSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));

        if (!centres.length && Array.isArray(manager.centre_ids)) {
            const fallback = await Promise.all(
                manager.centre_ids.map(id => getDoc(doc(db, "evacuation_center", id)))
            );
            centres = fallback
                .filter(snap => snap.exists() && snap.data().manager_id === user.uid)
                .map(snap => ({ id: snap.id, ...snap.data() }));
        }

        renderCentres(centres);
        $("connectionLabel").textContent = "LIVE DATA";
        showMessage("Your account information and assigned centres are loaded from Firebase.");
    } catch (error) {
        console.error("Settings page error:", error);
        $("connectionLabel").textContent = "ACCESS ERROR";
        showMessage(error.message || "Unable to load your account settings.", true);
        renderCentres([]);
    }
}

async function logout() {
    $("managerLogout").disabled = true;
    $("settingsLogout").disabled = true;
    try {
        await signOut(auth);
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
        showMessage("Unable to log out: " + error.message, true);
        $("managerLogout").disabled = false;
        $("settingsLogout").disabled = false;
    }
}

$("managerLogout").addEventListener("click", logout);
$("settingsLogout").addEventListener("click", logout);

onAuthStateChanged(auth, user => {
    if (!user) {
        window.location.replace("login.html"); return;
    }
    loadSettings(user);
});
