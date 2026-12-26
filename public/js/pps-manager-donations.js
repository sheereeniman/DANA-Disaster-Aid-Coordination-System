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

const tableBody = $("donationTableBody");
const emptyState = $("donationEmptyState");
const searchInput = $("donationSearch");
const centreFilter = $("donationCentreFilter");
const assignedCentreName = $("assignedCentreName");
const assignedCentreCount = $("assignedCentreCount");
const assignedCentreSummary = $("assignedCentreSummary");
const verificationFilter = $("donationVerificationFilter");
const donationModal = $("donationModal");
const donationDetailsContent = $("donationDetailsContent");
const verifyDonationButton = $("verifyDonationButton");

let donations = [];
let selectedDonationId = null;
let currentManager = null;
let assignedCentres = [];
let assignedCentreIds = [];
let selectedCentreId = "all";
let unsubscribeDonations = [];
let donationRecordsByCentre = new Map();
let donationRequestCache = new Map();

function showMessage(message, isError = false) {
    const element = $("donationPageMessage");
    if (!element) return;
    element.textContent = message;
    element.style.color = isError ? "#b42318" : "#527080";
    element.style.margin = "12px 0";
}

function setManagerIdentity(name) {
    const safeName = name || "PPS Manager";
    const initial = safeName.trim().charAt(0).toUpperCase() || "M";

    $("managerName").textContent = safeName;
    $("managerAvatar").textContent = initial;
    $("managerTopAvatar").textContent = initial;
}

function formatCurrency(value) {
    return `RM ${Number(value || 0).toFixed(2)}`;
}

