
import {
    db,
    $,
    authReady,
    showMessage
} from "./admin-common.js";

import {
    collection,
    doc,
    getDoc,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// DANA ADMIN - FULFILMENT TRACKING
// Read-only overview of donation fulfilment
// ==========================================

const DONATIONS_COLLECTION = "donation_ledger";
const CENTRES_COLLECTION = "evacuation_center";
const REQUESTS_COLLECTION = "supply_request";

let donations = [];
let centres = [];
const requestCache = new Map();

let unsubscribeDonations = null;
let currentPage = 1;
const rowsPerPage = 10;

// ==========================================
// HELPERS
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
}

function showModal(modal) {
    if (modal) modal.hidden = false;
}

function hideModal(modal) {
    if (modal) modal.hidden = true;
}

function getStatus(donation) {
    const status = String(
        donation.fulfillment_status || "funded"
    ).toLowerCase();

    return ["funded", "dispatched", "received"].includes(status)
        ? status
        : "funded";
}

function statusLabel(status) {
    return ({
        funded: "Funded",
        dispatched: "Dispatched",
        received: "Received"
    })[status] || "Funded";
}

function donorLabel(donation) {
    if (donation.is_anonymous === true) {
        return "Anonymous Donor";
    }

    return donation.public_donor_name ||
        donation.donor_name ||
        "Donor";
}

