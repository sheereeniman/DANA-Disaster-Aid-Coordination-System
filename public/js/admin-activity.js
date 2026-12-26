
import {
    db,
    $,
    authReady,
    showMessage
} from "./admin-common.js";

import {
    collection,
    getDocs
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// DANA ADMIN - SYSTEM ACTIVITY
// Read-only timeline from existing records
// ==========================================

const COLLECTIONS = {
    centres: "evacuation_center",
    managers: "pps_manager",
    donations: "donation_ledger"
};

let activities = [];
let currentPage = 1;
const rowsPerPage = 10;
let selectedActivity = null;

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

function toDate(value) {
    if (!value) return null;

    const date = typeof value.toDate === "function"
        ? value.toDate()
        : new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
    const date = toDate(value);
    if (!date) return "Not recorded";

    return date.toLocaleString("en-MY", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function createActivity({
    id,
    category,
    action,
    description,
    actor,
    actorRole,
    timestamp,
    reference
}) {
    const date = toDate(timestamp);
    if (!date) return null;

    return {
        id,
        category,
        action,
        description,
        actor: actor || "Not recorded",
        actorRole: actorRole || "User",
        timestamp: date,
        reference: reference || "—"
    };
}

// ==========================================
// FETCH COLLECTIONS
// ==========================================

async function fetchCollection(name) {
    const snapshot = await getDocs(
        collection(db, name)
    );

    return snapshot.docs.map(document => ({
        id: document.id,
        ...document.data()
    }));
}

// ==========================================
// BUILD CENTRE ACTIVITIES
// ==========================================

function buildCentreActivities(records) {
    const result = [];

    records.forEach(centre => {
        const name = centre.center_name || "Unnamed Centre";

        const created = createActivity({
            id: `centre-created-${centre.id}`,
            category: "centre",
            action: "Centre Record Created",
            description: `${name} was registered in the DANA system.`,
            actor: centre.created_by_name || "Not recorded",
            timestamp: centre.created_at,
            reference: centre.id
        });

        const updated = createActivity({
            id: `centre-updated-${centre.id}`,
            category: "centre",
            action: "Centre Record Updated",
            description: `${name} has a recorded update.`,
            actor: centre.updated_by_name || "Not recorded",
            timestamp: centre.updated_at,
            reference: centre.id
        });

        if (created) result.push(created);
        if (updated) result.push(updated);
    });

    return result;
}

// ==========================================
// BUILD MANAGER ACTIVITIES
// ==========================================

function buildManagerActivities(records) {
    const result = [];

    records.forEach(manager => {
        const name = manager.name || manager.email || "PPS Manager";

        const created = createActivity({
            id: `manager-created-${manager.id}`,
            category: "admin",
            action: "Manager Profile Created",
            description: `A manager profile for ${name} was registered.`,
            actor: manager.created_by_name || "Not recorded",
            timestamp: manager.created_at,
            reference: manager.id
        });

        const updated = createActivity({
            id: `manager-updated-${manager.id}`,
            category: "admin",
            action: "Manager Profile Updated",
            description: `The manager profile for ${name} has a recorded update.`,
            actor: manager.updated_by_name || "Not recorded",
            timestamp: manager.updated_at,
            reference: manager.id
        });

        if (created) result.push(created);
        if (updated) result.push(updated);
    });

    return result;
}

// ==========================================
// BUILD DONATION ACTIVITIES
// ==========================================

function buildDonationActivities(records) {
    const result = [];

    records.forEach(donation => {
        const reference = donation.id;
        const donor = donation.is_anonymous === true
            ? "Anonymous Donor"
            : donation.public_donor_name ||
            donation.donor_name ||
            "Donor";

        const funded = createActivity({
            id: `donation-created-${reference}`,
            category: "donation",
            action: "Donation Recorded",
            description: `${donor} recorded a donation of ${Number(donation.quantity_donated) || 0} units.`,
            actor: donor,
            actorRole: "Donor",
            timestamp: donation.timestamp,
            reference
        });

        const verified = createActivity({
            id: `donation-verified-${reference}`,
            category: "donation",
            action: "Donation Verified",
            description: `The donation from ${donor} was verified.`,
            actor: donation.verified_by_name || "Not recorded",
            actorRole: "PPS Manager",
            timestamp: donation.verified_at,
            reference
        });

        const dispatched = createActivity({
            id: `donation-dispatched-${reference}`,
            category: "donation",
            action: "Goods Dispatched",
            description: `Goods from donation ${reference} were marked as dispatched.`,
            actor: donation.dispatched_by_name || "Not recorded",
            actorRole: "PPS Manager",
            timestamp: donation.dispatched_at,
            reference
        });

        const received = createActivity({
            id: `donation-received-${reference}`,
            category: "donation",
            action: "Goods Received",
            description: `Receipt of goods from donation ${reference} was confirmed.`,
            actor: donation.received_by_name || "Not recorded",
            actorRole: "PPS Manager",
            timestamp: donation.received_at,
            reference
        });

        [funded, verified, dispatched, received].forEach(item => {
            if (item) result.push(item);
        });
    });

    return result;
}

// ==========================================
// LOAD SYSTEM ACTIVITY
// ==========================================

async function loadActivities() {
    try {
        const [
            centreRecords,
            managerRecords,
            donationRecords
        ] = await Promise.all([
            fetchCollection(COLLECTIONS.centres),
            fetchCollection(COLLECTIONS.managers),
            fetchCollection(COLLECTIONS.donations)
        ]);

        activities = [
            ...buildCentreActivities(centreRecords),
            ...buildManagerActivities(managerRecords),
            ...buildDonationActivities(donationRecords)
        ].sort((a, b) =>
            b.timestamp.getTime() - a.timestamp.getTime()
        );

        renderStatistics();
        renderActivities();

    } catch (error) {
        console.error("Activity loading error:", error);

        showMessage(
            "Unable to load system activity. Check Firestore read permissions.",
            true
        );

        const table = $("activityTableBody");

        if (table) {
            table.innerHTML = `
                <tr>
                    <td colspan="5">
                        Unable to load activity records.
                    </td>
                </tr>
            `;
        }
    }
}

// ==========================================
// STATISTICS
// ==========================================

function renderStatistics() {
    setText("totalActivities", activities.length);

    setText(
        "adminActivities",
        activities.filter(item => item.category === "admin").length
    );

    setText(
        "centreActivities",
        activities.filter(item => item.category === "centre").length
    );

    setText(
        "donationActivities",
        activities.filter(item => item.category === "donation").length
    );
}

// ==========================================
// FILTER ACTIVITIES
// ==========================================

function getFilteredActivities() {
    const search = $("activitySearch")?.value
        .toLowerCase()
        .trim() || "";

    const category =
        $("activityCategoryFilter")?.value || "all";

    const dateFilter =
        $("activityDateFilter")?.value || "all";

    const now = new Date();

    return activities.filter(activity => {
        const searchable = [
            activity.action,
            activity.description,
            activity.actor,
            activity.reference
        ].join(" ").toLowerCase();

        const matchesSearch = searchable.includes(search);

        const matchesCategory =
            category === "all" ||
            activity.category === category;

        let matchesDate = true;

        if (dateFilter === "today") {
            matchesDate =
                activity.timestamp.toDateString() === now.toDateString();

        } else if (dateFilter === "week") {
            const startOfWeek = new Date(now);
            startOfWeek.setDate(now.getDate() - 7);
            startOfWeek.setHours(0, 0, 0, 0);

            matchesDate = activity.timestamp >= startOfWeek;

        } else if (dateFilter === "month") {
            matchesDate =
                activity.timestamp.getMonth() === now.getMonth() &&
                activity.timestamp.getFullYear() === now.getFullYear();
        }

        return matchesSearch &&
            matchesCategory &&
            matchesDate;
    });
}

// ==========================================
// RENDER ACTIVITY TABLE
// ==========================================


function renderActivities() {
    const table = $("activityTableBody");
    if (!table) return;

    const filtered = getFilteredActivities();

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
                <td colspan="7">No activity records found.</td>
            </tr>
        `;
    } else {
        table.innerHTML = pageItems.map(activity => {
            const category = String(activity.category || "other")
                .toLowerCase();

            const categoryMap = {
                admin: "Administration",
                centre: "Centre Management",
                manager: "PPS Manager",
                donation: "Donation",
                fulfilment: "Fulfilment",
                approval: "Centre Approval"
            };

            return `
                <tr>
                    <td>${escapeHTML(formatDate(activity.timestamp))}</td>

                    <td>${escapeHTML(activity.actor)}</td>

                    <td>${escapeHTML(activity.actorRole || "User")}</td>

                    <td>
                        <strong>${escapeHTML(activity.action)}</strong>
                    </td>

                    <td>
                        <span class="status-badge ${escapeHTML(category)}">
                            ${escapeHTML(categoryMap[category] || "Other")}
                        </span>
                    </td>

                    <td>${escapeHTML(activity.description)}</td>

                    <td>
                        <button
                            type="button"
                            class="admin-btn-secondary"
                            data-view-activity="${escapeHTML(activity.id)}">
                            View Details
                        </button>
                    </td>
                </tr>
            `;
        }).join("");
    }

    setText(
        "activityResultCount",
        `${filtered.length} record${filtered.length === 1 ? "" : "s"}`
    );

    renderPagination(totalPages);
}


// ==========================================
// PAGINATION
// ==========================================

function renderPagination(totalPages) {
    const container = $("activityPagination");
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
// ACTIVITY DETAILS MODAL
// ==========================================


function openActivityDetails(id) {
    const activity = activities.find(item => item.id === id);
    if (!activity) return;

    selectedActivity = activity;

    const content = $("activityDetailsContent");
    if (!content) return;

    const details = [
        ["Activity", activity.action || "Not recorded"],
        ["Category", (activity.category || "Other").toUpperCase()],
        ["Performed By", activity.actor || "Not recorded"],
        ["Date & Time", formatDate(activity.timestamp)],
        ["Record Reference", activity.reference || "Not recorded"]
    ];

    content.innerHTML = `
        <div style="
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
            gap: 14px;
            padding: 12px 0 20px;
        ">
            ${details.map(([label, value]) => `
                <p style="margin: 0; line-height: 1.6;">
                    <strong>${escapeHTML(label)}</strong><br>
                    ${escapeHTML(String(value))}
                </p>
            `).join("")}

            <p style="grid-column: 1 / -1; margin: 0; line-height: 1.6;">
                <strong>Description</strong><br>
                ${escapeHTML(activity.description || "No description provided.")}
            </p>
        </div>
    `;

    const modal = $("activityDetailsModal");
    if (modal) modal.hidden = false;
}


// ==========================================
// EVENT LISTENERS
// ==========================================

$("activitySearch")?.addEventListener("input", () => {
    currentPage = 1;
    renderActivities();
});

$("activityCategoryFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderActivities();
});

$("activityDateFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderActivities();
});

$("activityTableBody")?.addEventListener("click", event => {
    const button = event.target.closest("[data-view-activity]");
    if (!button) return;

    openActivityDetails(button.dataset.viewActivity);
});

$("activityPagination")?.addEventListener("click", event => {
    const button = event.target.closest("button[data-page]");
    if (!button || button.disabled) return;

    currentPage = Number(button.dataset.page);
    renderActivities();
});

$("closeActivityModal")?.addEventListener("click", () => {
    const modal = $("activityDetailsModal");
    if (modal) modal.hidden = true;

    selectedActivity = null;
});

$("closeActivityDetailsBtn")?.addEventListener("click", () => {
    const modal = $("activityDetailsModal");
    if (modal) modal.hidden = true;

    selectedActivity = null;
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

    await loadActivities();
}

initialisePage();