function formatDate(value) {
    if (!value) return "Date unavailable";
    const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
    if (Number.isNaN(date.getTime())) return "Date unavailable";
    return date.toLocaleString("en-MY", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function getVerificationStatus(donation) {
    return String(donation.verification_status || "pending").toLowerCase();
}

function getVerificationLabel(status) {
    return status === "verified" ? "Verified" : "Pending";
}

function getVerificationClass(status) {
    return status === "verified" ? "verified" : "pending";
}

function getFulfilmentLabel(status) {
    const labels = {
        funded: "Funded",
        dispatched: "Dispatched",
        received: "Received"
    };
    return labels[String(status || "funded").toLowerCase()] || "Funded";
}

function getFulfilmentClass(status) {
    const value = String(status || "funded").toLowerCase();
    return ["funded", "dispatched", "received"].includes(value) ? value : "funded";
}

function getDonorName(donation) {
    if (donation.is_anonymous === true) return "Anonymous Donor";
    return donation.public_donor_name || donation.donor_name || "Donor";
}

function getDonationItem(donation) {
    return donationRequestCache.get(donation.request_id)?.item_name || "Supply request";
}

function getDonationUnit(donation) {
    return donationRequestCache.get(donation.request_id)?.unit || "units";
}

function getDonationQuantityLabel(donation) {
    const quantity = donation.quantity_donated;

    if (
        quantity === undefined ||
        quantity === null ||
        quantity === "" ||
        !Number.isFinite(Number(quantity)) ||
        Number(quantity) <= 0
    ) {
        return "Quantity not recorded";
    }

    return `${Number(quantity)} ${getDonationUnit(donation)}`;
}

function getVisibleDonations() {
    if (selectedCentreId === "all") return donations;
    return donations.filter(donation => donation.center_id === selectedCentreId);
}

function renderStatistics() {
    const visibleDonations = getVisibleDonations();
    const total = visibleDonations.length;
    const verified = visibleDonations.filter(d => getVerificationStatus(d) === "verified").length;
    const pending = total - verified;
    const totalAmount = visibleDonations.reduce(
        (sum, donation) => sum + Number(donation.amount_simulated || 0), 0
    );

    $("totalDonations").textContent = total;
    $("pendingVerification").textContent = pending;
    $("verifiedDonations").textContent = verified;
    $("totalContributions").textContent = formatCurrency(totalAmount);
}

function makeStatusBadge(text, className) {
    const badge = document.createElement("span");
    badge.className = `donation-status ${className}`;
    badge.textContent = text;
    return badge;
}

function renderDonationTable() {
    if (!tableBody) return;

    const searchTerm = searchInput.value.trim().toLowerCase();
    const selectedStatus = verificationFilter.value;

    tableBody.replaceChildren();

    const filtered = getVisibleDonations().filter(donation => {
        const donor = getDonorName(donation).toLowerCase();
        const item = getDonationItem(donation).toLowerCase();
        const id = String(donation.id || "").toLowerCase();
        const status = getVerificationStatus(donation);

        const matchesSearch =
            donor.includes(searchTerm) ||
            item.includes(searchTerm) ||
            id.includes(searchTerm);

        const matchesStatus =
            selectedStatus === "all" || status === selectedStatus;

        return matchesSearch && matchesStatus;
    });

    emptyState.hidden = filtered.length > 0;

    filtered.forEach(donation => {
        const row = document.createElement("tr");

        const donorCell = document.createElement("td");
        donorCell.textContent = getDonorName(donation);

        const itemCell = document.createElement("td");
        itemCell.textContent = getDonationItem(donation);

        const quantityCell = document.createElement("td");
        quantityCell.textContent = getDonationQuantityLabel(donation);

        const amountCell = document.createElement("td");
        amountCell.textContent = formatCurrency(donation.amount_simulated);

        const verificationCell = document.createElement("td");
        const verificationStatus = getVerificationStatus(donation);
        verificationCell.appendChild(
            makeStatusBadge(
                getVerificationLabel(verificationStatus),
                getVerificationClass(verificationStatus)
            )
        );

        const fulfilmentCell = document.createElement("td");
        fulfilmentCell.appendChild(
            makeStatusBadge(
                getFulfilmentLabel(donation.fulfillment_status),
                getFulfilmentClass(donation.fulfillment_status)
            )
        );

        const actionCell = document.createElement("td");
        const viewButton = document.createElement("button");
        viewButton.type = "button";
        viewButton.className = "view-donation-button";
        viewButton.textContent = "View Details";
        viewButton.addEventListener("click", () => openDonationDetails(donation.id));
        actionCell.appendChild(viewButton);

        row.append(
            donorCell,
            itemCell,
            quantityCell,
            amountCell,
            verificationCell,
            fulfilmentCell,
            actionCell
        );
        tableBody.appendChild(row);
    });

    renderStatistics();
}

function addDetailRow(label, value) {
    const row = document.createElement("div");
    row.className = "donation-detail-row";

    const labelElement = document.createElement("span");
    labelElement.textContent = label;

    const valueElement = document.createElement("strong");
    valueElement.textContent = value;

    row.append(labelElement, valueElement);
    return row;
}

function openDonationDetails(id) {
    const donation = donations.find(item => item.id === id);
    if (!donation) return;

    selectedDonationId = id;
    donationDetailsContent.replaceChildren();

    const details = [
        ["Transaction Reference", donation.id],
        ["Donor", getDonorName(donation)],
        ["Supply Item", getDonationItem(donation)],
        ["Quantity", getDonationQuantityLabel(donation)],
        ["Simulated Contribution", formatCurrency(donation.amount_simulated)],
        ["Donation Date", formatDate(donation.timestamp)],
        ["Verification", getVerificationLabel(getVerificationStatus(donation))],
        ["Fulfilment", getFulfilmentLabel(donation.fulfillment_status)]
    ];

    details.forEach(([label, value]) => {
        donationDetailsContent.appendChild(addDetailRow(label, String(value)));
    });

    if (donation.verified_at) {
        donationDetailsContent.appendChild(
            addDetailRow("Verified At", formatDate(donation.verified_at))
        );
    }
    if (donation.verified_by_name) {
        donationDetailsContent.appendChild(
            addDetailRow("Verified By", donation.verified_by_name)
        );
    }

    const note = document.createElement("div");
    note.className = "donation-verification-note";
    note.textContent =
        "Verification confirms that the manager has reviewed this donation record. It does not mean that the donated goods have been physically dispatched or received.";
    donationDetailsContent.appendChild(note);

    const alreadyVerified = getVerificationStatus(donation) === "verified";
    verifyDonationButton.disabled = alreadyVerified;
    verifyDonationButton.textContent = alreadyVerified
        ? "Donation Verified"
        : "Verify Donation";

    donationModal.hidden = false;
}

function closeDonationDetailsModal() {
    donationModal.hidden = true;
    selectedDonationId = null;
}

async function verifySelectedDonation() {
    if (!selectedDonationId || !currentManager) return;

    const donation = donations.find(
        item => item.id === selectedDonationId
    );

    if (
        !donation ||
        !assignedCentreIds.includes(donation.center_id) ||
        getVerificationStatus(donation) === "verified"
    ) return;

    const confirmed = window.confirm(
        "Have you reviewed this donation record and confirmed its details? This action does not mark the goods as physically received."
    );

    if (!confirmed) return;

    verifyDonationButton.disabled = true;
    verifyDonationButton.textContent = "Verifying...";

    try {
        const donationRef = doc(
            db,
            "donation_ledger",
            donation.id
        );

        const notificationId = `verification_${donation.id}`;

        const notificationRef = doc(
            db,
            "donor_notifications",
            notificationId
        );

        const itemName = getDonationItem(donation);

        const batch = writeBatch(db);

        // Update donation verification.
        batch.update(donationRef, {
            verification_status: "verified",
            verified_at: serverTimestamp(),
            verified_by: currentManager.uid,
            verified_by_name: currentManager.name
        });

        // Notify the donor in the same atomic operation.
        batch.set(notificationRef, {
            donor_uid: donation.donor_uid,
            donation_id: donation.id,
            center_id: donation.center_id,
            type: "donation_verified",
            title: "Donation Verified",
            message: `${itemName} donation has been verified by ${currentManager.name}.`,
            item_name: itemName,
            manager_uid: currentManager.uid,
            manager_name: currentManager.name,
            created_at: serverTimestamp(),
            is_read: false
        });

        await batch.commit();

        showMessage(
            "Donation verified successfully. Donor notification created."
        );

    } catch (error) {
        console.error("Donation verification failed:", error);

        showMessage(
            error.code === "permission-denied"
                ? "Permission denied. Check the donation and notification Firestore rules."
                : "Unable to verify this donation. Please try again.",
            true
        );

        verifyDonationButton.disabled = false;
        verifyDonationButton.textContent = "Verify Donation";
    }
}

async function loadRequestDetails(requestIds) {
    const missingIds = [...new Set(requestIds.filter(id => id && !donationRequestCache.has(id)))];

    await Promise.all(missingIds.map(async id => {
        try {
            const snapshot = await getDoc(doc(db, "supply_request", id));
            if (snapshot.exists()) {
                donationRequestCache.set(id, snapshot.data());
            } else {
                donationRequestCache.set(id, { item_name: "Supply request", unit: "units" });
            }
        } catch (error) {
            console.error(`Unable to load supply request ${id}:`, error);
            donationRequestCache.set(id, { item_name: "Supply request", unit: "units" });
        }
    }));
}

function updateDonationCollection() {
    donations = [...donationRecordsByCentre.values()]
        .flat()
        .sort((a, b) => {
            const time = value => value?.toMillis?.() || 0;
            return time(b.timestamp) - time(a.timestamp);
        });

    $("connectionLabel").textContent = "LIVE DATA";
    renderDonationTable();

    if (selectedDonationId) {
        const updated = donations.find(item => item.id === selectedDonationId);
        if (updated) openDonationDetails(updated.id);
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
            console.error(`Donation listener error for ${centre.name}:`, error);
            $("connectionLabel").textContent = "ERROR";
            showMessage(
                error.code === "permission-denied"
                    ? `You do not have permission to read donations for ${centre.name}. Check Firestore Rules.`
                    : `Unable to load donation records for ${centre.name}.`,
                true
            );
        });

        unsubscribeDonations.push(unsubscribe);
    });
}

