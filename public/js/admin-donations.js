import {
    auth,
    db,
    $,
    authReady,
    showMessage
} from "./admin-common.js";

import {
    collection,
    doc,
    onSnapshot,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// DANA ADMIN - DONATION OVERVIEW
// ==========================================

const DONATIONS_COLLECTION = "donation_ledger";
const CENTRES_COLLECTION = "evacuation_center";

let centresById = {};
let unsubscribeCentres = null;
let donations = [];
let selectedDonationId = null;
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

function verificationStatus(donation) {
    return String(
        donation.verification_status || "pending"
    ).toLowerCase();
}

function fulfilmentStatus(donation) {
    return String(
        donation.fulfillment_status || "funded"
    ).toLowerCase();
}

function donorName(donation) {
    return donation.public_donor_name ||
        donation.donor_name ||
        "Unknown Donor";
}

function donationItem(donation) {
    return donation.item_name ||
        donation.supply_name ||
        donation.category ||
        "Supply donation";
}

function donationUnit(donation) {
    return donation.unit ||
        donation.quantity_unit ||
        "units";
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

function formatDate(value) {
    if (!value) return "Date unavailable";

    const date = value.toDate
        ? value.toDate()
        : new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleString("en-MY");
}

function sortNewestFirst(items) {
    return [...items].sort((a, b) => {
        const getTime = item =>
            item.timestamp?.toMillis?.() ||
            item.timestamp?.seconds * 1000 ||
            0;

        return getTime(b) - getTime(a);
    });
}

function listenToCentres() {
    if (unsubscribeCentres) {
        unsubscribeCentres();
    }

    unsubscribeCentres = onSnapshot(
        collection(db, CENTRES_COLLECTION),
        snapshot => {
            centresById = {};

            snapshot.docs.forEach(item => {
                const centre = item.data();

                centresById[item.id] =
                    centre.center_name ||
                    centre.centre_name ||
                    centre.name ||
                    "Unnamed Centre";
            });

            renderDonations();
        },
        error => {
            console.error("Centre lookup error:", error);
        }
    );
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
        snapshot => {
            donations = sortNewestFirst(
                snapshot.docs.map(item => ({
                    id: item.id,
                    ...item.data()
                }))
            );

            renderStatistics();
            renderDonations();
            refreshSelectedDonation();
        },
        error => {
            console.error("Donation loading error:", error);

            showMessage(
                "Unable to load donation records. Check Firestore read permissions.",
                true
            );

            const table = $("donationsTableBody");

            if (table) {
                table.innerHTML = `
                    <tr>
                        <td colspan="6">
                            Unable to load donation records.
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
    const verified = donations.filter(
        item => verificationStatus(item) === "verified"
    );

    const pending = donations.filter(
        item => verificationStatus(item) !== "verified"
    );

    const totalValue = donations.reduce(
        (sum, item) => sum + (Number(item.amount_simulated) || 0),
        0
    );

    setText("totalDonations", donations.length);
    setText("verifiedDonations", verified.length);
    setText("pendingDonations", pending.length);
    setText("totalDonationValue", formatCurrency(totalValue));
}

// ==========================================
// FILTER DONATIONS
// ==========================================

function getFilteredDonations() {
    const search = $("donationSearch")?.value
        .toLowerCase()
        .trim() || "";

    const statusFilter =
        $("donationStatusFilter")?.value || "all";

    const typeFilter =
        $("donationTypeFilter")?.value || "all";

    const dateFilter =
        $("donationDateFilter")?.value || "all";

    const now = new Date();

    return donations.filter(donation => {
        const searchable = [
            donation.id,
            donorName(donation),
            donationItem(donation),
            donation.center_id,
            donation.request_id
        ].join(" ").toLowerCase();

        const matchesSearch = searchable.includes(search);

        const status = verificationStatus(donation);

        const matchesStatus =
            statusFilter === "all" ||
            status === statusFilter;

        const type = String(
            donation.donation_type ||
            donation.category ||
            "goods"
        ).toLowerCase();

        const matchesType =
            typeFilter === "all" ||
            type === typeFilter;

        let matchesDate = true;

        if (dateFilter !== "all" && donation.timestamp) {
            const date = donation.timestamp.toDate
                ? donation.timestamp.toDate()
                : new Date(donation.timestamp);

            if (!Number.isNaN(date.getTime())) {
                const difference =
                    (now - date) / (1000 * 60 * 60 * 24);

                if (dateFilter === "today") {
                    matchesDate =
                        date.toDateString() === now.toDateString();
                } else if (dateFilter === "7days") {
                    matchesDate = difference <= 7;
                } else if (dateFilter === "30days") {
                    matchesDate = difference <= 30;
                }
            }
        }

        return (
            matchesSearch &&
            matchesStatus &&
            matchesType &&
            matchesDate
        );
    });
}

// ==========================================
// RENDER DONATION TABLE
// ==========================================


function renderDonations() {
    const table = $("donationsTableBody");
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
                <td colspan="8">No donation records found.</td>
            </tr>
        `;
    } else {
        table.innerHTML = pageItems.map(donation => {
            const status = verificationStatus(donation);

            const donationType = String(
                donation.donation_type ||
                donation.category ||
                "Supply donation"
            );

            const centre = donation.center_name ||
                donation.centre_name ||
                centresById[donation.center_id] ||
                "Not recorded";

            return `
                <tr>
                    <td>
                        <strong>${escapeHTML(donation.id)}</strong>
                    </td>

                    <td>${escapeHTML(donorName(donation))}</td>

                    <td>${escapeHTML(donationType)}</td>

                    <td>${escapeHTML(
                formatCurrency(donation.amount_simulated)
            )}</td>

                    <td>${escapeHTML(centre)}</td>

                    <td>${escapeHTML(formatDate(donation.timestamp))}</td>

                    <td>
                        <span class="donation-status ${escapeHTML(status)}">
                            ${escapeHTML(status.charAt(0).toUpperCase() + status.slice(1))}
                        </span>
                    </td>

                    <td>
                        <button
                            type="button"
                            class="admin-btn-secondary"
                            data-view-donation="${escapeHTML(donation.id)}">
                            View Details
                        </button>
                    </td>
                </tr>
            `;
        }).join("");
    }

    setText(
        "donationsResultCount",
        `${filtered.length} donation${filtered.length === 1 ? "" : "s"}`
    );

    renderPagination(totalPages);
}


// ==========================================
// PAGINATION
// ==========================================

function renderPagination(totalPages) {
    const container = $("donationsPagination");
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
// DONATION DETAILS
// ==========================================


function openDonationDetails(id) {
    const donation = donations.find(item => item.id === id);
    if (!donation) return;

    selectedDonationId = id;

    const content = $("donationDetailsContent");
    if (!content) return;

    const details = [
        ["Transaction Reference", donation.id],
        ["Donor", donorName(donation)],
        ["Supply Item", donationItem(donation)],
        [
            "Quantity",
            `${Number(donation.quantity_donated) || 0} ${donationUnit(donation)}`
        ],
        ["Simulated Contribution", formatCurrency(donation.amount_simulated)],
        ["Donation Date", formatDate(donation.timestamp)],
        ["Verification", verificationStatus(donation)],
        ["Fulfilment", fulfilmentStatus(donation)],
        ["Centre Reference", donation.center_id],
        ["Supply Request Reference", donation.request_id],
        ["Donor Account Reference", donation.donor_uid]
    ];

    if (donation.verified_at) {
        details.push(["Verified At", formatDate(donation.verified_at)]);
    }

    if (donation.verified_by_name) {
        details.push(["Verified By", donation.verified_by_name]);
    }

    content.innerHTML = `
        <div style="
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
            gap: 18px;
            padding: 12px 0 20px;
        ">
            ${details.map(([label, value]) => `
                <div style="margin: 0; line-height: 1.6;">
                    <strong>${escapeHTML(label)}</strong>
                    <div>${escapeHTML(value || "Not provided")}</div>
                </div>
            `).join("")}
        </div>
    `;

    showModal($("donationDetailsModal"));
}


function refreshSelectedDonation() {
    if (!selectedDonationId) return;

    const updated = donations.find(
        item => item.id === selectedDonationId
    );

    if (updated) {
        openDonationDetails(updated.id);
    } else {
        selectedDonationId = null;
        hideModal($("donationDetailsModal"));
    }
}


// ==========================================
// EVENT LISTENERS
// ==========================================

$("donationsTableBody")?.addEventListener("click", event => {
    const button = event.target.closest("[data-view-donation]");
    if (!button) return;

    openDonationDetails(button.dataset.viewDonation);
});

$("donationSearch")?.addEventListener("input", () => {
    currentPage = 1;
    renderDonations();
});

$("donationStatusFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderDonations();
});

$("donationTypeFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderDonations();
});

$("donationDateFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderDonations();
});

$("donationsPagination")?.addEventListener("click", event => {
    const button = event.target.closest("button[data-page]");
    if (!button || button.disabled) return;

    currentPage = Number(button.dataset.page);
    renderDonations();
});

$("closeDonationDetails")?.addEventListener("click", () => {
    hideModal($("donationDetailsModal"));
    selectedDonationId = null;
});

$("closeDonationDetailsBtn")?.addEventListener("click", () => {
    hideModal($("donationDetailsModal"));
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

    listenToCentres();
    listenToDonations();
}

initialisePage();
