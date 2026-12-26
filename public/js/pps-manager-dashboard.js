// DANA PPS Manager Dashboard - Firebase connected, multi-centre support
import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import {
    collection, doc, getDoc, getDocs, onSnapshot, query, where
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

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

let centreUnsubscribe = null;
let dataUnsubscribes = [];
let centres = [];
let selectedCentreId = "all";
const requestsByCentre = new Map();
const donationsByCentre = new Map();

function message(text, error = false) {
    $("dashboardMessage").textContent = text;
    $("dashboardMessage").style.color = error ? "#b42318" : "#527080";
    $("dashboardMessage").style.margin = "12px 0";
}

function setIdentity(name) {
    const value = name || "PPS Manager";
    const initial = value.trim().charAt(0).toUpperCase() || "M";
    $("managerName").textContent = value;
    $("managerAvatar").textContent = initial;
    $("managerTopAvatar").textContent = initial;
    $("welcomeHeading").textContent = `Welcome back, ${value}!`;
}

function clearListeners() {
    if (centreUnsubscribe) centreUnsubscribe();
    centreUnsubscribe = null;
    dataUnsubscribes.forEach(stop => stop());
    dataUnsubscribes = [];
    requestsByCentre.clear();
    donationsByCentre.clear();
}

function empty(container, text) {
    container.replaceChildren();
    const p = document.createElement("p");
    p.textContent = text;
    container.appendChild(p);
}

function dateValue(value) {
    if (!value) return null;
    if (typeof value.toDate === "function") return value.toDate();
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
    const date = dateValue(value);
    return date ? date.toLocaleString("en-MY") : "Date unavailable";
}

function visibleCentres() {
    return selectedCentreId === "all"
        ? centres
        : centres.filter(c => c.id === selectedCentreId);
}

function allRequests() {
    return visibleCentres().flatMap(c =>
        (requestsByCentre.get(c.id) || []).map(r => ({ ...r, _centreName: c.center_name || "Evacuation Centre" }))
    );
}

function allDonations() {
    return visibleCentres().flatMap(c =>
        (donationsByCentre.get(c.id) || []).map(d => ({ ...d, _centreName: c.center_name || "Evacuation Centre" }))
    );
}

function renderCentreFilter() {
    const select = $("centreFilter");
    const previous = selectedCentreId;
    select.replaceChildren();

    const allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = "All Assigned Centres";
    select.appendChild(allOption);

    centres.forEach(centre => {
        const option = document.createElement("option");
        option.value = centre.id;
        option.textContent = centre.center_name || "Unnamed Evacuation Centre";
        select.appendChild(option);
    });

    selectedCentreId = centres.some(c => c.id === previous) || previous === "all" ? previous : "all";
    select.value = selectedCentreId;
    select.disabled = false;
    $("centreFilterNote").textContent = centres.length > 1
        ? "Choose one centre or view combined data from all assigned centres."
        : "Only one centre is currently assigned to your account.";
}

function renderDashboard() {
    const shownCentres = visibleCentres();

    if (!shownCentres.length) {
        $("centreName").textContent = "No centre assigned";
        $("centreLocation").textContent = "Ask the DANA administrator to assign a centre.";
        $("centreStatus").textContent = "● NO ASSIGNED CENTRE";
        $("totalVictims").textContent = "0";
        $("totalFamilies").textContent = "0";
        $("activeRequests").textContent = "0";
        $("incomingDonations").textContent = "0";
        empty($("supplySummary"), "No assigned centre means there are no requests to display.");
        empty($("recentActivities"), "No centre activity is available.");
        return;
    }

    if (selectedCentreId === "all") {
        $("centreStatus").textContent = "CURRENTLY MANAGING";
        $("centreName").textContent = "All Assigned Centres";

        $("centreLocation").textContent =
            `${shownCentres.length} assigned centre${shownCentres.length === 1 ? "" : "s"}`;

        $("centreFilterNote").textContent =
            "Showing data across all assigned evacuation centres.";

    } else {
        const centre = shownCentres[0];

        $("centreStatus").textContent = "CURRENTLY MANAGING";

        $("centreName").textContent =
            centre.center_name || "Unnamed Evacuation Centre";

        $("centreLocation").textContent =
            `${shownCentres.length} assigned centre${shownCentres.length === 1 ? "" : "s"}`;

        $("centreFilterNote").textContent =
            centre.district || "Location not provided";
    }

    $("totalVictims").textContent = shownCentres.reduce((sum, c) => sum + (Number(c.total_victim) || 0), 0);
    $("totalFamilies").textContent = shownCentres.reduce((sum, c) => sum + (Number(c.total_family) || 0), 0);

    const requests = allRequests();
    const donations = allDonations();
    $("activeRequests").textContent = requests.filter(r =>
        String(r.request_status || "").toLowerCase() !== "fulfilled"
    ).length;
    $("incomingDonations").textContent = donations.length;
    $("donationStatNote").textContent = selectedCentreId === "all"
        ? "Across all assigned centres"
        : "Donation records for this centre";

    renderRequests(requests);
    renderActivities(shownCentres, requests, donations);
}

function renderRequests(requests) {
    const container = $("supplySummary");
    container.replaceChildren();

    if (!requests.length) {
        empty(container, "There are no supply requests for the selected centre(s) yet.");
        return;
    }

    requests.slice().sort((a, b) => {
        const pa = Number(a.quantity_needed) > 0 ? Number(a.quantity_funded || 0) / Number(a.quantity_needed) : 1;
        const pb = Number(b.quantity_needed) > 0 ? Number(b.quantity_funded || 0) / Number(b.quantity_needed) : 1;
        return pa - pb;
    }).forEach(request => {
        const needed = Number(request.quantity_needed) || 0;
        const funded = Number(request.quantity_funded) || 0;
        const status = needed > 0 && funded >= needed ? "Fulfilled" : funded > 0 ? "Partially Funded" : "Awaiting Support";
        const item = document.createElement("div");
        item.className = "supply-summary-item";

        const content = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = request.item_name || "Unnamed supply";
        const state = document.createElement("small");
        state.textContent = selectedCentreId === "all" ? `${request._centreName} · ${status}` : status;

        const quantity = document.createElement("span");
        quantity.className = "request-quantity";
        const unit = request.unit ? ` ${request.unit}` : "";
        quantity.textContent = `${funded}/${needed}${unit}`;

        content.append(name, state);
        item.append(content, quantity);
        container.appendChild(item);
    });
}

function renderActivities(shownCentres, requests, donations) {
    const container = $("recentActivities");
    container.replaceChildren();
    const activities = [];

    shownCentres.forEach(centre => {
        if (centre.last_update) {
            activities.push({
                title: "Centre information updated",
                description: centre.center_name || "Evacuation centre",
                date: dateValue(centre.last_update)
            });
        }
    });

    requests.forEach(r => {
        const stamp = r.created_at || r.timestamp || r.last_update;
        if (stamp) activities.push({
            title: "Supply request recorded",
            description: `${r.item_name || "Supply request"}${selectedCentreId === "all" ? ` · ${r._centreName}` : ""}`,
            date: dateValue(stamp)
        });
    });

    donations.forEach(d => {
        const centreSuffix = selectedCentreId === "all" ? ` · ${d._centreName}` : "";
        if (d.timestamp) activities.push({
            title: "Donation received",
            description: `${d.public_donor_name || d.donor_name || "Donor"} contributed${centreSuffix}`,
            date: dateValue(d.timestamp)
        });
        if (d.verified_at) activities.push({
            title: "Donation verified",
            description: `${d.public_donor_name || d.donor_name || "Donor"} · ${d.verified_by_name || "Manager"}${centreSuffix}`,
            date: dateValue(d.verified_at)
        });
        if (d.dispatched_at) activities.push({
            title: "Donation dispatched",
            description: `${d.item_name || "Donated supplies"}${centreSuffix}`,
            date: dateValue(d.dispatched_at)
        });
        if (d.received_at) activities.push({
            title: "Donation received at centre",
            description: `${d.item_name || "Donated supplies"}${centreSuffix}`,
            date: dateValue(d.received_at)
        });
    });

    activities.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));

    if (!activities.length) {
        empty(container, "No recent centre activities are available yet.");
        return;
    }

    activities.slice(0, 8).forEach(activity => {
        const item = document.createElement("div");
        item.className = "activity-item";
        const dot = document.createElement("span");
        dot.className = "activity-dot";
        const content = document.createElement("div");
        content.style.flex = "1";
        const title = document.createElement("strong");
        title.textContent = activity.title;
        const desc = document.createElement("small");
        desc.textContent = activity.description;
        const time = document.createElement("small");
        time.textContent = activity.date ? activity.date.toLocaleString("en-MY") : "Date unavailable";
        content.append(title, desc);
        item.append(dot, content, time);
        container.appendChild(item);
    });
}

