// ================================================
// DANA PPS MANAGER — FULFILMENT TRACKING
// Firebase / Firestore version
// ================================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    doc,
    getDoc,
    getDocs,
    onSnapshot,
    query,
    serverTimestamp,
    updateDoc,
    where,
    writeBatch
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

const tableBody = $("fulfilmentTableBody");
const emptyState = $("fulfilmentEmptyState");
const searchInput = $("fulfilmentSearch");
const statusFilter = $("fulfilmentFilter");
const centreFilter = $("fulfilmentCentreFilter");
const assignedCentreName = $("fulfilmentAssignedCentreName");
const assignedCentreCount = $("fulfilmentAssignedCentreCount");
const assignedCentreSummary = $("fulfilmentAssignedCentreSummary");
const modal = $("fulfilmentModal");
const detailsContainer = $("fulfilmentDetailsContent");
const dispatchButton = $("dispatchButton");
const receiveButton = $("receiveButton");

let donations = [];
let selectedDonationId = null;
let currentManager = null;
let assignedCentres = [];
let assignedCentreIds = [];
let selectedCentreId = "all";
let donationRecordsByCentre = new Map();
let unsubscribeDonations = [];
let requestCache = new Map();
let actionInProgress = false;

function showMessage(message, isError = false) {
    const element = $("fulfilmentPageMessage");
    if (!element) return;
    element.textContent = message;
    element.style.color = isError ? "#b42318" : "#527080";
    element.style.margin = "12px 0";
}

function setManagerIdentity(name) {
    const safeName = String(name || "PPS Manager").trim() || "PPS Manager";
    const initial = safeName.charAt(0).toUpperCase() || "M";
    $("managerName").textContent = safeName;
    $("managerAvatar").textContent = initial;
    $("managerTopAvatar").textContent = initial;
}