function formatDate(value) {
    if (!value) return "Not recorded";

    const date = typeof value.toDate === "function"
        ? value.toDate()
        : new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Not recorded";
    }

    return date.toLocaleString("en-MY", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatCurrency(value) {
    return "RM " + (Number(value) || 0).toLocaleString(
        "en-MY",
        {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }
    );
}

function getRequest(donation) {
    return requestCache.get(donation.request_id) || {};
}

function itemLabel(donation) {
    return getRequest(donation).item_name || "Supply request";
}

function unitLabel(donation) {
    return getRequest(donation).unit || "units";
}

function centreName(centreId) {
    const centre = centres.find(item => item.id === centreId);
    return centre?.center_name || "Unknown Centre";
}

function sortNewestFirst(items) {
    return [...items].sort((a, b) => {
        const time = item =>
            item.timestamp?.toMillis?.() ||
            item.timestamp?.seconds * 1000 ||
            0;

        return time(b) - time(a);
    });
}

// ==========================================
// LOAD CENTRES
// ==========================================

async function loadCentres() {
    const { getDocs } = await import(
        "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js"
    );

    const centresSnapshot = await getDocs(
        collection(db, CENTRES_COLLECTION)
    );

    centres = centresSnapshot.docs.map(item => ({
        id: item.id,
        ...item.data()
    }));

    renderCentreFilter();
}


function renderCentreFilter() {
    const select = $("fulfilmentCentreFilter");
    if (!select) return;

    const previousValue = select.value;

    select.innerHTML = `
        <option value="all">All Evacuation Centres</option>
    `;

    centres.forEach(centre => {
        const option = document.createElement("option");
        option.value = centre.id;
        option.textContent = centre.center_name || "Unnamed Centre";
        select.appendChild(option);
    });

    if ([...select.options].some(option => option.value === previousValue)) {
        select.value = previousValue;
    }
}

// ==========================================
// LOAD SUPPLY REQUEST DETAILS
// ==========================================

async function loadRequestDetails(requestIds) {
    const missingIds = [
        ...new Set(
            requestIds.filter(id => id && !requestCache.has(id))
        )
    ];

    await Promise.all(missingIds.map(async id => {
        try {
            const snapshot = await getDoc(
                doc(db, REQUESTS_COLLECTION, id)
            );

            requestCache.set(
                id,
                snapshot.exists()
                    ? snapshot.data()
                    : {
                        item_name: "Supply request",
                        unit: "units"
                    }
            );

        } catch (error) {
            console.error("Request detail loading error:", error);

            requestCache.set(id, {
                item_name: "Supply request",
                unit: "units"
            });
        }
    }));
}

// ==========================================
// LOAD DONATIONS
// ==========================================

function listenToDonations() {
    if (unsubscribeDonations) {
        unsubscribeDonations();
    }

    unsubscribeDonations = onSnapshot(
        collection(db, DONATIONS_COLLECTION),
        async snapshot => {
            const records = snapshot.docs.map(item => ({
                id: item.id,
                ...item.data()
            }));

            await loadRequestDetails(
                records.map(item => item.request_id)
            );

            donations = sortNewestFirst(records);

            renderStatistics();
            renderFulfilment();
            refreshSelectedDonation();
        },
        error => {
            console.error("Fulfilment loading error:", error);

            showMessage(
                "Unable to load fulfilment records. Check Firestore read permissions.",
                true
            );

            const table = $("fulfilmentTableBody");

            if (table) {
                table.innerHTML = `
                    <tr>
                        <td colspan="6">
                            Unable to load fulfilment records.
                        </td>
                    </tr>
                `;
            }
        }
    );
}

// ==========================================
// STATISTICS
// ==========================================

function renderStatistics() {
    const goodsDonations = donations.filter(
        item => item.request_id
    );

    const funded = goodsDonations.filter(
        item => getStatus(item) === "funded"
    );

    const dispatched = goodsDonations.filter(
        item => getStatus(item) === "dispatched"
    );

    const received = goodsDonations.filter(
        item => getStatus(item) === "received"
    );

    setText("totalGoodsDonations", goodsDonations.length);
    setText("pendingDispatch", funded.length);
    setText("dispatchedDonations", dispatched.length);
    setText("receivedDonations", received.length);
}

// ==========================================
// FILTER DONATIONS
// ==========================================

function getFilteredDonations() {
    const search = $("fulfilmentSearch")?.value
        .toLowerCase()
        .trim() || "";

    const centreFilter =
        $("fulfilmentCentreFilter")?.value || "all";

    const filtered = donations.filter(donation => {
        const searchable = [
            donation.id,
            donorLabel(donation),
            itemLabel(donation),
            donation.request_id,
            donation.center_id
        ].join(" ").toLowerCase();

        const matchesSearch = searchable.includes(search);

        const matchesCentre =
            centreFilter === "all" ||
            donation.center_id === centreFilter;

        return matchesSearch && matchesCentre;
    });

    return filtered;
}

// ==========================================
// RENDER TABLE
// ==========================================


function renderFulfilment() {
    const table = $("fulfilmentTableBody");
    if (!table) return;

    const filtered = getFilteredDonations();

    const totalPages = Math.max(
        1,
        Math.ceil(filtered.length / rowsPerPage)
    );

    currentPage = Math.min(currentPage, totalPages);

    const start = (currentPage - 1) * rowsPerPage;

    const pageItems = filtered.slice(
        start,
        start + rowsPerPage
    );

    if (!pageItems.length) {
        table.innerHTML = `
            <tr>
                <td colspan="8">No fulfilment records found.</td>
            </tr>
        `;
    } else {
        table.innerHTML = pageItems.map(donation => {
            const status = getStatus(donation);

            const verification = String(
                donation.verification_status || "pending"
            ).toLowerCase();

            const lastUpdated =
                donation.updated_at ||
                donation.received_at ||
                donation.dispatched_at ||
                donation.verified_at ||
                donation.timestamp;

            return `
                <tr>
                    <!-- Transaction Reference -->
                    <td>
                        <strong>${escapeHTML(donation.id)}</strong>
                    </td>

                    <!-- Donation Item -->
                    <td>${escapeHTML(itemLabel(donation))}</td>

                    <!-- Quantity -->
                    <td>
                        ${Number(donation.quantity_donated) || 0}
                        ${escapeHTML(unitLabel(donation))}
                    </td>

                    <!-- Destination Centre -->
                    <td>${escapeHTML(centreName(donation.center_id))}</td>

                    <!-- Verification -->
                    <td>
                        <span class="donation-status ${escapeHTML(verification)}">
                            ${escapeHTML(
                                verification.charAt(0).toUpperCase() +
                                verification.slice(1)
                            )}
                        </span>
                    </td>

                    <!-- Fulfilment Status -->
                    <td>
                        <span class="donation-status ${escapeHTML(status)}">
                            ${escapeHTML(statusLabel(status))}
                        </span>
                    </td>

                    <!-- Last Updated -->
                    <td>${escapeHTML(formatDate(lastUpdated))}</td>

                    <!-- Action -->
                    <td>
                        <button
                            type="button"
                            class="admin-btn-secondary"
                            data-view-fulfilment="${escapeHTML(donation.id)}">
                            View Details
                        </button>
                    </td>
                </tr>
            `;
        }).join("");
    }

    setText(
        "fulfilmentResultCount",
        `${filtered.length} record${filtered.length === 1 ? "" : "s"}`
    );

    renderPagination(totalPages);
}


// ==========================================
// PAGINATION
// ==========================================

function renderPagination(totalPages) {
    const container = $("fulfilmentPagination");
    if (!container) return;

    container.innerHTML = `
        <button type="button"
            data-page="${currentPage - 1}"
            ${currentPage <= 1 ? "disabled" : ""}>
            Previous
        </button>

        <span>Page ${currentPage} of ${totalPages}</span>

        <button type="button"
            data-page="${currentPage + 1}"
            ${currentPage >= totalPages ? "disabled" : ""}>
            Next
        </button>
    `;
}

// ==========================================
// VIEW FULFILMENT DETAILS
// ==========================================

let selectedDonationId = null;



function openFulfilmentDetails(id) {
    const donation = donations.find(item => item.id === id);
    if (!donation) return;

    selectedDonationId = id;

    const content = $("fulfilmentDetailsContent");
    if (!content) return;

    const status = getStatus(donation);

    const details = [
        ["Transaction Reference", donation.id],
        ["Donor", donorLabel(donation)],
        ["Supply Item", itemLabel(donation)],
        [
            "Quantity",
            `${Number(donation.quantity_donated) || 0} ${unitLabel(donation)}`
        ],
        ["Contribution", formatCurrency(donation.amount_simulated)],
        ["Evacuation Centre", centreName(donation.center_id)],
        ["Supply Request Reference", donation.request_id],
        ["Donation Date", formatDate(donation.timestamp)],
        ["Fulfilment Status", statusLabel(status)],
        ["Dispatched At", formatDate(donation.dispatched_at)],
        ["Dispatched By", donation.dispatched_by_name],
        ["Received At", formatDate(donation.received_at)],
        ["Received By", donation.received_by_name]
    ];

    content.innerHTML = `
        <div style="
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 18px 24px;
            padding: 12px 0 20px;
        ">
            ${details.map(([label, value]) => `
                <div style="line-height: 1.6; min-width: 0;">
                    <strong style="display: block; margin-bottom: 3px;">
                        ${escapeHTML(label)}
                    </strong>
                    <span>${escapeHTML(value || "Not recorded")}</span>
                </div>
            `).join("")}
        </div>
    `;

    showModal($("fulfilmentDetailsModal"));
}



function refreshSelectedDonation() {
    if (!selectedDonationId) return;

    const updated = donations.find(
        item => item.id === selectedDonationId
    );

    if (updated) {
        openFulfilmentDetails(updated.id);
    } else {
        selectedDonationId = null;
        hideModal($("fulfilmentDetailsModal"));
    }
}

// ==========================================
// EVENT LISTENERS
// ==========================================

$("fulfilmentTableBody")?.addEventListener("click", event => {
    const button = event.target.closest("[data-view-fulfilment]");
    if (!button) return;

    openFulfilmentDetails(button.dataset.viewFulfilment);
});

$("fulfilmentSearch")?.addEventListener("input", () => {
    currentPage = 1;
    renderFulfilment();
});

$("fulfilmentCentreFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderFulfilment();
});

$("fulfilmentPagination")?.addEventListener("click", event => {
    const button = event.target.closest("button[data-page]");
    if (!button || button.disabled) return;

    currentPage = Number(button.dataset.page);
    renderFulfilment();
});

$("closeFulfilmentModal")?.addEventListener("click", () => {
    hideModal($("fulfilmentDetailsModal"));
    selectedDonationId = null;
});

$("closeFulfilmentDetailsBtn")?.addEventListener("click", () => {
    hideModal($("fulfilmentDetailsModal"));
    selectedDonationId = null;
});

// ==========================================
// INITIALISE
// ==========================================

async function initialisePage() {
    const admin = await authReady;
    if (!admin) return;

    const sessionStatus = $("sessionStatus");

    if (sessionStatus) {
        sessionStatus.textContent = "Authenticated administrator";
    }

    try {
        await loadCentres();
        listenToDonations();
    } catch (error) {
        console.error("Fulfilment page initialisation error:", error);
        showMessage("Unable to initialise fulfilment tracking.", true);
    }
}

initialisePage();