function listenToCentreData(centre) {
    const requestQuery = query(collection(db, "supply_request"), where("center_id", "==", centre.id));
    const stopRequests = onSnapshot(requestQuery, snapshot => {
        requestsByCentre.set(centre.id, snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
        renderDashboard();
    }, error => {
        console.error(`Supply request listener (${centre.id}):`, error);
        message("Unable to load supply requests for one of your centres. Check Firestore permissions.", true);
    });

    const donationQuery = query(collection(db, "donation_ledger"), where("center_id", "==", centre.id));
    const stopDonations = onSnapshot(donationQuery, snapshot => {
        donationsByCentre.set(centre.id, snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
        renderDashboard();
    }, error => {
        console.error(`Donation listener (${centre.id}):`, error);
        message("Unable to load donation records for one of your centres. Check Firestore permissions.", true);
    });

    dataUnsubscribes.push(stopRequests, stopDonations);
}

async function loadDashboard(user) {
    clearListeners();
    $("connectionLabel").textContent = "LOADING...";

    try {
        const managerSnap = await getDoc(doc(db, "pps_manager", user.uid));
        if (!managerSnap.exists()) {
            throw new Error("Access denied. This account does not have PPS Manager access.");
        }

        const manager = managerSnap.data();
        if (String(manager.role || "").trim() !== "pps_manager" ||
            String(manager.status || "").trim() !== "active" ||
            manager.is_verified !== true) {
            throw new Error("Your manager account is not active or verified. Contact the DANA administrator.");
        }
        setIdentity(manager.name || user.displayName || user.email);

        const assignedIds = Array.isArray(manager.centre_ids) ? manager.centre_ids : [];
        const centresQuery = query(collection(db, "evacuation_center"), where("manager_id", "==", user.uid));

        centreUnsubscribe = onSnapshot(centresQuery, async snapshot => {
            try {
                let docs = snapshot.docs;
                if (!docs.length && assignedIds.length) {
                    const assigned = await Promise.all(assignedIds.map(id => getDoc(doc(db, "evacuation_center", id))));
                    docs = assigned.filter(s => s.exists() && s.data().manager_id === user.uid);
                }

                const nextCentres = docs.map(s => ({ id: s.id, ...s.data() }));
                const oldIds = new Set(centres.map(c => c.id));
                const newIds = new Set(nextCentres.map(c => c.id));

                // Stop listeners for centres that are no longer assigned.
                dataUnsubscribes.forEach(stop => stop());
                dataUnsubscribes = [];
                centres = nextCentres;
                for (const id of [...requestsByCentre.keys()]) if (!newIds.has(id)) requestsByCentre.delete(id);
                for (const id of [...donationsByCentre.keys()]) if (!newIds.has(id)) donationsByCentre.delete(id);

                if (!centres.some(c => c.id === selectedCentreId)) selectedCentreId = "all";
                renderCentreFilter();
                centres.forEach(listenToCentreData);
                renderDashboard();

                $("connectionLabel").textContent = "LIVE DATA";
            } catch (error) {
                console.error("Centre dashboard error:", error);
                message(error.message || "Unable to load centre information.", true);
                $("connectionLabel").textContent = "ERROR";
            }
        }, error => {
            console.error("Centre listener error:", error);
            message("Unable to read assigned centres. Check Firestore rules.", true);
            $("connectionLabel").textContent = "ERROR";
        });
    } catch (error) {
        console.error("Manager dashboard initialisation:", error);
        message(error.message || "Unable to load your manager dashboard.", true);
        $("connectionLabel").textContent = "ERROR";
    }
}

$("centreFilter")?.addEventListener("change", event => {
    selectedCentreId = event.target.value;
    renderDashboard();
});

onAuthStateChanged(auth, user => {
    if (!user) {
        window.location.replace("login.html"); return;
    }
    loadDashboard(user);
});

$("managerLogout")?.addEventListener("click", async () => {
    try {
        clearListeners();
        await signOut(auth);
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
        message("Unable to log out. Please try again.", true);
    }
});