function formatDate(value) {
    if (!value) return "Not recorded";
    const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
    if (Number.isNaN(date.getTime())) return "Not recorded";
    return date.toLocaleString("en-MY", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function getStatus(value) {
    const status = String(value || "funded").toLowerCase();
    return ["funded", "dispatched", "received"].includes(status) ? status : "funded";
}

function statusLabel(status) {
    return ({
        funded: "Funded",
        dispatched: "Dispatched",
        received: "Received"
    })[status] || "Funded";
}

function donorLabel(donation) {
    if (donation.is_anonymous === true) return "Anonymous Donor";
    return donation.public_donor_name || donation.donor_name || "Donor";
}

function itemLabel(donation) {
    return requestCache.get(donation.request_id)?.item_name || "Supply request";
}

function unitLabel(donation) {
    return requestCache.get(donation.request_id)?.unit || "units";
}

function makeBadge(status) {
    const badge = document.createElement("span");
    badge.className = `donation-status ${status}`;
    badge.textContent = statusLabel(status);
    return badge;
}

function renderSummary() {
    $("totalFulfilments").textContent = (selectedCentreId === "all" ? donations : donations.filter(d => d.center_id === selectedCentreId)).length;
    const visible = selectedCentreId === "all" ? donations : donations.filter(d => d.center_id === selectedCentreId);
    $("fundedCount").textContent = visible.filter(d => getStatus(d.fulfillment_status) === "funded").length;
    $("dispatchedCount").textContent = visible.filter(d => getStatus(d.fulfillment_status) === "dispatched").length;
    $("receivedCount").textContent = visible.filter(d => getStatus(d.fulfillment_status) === "received").length;
}

function renderTable() {
    if (!tableBody) return;

    const term = searchInput.value.trim().toLowerCase();
    const filter = statusFilter.value;
    tableBody.replaceChildren();

    const visibleDonations = selectedCentreId === "all" ? donations : donations.filter(d => d.center_id === selectedCentreId);
    const filtered = visibleDonations.filter(donation => {
        const status = getStatus(donation.fulfillment_status);
        const searchMatches = [
            donation.id,
            donorLabel(donation),
            itemLabel(donation)
        ].some(value => String(value || "").toLowerCase().includes(term));

        return searchMatches && (filter === "all" || status === filter);
    });

    emptyState.hidden = filtered.length > 0;

    filtered.forEach(donation => {
        const row = document.createElement("tr");

        const values = [
            donation.id,
            donorLabel(donation),
            itemLabel(donation),
            `${Number(donation.quantity_donated || 0)} ${unitLabel(donation)}`
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = String(value);
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");
        statusCell.appendChild(makeBadge(getStatus(donation.fulfillment_status)));
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "view-donation-button";
        button.textContent = "Manage";
        button.addEventListener("click", () => openDetails(donation.id));
        actionCell.appendChild(button);
        row.appendChild(actionCell);

        tableBody.appendChild(row);
    });

    renderSummary();
}

function addDetailRow(label, value) {
    const row = document.createElement("div");
    row.className = "donation-detail-row";

    const labelElement = document.createElement("span");
    labelElement.textContent = label;

    const valueElement = document.createElement("strong");
    valueElement.textContent = String(value ?? "—");

    row.append(labelElement, valueElement);
    return row;
}

function openDetails(id) {
    const donation = donations.find(item => item.id === id);
    if (!donation) return;

    selectedDonationId = id;
    detailsContainer.replaceChildren();

    const status = getStatus(donation.fulfillment_status);
    const details = [
        ["Transaction Reference", donation.id],
        ["Donor", donorLabel(donation)],
        ["Supply Item", itemLabel(donation)],
        ["Quantity", `${Number(donation.quantity_donated || 0)} ${unitLabel(donation)}`],
        ["Simulated Contribution", `RM ${Number(donation.amount_simulated || 0).toFixed(2)}`],
        ["Donation Date", formatDate(donation.timestamp)],
        ["Verification", String(donation.verification_status || "pending") === "verified" ? "Verified" : "Pending"],
        ["Fulfilment Status", statusLabel(status)]
    ];

    details.forEach(([label, value]) => detailsContainer.appendChild(addDetailRow(label, value)));

    if (donation.dispatched_at) {
        detailsContainer.appendChild(addDetailRow("Dispatched At", formatDate(donation.dispatched_at)));
    }
    if (donation.dispatched_by_name) {
        detailsContainer.appendChild(addDetailRow("Dispatched By", donation.dispatched_by_name));
    }
    if (donation.received_at) {
        detailsContainer.appendChild(addDetailRow("Received At", formatDate(donation.received_at)));
    }
    if (donation.received_by_name) {
        detailsContainer.appendChild(addDetailRow("Received By", donation.received_by_name));
    }

    const note = document.createElement("div");
    note.className = "donation-verification-note";
    note.textContent =
        "Verification is a separate review of the donation record. Receipt can only be confirmed after the manager physically inspects the goods at the centre. The manager's account identity, name and timestamp are saved as the digital sign-off.";
    detailsContainer.appendChild(note);

    dispatchButton.hidden = status !== "funded";
    receiveButton.hidden = status !== "dispatched";
    dispatchButton.disabled = actionInProgress;
    receiveButton.disabled = actionInProgress;
    modal.hidden = false;
}

function closeModal() {
    modal.hidden = true;
    selectedDonationId = null;
}

async function updateFulfilment(nextStatus) {
    if (!selectedDonationId || !currentManager || actionInProgress) return;

    const donation = donations.find(item => item.id === selectedDonationId);
    if (!donation || !assignedCentreIds.includes(donation.center_id)) return;

    const currentStatus = getStatus(donation.fulfillment_status);
    const allowedTransition =
        (currentStatus === "funded" && nextStatus === "dispatched") ||
        (currentStatus === "dispatched" && nextStatus === "received");

    if (!allowedTransition) {
        showMessage("This fulfilment status transition is not allowed.", true);
        return;
    }

    if (nextStatus === "dispatched") {
        const confirmed = window.confirm(
            "Confirm that the donated goods have been dispatched from the supplier or distribution point?"
        );
        if (!confirmed) return;
    }

    if (nextStatus === "received") {
        const inspected = window.confirm(
            "PHYSICAL INSPECTION REQUIRED\n\nHave you personally inspected the delivered goods and confirmed that they were received at your assigned evacuation centre?\n\nOnly choose OK after the physical inspection is complete."
        );
        if (!inspected) return;
    }

    actionInProgress = true;
    dispatchButton.disabled = true;
    receiveButton.disabled = true;

    try {
        const updates = {
            fulfillment_status: nextStatus
        };

        if (nextStatus === "dispatched") {
            updates.dispatched_at = serverTimestamp();
            updates.dispatched_by = currentManager.uid;
            updates.dispatched_by_name = currentManager.name;
        } else {
            // The authenticated manager's UID and profile name form the digital sign-off.
            updates.received_at = serverTimestamp();
            updates.received_by = currentManager.uid;
            updates.received_by_name = currentManager.name;
        }

        const batch = writeBatch(db);

        const donationRef = doc(db, "donation_ledger", donation.id);
        const notificationId = `${nextStatus}_${donation.id}`;
        const notificationRef = doc(db, "donor_notifications", notificationId);

        const itemName = itemLabel(donation);

        batch.update(donationRef, updates);

        batch.set(notificationRef, {
            donor_uid: donation.donor_uid,
            donation_id: donation.id,
            center_id: donation.center_id,
            type: nextStatus === "dispatched"
                ? "donation_dispatched"
                : "donation_received",
            title: nextStatus === "dispatched"
                ? "Donation Dispatched"
                : "Goods Received",
            message: nextStatus === "dispatched"
                ? `${itemName} donation has been dispatched by ${currentManager.name}.`
                : `${itemName} donation has been received and confirmed at your evacuation centre.`,
            item_name: itemName,
            manager_uid: currentManager.uid,
            manager_name: currentManager.name,
            created_at: serverTimestamp(),
            is_read: false
        });

        await batch.commit();
        showMessage(
            nextStatus === "dispatched"
                ? "Donation marked as dispatched."
                : "Goods receipt confirmed and digitally signed."
        );
        // onSnapshot refreshes the page and open details from Firestore.
    } catch (error) {
        console.error("Fulfilment update failed:", error);
        showMessage(
            error.code === "permission-denied"
                ? "Permission denied. The Firestore fulfilment update rule may not be published yet."
                : "Unable to update fulfilment status. Please try again.",
            true
        );
    } finally {
        actionInProgress = false;
        dispatchButton.disabled = false;
        receiveButton.disabled = false;

        const latest = donations.find(item => item.id === selectedDonationId);
        if (latest) openDetails(latest.id);
    }
}

async function loadRequestDetails(requestIds) {
    const missing = [...new Set(requestIds.filter(id => id && !requestCache.has(id)))];

    await Promise.all(missing.map(async id => {
        try {
            const snapshot = await getDoc(doc(db, "supply_request", id));
            requestCache.set(id, snapshot.exists()
                ? snapshot.data()
                : { item_name: "Supply request", unit: "units" });
        } catch (error) {
            console.error(`Unable to load supply request ${id}:`, error);
            requestCache.set(id, { item_name: "Supply request", unit: "units" });
        }
    }));
}

function updateDonationCollection() {
    donations = [...donationRecordsByCentre.values()].flat().sort((a, b) => {
        const toMillis = value => value?.toMillis?.() || 0;
        return toMillis(b.timestamp) - toMillis(a.timestamp);
    });
    $("connectionLabel").textContent = "LIVE DATA";
    renderTable();
    if (selectedDonationId) {
        const updated = donations.find(item => item.id === selectedDonationId);
        if (updated) openDetails(updated.id);
        else closeModal();
    }
}

function startDonationListeners() {
    unsubscribeDonations.forEach(unsubscribe => unsubscribe());
    unsubscribeDonations = [];
    donationRecordsByCentre.clear();

    assignedCentres.forEach(centre => {
        const donationsQuery = query(
            collection(db, "donation_ledger"),
            where("center_id", "==", centre.id)
        );

        const unsubscribe = onSnapshot(donationsQuery, async snapshot => {
            const records = snapshot.docs.map(document => ({
                id: document.id,
                ...document.data()
            }));
            await loadRequestDetails(records.map(record => record.request_id));
            donationRecordsByCentre.set(centre.id, records);
            updateDonationCollection();
        }, error => {
            console.error(`Fulfilment listener error for ${centre.name}:`, error);
            $("connectionLabel").textContent = "ERROR";
            showMessage(
                error.code === "permission-denied"
                    ? `You do not have permission to view fulfilment records for ${centre.name}. Check the donation_ledger read rule.`
                    : `Unable to load fulfilment records for ${centre.name}.`,
                true
            );
        });
        unsubscribeDonations.push(unsubscribe);
    });
}


function populateCentreFilter() {
    if (!centreFilter) return;

    centreFilter.replaceChildren();

    const allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = "All Assigned Centres";
    centreFilter.appendChild(allOption);

    assignedCentres.forEach(centre => {
        const option = document.createElement("option");
        option.value = centre.id;
        option.textContent = centre.name;
        centreFilter.appendChild(option);
    });

    // Read the centre ID passed through the URL.
    const params = new URLSearchParams(window.location.search);
    const requestedCentreId = params.get("centreId");

    // Only select it if the manager is assigned to that centre.
    const validCentre = assignedCentres.some(
        centre => centre.id === requestedCentreId
    );

    selectedCentreId = validCentre ? requestedCentreId : "all";
    centreFilter.value = selectedCentreId;

    centreFilter.disabled = false;

    const selectedCentre = assignedCentres.find(
        centre => centre.id === selectedCentreId
    );

    if (assignedCentreName) {
        assignedCentreName.textContent = selectedCentre
            ? selectedCentre.name
            : "All Assigned Centres";
    }

    if (assignedCentreCount) {
        assignedCentreCount.textContent =
            `${assignedCentres.length} assigned centre${assignedCentres.length === 1 ? "" : "s"}`;
    }

    if (assignedCentreSummary) {
        assignedCentreSummary.textContent = selectedCentre
            ? "Currently selected evacuation centre"
            : "Showing fulfilment across all assigned evacuation centres";
    }
}


async function initialisePage(user) {
    $("connectionLabel").textContent = "LOADING...";

    try {
        const managerSnapshot = await getDoc(doc(db, "pps_manager", user.uid));
        if (!managerSnapshot.exists()) {
            throw new Error("Your PPS Manager profile was not found.");
        }

        const managerData = managerSnapshot.data();

        if (
            String(managerData.role || "").trim() !== "pps_manager" ||
            String(managerData.status || "").trim() !== "active" ||
            managerData.is_verified !== true
        ) {
            throw new Error("Your manager account is not active or verified.");
        }

        currentManager = {
            uid: user.uid,
            name: String(managerData.name || user.displayName || user.email || "PPS Manager").trim()
        };
        setManagerIdentity(currentManager.name);

        const centreQuery = query(
            collection(db, "evacuation_center"),
            where("manager_id", "==", user.uid)
        );
        const centreSnapshot = await getDocs(centreQuery);
        const centreMap = new Map();

        centreSnapshot.docs.forEach(snapshot => {
            const data = snapshot.data();
            centreMap.set(snapshot.id, {
                id: snapshot.id,
                name: data.center_name || data.name || "Evacuation Centre"
            });
        });

        const assignedIds = Array.isArray(managerData.centre_ids) ? managerData.centre_ids : [];
        for (const id of assignedIds) {
            if (centreMap.has(id)) continue;
            const candidate = await getDoc(doc(db, "evacuation_center", id));
            if (candidate.exists() && candidate.data().manager_id === user.uid) {
                const data = candidate.data();
                centreMap.set(id, { id, name: data.center_name || data.name || "Evacuation Centre" });
            }
        }

        assignedCentres = [...centreMap.values()];
        assignedCentreIds = assignedCentres.map(centre => centre.id);
        if (assignedCentres.length === 0) {
            throw new Error("No evacuation centre is assigned to your manager account.");
        }

        populateCentreFilter();
        startDonationListeners();

    } catch (error) {
        console.error("Fulfilment page initialisation error:", error);
        $("connectionLabel").textContent = "ERROR";
        showMessage(error.message || "Unable to initialise fulfilment tracking.", true);
        donations = [];
        renderTable();
    }
}

onAuthStateChanged(auth, user => {
    if (!user) {
        window.location.replace("login.html"); return;
    }
    initialisePage(user);
});

$("managerLogout")?.addEventListener("click", async () => {
    try {
        unsubscribeDonations.forEach(unsubscribe => unsubscribe());
        unsubscribeDonations = [];
        await signOut(auth);
        window.location.replace("login.html");
    } catch (error) {
        console.error("Logout error:", error);
        showMessage("Unable to log out. Please try again.", true);
    }
});

dispatchButton?.addEventListener("click", () => updateFulfilment("dispatched"));
receiveButton?.addEventListener("click", () => updateFulfilment("received"));

$("closeFulfilmentModal")?.addEventListener("click", closeModal);
$("closeFulfilmentDetails")?.addEventListener("click", closeModal);

modal?.addEventListener("click", event => {
    if (event.target === modal) closeModal();
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape" && modal && !modal.hidden) closeModal();
});

searchInput?.addEventListener("input", renderTable);
statusFilter?.addEventListener("change", renderTable);

centreFilter?.addEventListener("change", () => {
    selectedCentreId = centreFilter.value;

    const selectedCentre = assignedCentres.find(
        centre => centre.id === selectedCentreId
    );

    if (assignedCentreName) {
        assignedCentreName.textContent = selectedCentre
            ? selectedCentre.name
            : "All Assigned Centres";
    }

    if (assignedCentreCount) {
        assignedCentreCount.textContent =
            `${assignedCentres.length} assigned centre${assignedCentres.length === 1 ? "" : "s"}`;
    }

    if (assignedCentreSummary) {
        assignedCentreSummary.textContent = selectedCentre
            ? "Currently selected evacuation centre"
            : "Showing fulfilment across all assigned evacuation centres";
    }

    renderTable();
});
window.addEventListener("beforeunload", () => {
    unsubscribeDonations.forEach(unsubscribe => unsubscribe());
    unsubscribeDonations = [];
});