function updateDonationCentreBanner() {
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
            : "Showing donations across all assigned evacuation centres";
    }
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

    // Read the selected centre ID from the URL.
    const params = new URLSearchParams(window.location.search);
    const requestedCentreId = params.get("centreId");

    // Confirm that the manager is assigned to this centre.
    const validCentre = assignedCentres.some(
        centre => centre.id === requestedCentreId
    );

    selectedCentreId = validCentre ? requestedCentreId : "all";
    centreFilter.value = selectedCentreId;

    centreFilter.disabled = false;

   updateDonationCentreBanner();
}


async function initialiseDonationPage(user) {
    $("connectionLabel").textContent = "LOADING...";

    try {
        const managerSnapshot = await getDoc(doc(db, "pps_manager", user.uid));
        if (!managerSnapshot.exists()) {
            throw new Error("Access denied. This account does not have PPS Manager access.");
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
            name: managerData.name || user.displayName || user.email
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

        // Fallback to centre_ids, confirming manager ownership for each centre.
        const assignedIds = Array.isArray(managerData.centre_ids)
            ? managerData.centre_ids
            : [];

        for (const id of assignedIds) {
            if (centreMap.has(id)) continue;
            const candidate = await getDoc(doc(db, "evacuation_center", id));
            if (candidate.exists() && candidate.data().manager_id === user.uid) {
                const data = candidate.data();
                centreMap.set(id, {
                    id,
                    name: data.center_name || data.name || "Evacuation Centre"
                });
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
        console.error("Donation page initialisation error:", error);
        $("connectionLabel").textContent = "ERROR";
        showMessage(error.message || "Unable to initialise the donation page.", true);
        donations = [];
        renderDonationTable();
    }
}

onAuthStateChanged(auth, user => {
    if (!user) {
        window.location.replace("login.html"); return;
    }
    initialiseDonationPage(user);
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

$("verifyDonationButton")?.addEventListener("click", verifySelectedDonation);
$("closeDonationModal")?.addEventListener("click", closeDonationDetailsModal);
$("closeDonationDetails")?.addEventListener("click", closeDonationDetailsModal);

donationModal?.addEventListener("click", event => {
    if (event.target === donationModal) closeDonationDetailsModal();
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape" && donationModal && !donationModal.hidden) {
        closeDonationDetailsModal();
    }
});

searchInput?.addEventListener("input", renderDonationTable);
centreFilter?.addEventListener("change", () => {
    selectedCentreId = centreFilter.value;

    updateDonationCentreBanner();
    renderDonationTable();
});
verificationFilter?.addEventListener("change", renderDonationTable);
