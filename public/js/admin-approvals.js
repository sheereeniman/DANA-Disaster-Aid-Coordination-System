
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
    getDocs,
    onSnapshot,
    query,
    where,
    updateDoc,
    writeBatch,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// DANA ADMIN - CENTRE APPROVALS
// ==========================================

const SUBMISSIONS = "centre_submissions";
const CENTRES = "evacuation_center";

let submissions = [];
let selectedSubmission = null;
let unsubscribeSubmissions = null;
let currentPage = 1;
const rowsPerPage = 10;

const tableBody = $("approvalsTableBody");
const reviewModal = $("approvalReviewModal");
const rejectionModal = $("rejectionReasonModal");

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

function statusOf(item) {
    return String(item.status || "pending").toLowerCase();
}

function formatDate(value) {
    if (!value) return "Date unavailable";

    const date = value.toDate
        ? value.toDate()
        : new Date(value);

    return Number.isNaN(date.getTime())
        ? "Date unavailable"
        : date.toLocaleString("en-MY");
}

function sortNewestFirst(items) {
    return [...items].sort((a, b) => {
        const getTime = item =>
            item.created_at?.toMillis?.() ||
            item.created_at?.seconds * 1000 ||
            0;

        return getTime(b) - getTime(a);
    });
}

// ==========================================
// LOAD SUBMISSIONS
// ==========================================

function listenToSubmissions() {
    if (unsubscribeSubmissions) {
        unsubscribeSubmissions();
    }

    unsubscribeSubmissions = onSnapshot(
        collection(db, SUBMISSIONS),
        snapshot => {
            submissions = sortNewestFirst(
                snapshot.docs.map(item => ({
                    id: item.id,
                    ...item.data()
                }))
            );

            renderStatistics();
            renderApprovals();
            renderHistory();
        },
        error => {
            console.error("Approval loading error:", error);

            showMessage(
                "Unable to load centre submissions. Check Firestore permissions.",
                true
            );

            if (tableBody) {
                tableBody.innerHTML = `
                    <tr>
                        <td colspan="6">
                            Unable to load centre submissions.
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
    const pending = submissions.filter(
        item => statusOf(item) === "pending"
    ).length;

    const approved = submissions.filter(
        item => statusOf(item) === "approved"
    ).length;

    const rejected = submissions.filter(
        item => statusOf(item) === "rejected"
    ).length;

    setText("totalSubmissions", submissions.length);
    setText("pendingApprovals", pending);
    setText("approvedSubmissions", approved);
    setText("rejectedSubmissions", rejected);
}

// ==========================================
// FILTERS
// ==========================================

function getFilteredSubmissions() {
    const search = $("approvalSearch")?.value
        .toLowerCase()
        .trim() || "";

    const statusFilter =
        $("approvalStatusFilter")?.value || "all";

    const dateFilter =
        $("approvalDateFilter")?.value || "all";

    const now = new Date();

    return submissions.filter(item => {
        const searchable = [
            item.centre_name,
            item.manager_name,
            item.manager_email,
            item.district
        ].join(" ").toLowerCase();

        const matchesSearch = searchable.includes(search);

        const matchesStatus =
            statusFilter === "all" ||
            statusOf(item) === statusFilter;

        let matchesDate = true;

        if (dateFilter !== "all" && item.created_at) {
            const date = item.created_at.toDate
                ? item.created_at.toDate()
                : new Date(item.created_at);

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

        return matchesSearch && matchesStatus && matchesDate;
    });
}

// ==========================================
// APPROVAL TABLE
// ==========================================

function renderApprovals() {
    if (!tableBody) return;

    const filtered = getFilteredSubmissions();

    const totalPages = Math.max(
        1,
        Math.ceil(filtered.length / rowsPerPage)
    );

    currentPage = Math.min(currentPage, totalPages);

    const start = (currentPage - 1) * rowsPerPage;
    const pageItems = filtered.slice(start, start + rowsPerPage);

    if (!pageItems.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7">No centre submissions found.</td>
            </tr>
        `;
    } else {
        tableBody.innerHTML = pageItems.map(item => {
            const status = statusOf(item);

            return `
        <tr>
            <td>
                <strong>${escapeHTML(item.centre_name || "Unnamed Centre")}</strong>
            </td>

            <td>
                ${escapeHTML(item.address || "Address not provided")}
                <small>${escapeHTML(item.district || "District not provided")}</small>
            </td>

            <td>
                ${escapeHTML(item.manager_name || "Unknown Manager")}
                <small>${escapeHTML(item.manager_email || "Not provided")}</small>
            </td>

            <td>${escapeHTML(formatDate(item.created_at))}</td>

            <td>Not provided</td>

            <td>
                <span class="status-badge ${escapeHTML(status)}">
                    ${escapeHTML(status)}
                </span>
            </td>

            <td>
                <button type="button"
                    class="admin-btn-secondary"
                    data-review="${escapeHTML(item.id)}">
                    Review
                </button>
            </td>
        </tr>
    `;
        }).join("");
    }

    setText(
        "approvalsResultCount",
        `${filtered.length} submission${filtered.length === 1 ? "" : "s"}`
    );

    renderPagination(totalPages);
}

// ==========================================
// PAGINATION
// ==========================================

function renderPagination(totalPages) {
    const container = $("approvalsPagination");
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
// APPROVAL HISTORY
// ==========================================


function renderHistory() {
    const historyBody = $("approvalHistoryBody");
    if (!historyBody) return;

    const reviewed = submissions.filter(item =>
        ["approved", "rejected"].includes(statusOf(item))
    );

    if (!reviewed.length) {
        historyBody.innerHTML = `
            <tr>
                <td colspan="5">No approval history available.</td>
            </tr>
        `;
        return;
    }

    historyBody.innerHTML = reviewed.map(item => `
        <tr>
            <td>${escapeHTML(item.centre_name || "Unnamed Centre")}</td>
            <td>
                <span class="status-badge ${escapeHTML(statusOf(item))}">
                    ${escapeHTML(statusOf(item))}
                </span>
            </td>
            <td>${escapeHTML(item.reviewed_by_name || "Administrator")}</td>
            <td>${escapeHTML(formatDate(item.reviewed_at))}</td>
            <td>${escapeHTML(item.rejection_reason || "—")}</td>
        </tr>
    `).join("");
}


// ==========================================
// REVIEW SUBMISSION
// ==========================================


function openReview(id) {
    const item = submissions.find(
        submission => submission.id === id
    );

    if (!item) return;

    selectedSubmission = item;

    const content = $("approvalDetailsContent");
    if (!content) return;

    const details = [
        ["Centre Name", item.centre_name, false],
        ["Full Address", item.address, true],
        ["District", item.district, false],
        ["Contact Number", item.contact_number, false],
        ["Centre Email", item.email, false],
        ["Estimated Victims", item.proposed_total_victim, false],
        ["Estimated Families", item.proposed_total_family, false],
        ["Proposed Centre Capacity", item.proposed_capacity, false],
        ["Submitted By", item.manager_name, false],
        ["Manager Email", item.manager_email, false],
        ["Submission Date", formatDate(item.created_at), false],
        ["Current Status", statusOf(item), false],
        ["Rejection Reason", item.rejection_reason, true]
    ];

    content.innerHTML = `
        <div style="
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
            gap: 18px;
            padding: 12px 0 20px;
        ">
            ${details.map(([label, value, fullWidth]) => `
                <div style="
                    margin: 0;
                    line-height: 1.6;
                    ${fullWidth ? "grid-column: 1 / -1;" : ""}
                ">
                    <strong>${escapeHTML(label)}</strong>
                    <div>${escapeHTML(value ?? "Not provided")}</div>
                </div>
            `).join("")}
        </div>
    `;

    const pending = statusOf(item) === "pending";

    const approveButton = $("approveApprovalBtn");
    const rejectButton = $("rejectApprovalBtn");

    if (approveButton) approveButton.hidden = !pending;
    if (rejectButton) rejectButton.hidden = !pending;

    showModal(reviewModal);
}


// ==========================================
// ADMIN IDENTITY
// ==========================================

async function getAdminIdentity() {
    const user = auth.currentUser;

    if (!user) {
        throw new Error("Administrator session not found.");
    }

    return {
        uid: user.uid,
        name: user.displayName || user.email || "Administrator"
    };
}

// ==========================================
// APPROVE CENTRE SUBMISSION
// ==========================================

async function approveSubmission() {
    if (!selectedSubmission) return;

    if (statusOf(selectedSubmission) !== "pending") {
        showMessage("This submission has already been reviewed.", true);
        return;
    }

    const capacityValue = selectedSubmission.proposed_capacity;

    const proposedCapacity =
        capacityValue === undefined ||
            capacityValue === null ||
            capacityValue === ""
            ? null
            : Number(capacityValue);

    if (
        proposedCapacity !== null &&
        (!Number.isInteger(proposedCapacity) || proposedCapacity < 1)
    ) {
        showMessage("Proposed centre capacity must be a positive whole number.", true);
        return;
    }

    const button = $("approveApprovalBtn");

    try {
        if (button) {
            button.disabled = true;
            button.textContent = "Approving...";
        }

        const admin = await getAdminIdentity();
        const batch = writeBatch(db);

        const submissionRef = doc(
            db,
            SUBMISSIONS,
            selectedSubmission.id
        );

        const centreRef = doc(collection(db, CENTRES));


        // Create the approved centre using the submitted details.
        const centreData = {
            center_name: selectedSubmission.centre_name || "",
            address: selectedSubmission.address || "",
            district: selectedSubmission.district || "",
            contact: selectedSubmission.contact_number || "",
            email: selectedSubmission.email || "",
            total_victim: Number(selectedSubmission.proposed_total_victim) || 0,
            total_family: Number(selectedSubmission.proposed_total_family) || 0,
            manager_id: selectedSubmission.manager_id || "",
            approval_status: "approved",
            status: "active",
            created_at: serverTimestamp(),
            updated_at: serverTimestamp()
        };

        // Only save capacity when a valid value is provided.
        if (proposedCapacity !== null) {
            centreData.capacity = proposedCapacity;
        }

        batch.set(centreRef, centreData);


        // Record the decision on the original submission.
        batch.update(submissionRef, {
            status: "approved",
            approval_status: "approved",
            approved_centre_id: centreRef.id,
            reviewed_by: admin.uid,
            reviewed_by_name: admin.name,
            reviewed_at: serverTimestamp(),
            updated_at: serverTimestamp()
        });

        await batch.commit();

        showMessage("Centre submission approved successfully.");
        hideModal(reviewModal);
        selectedSubmission = null;

    } catch (error) {
        console.error("Approval error:", error);
        showMessage(
            error.message || "Unable to approve this submission.",
            true
        );
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Approve Centre";
        }
    }
}

// ==========================================
// OPEN REJECTION FORM
// ==========================================

function openRejectionForm() {
    if (!selectedSubmission) return;

    if (statusOf(selectedSubmission) !== "pending") {
        showMessage("This submission has already been reviewed.", true);
        return;
    }

    $("rejectionReason").value = "";
    hideModal(reviewModal);
    showModal(rejectionModal);
}

// ==========================================
// REJECT CENTRE SUBMISSION
// ==========================================

$("rejectionReasonForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!selectedSubmission) return;

    if (statusOf(selectedSubmission) !== "pending") {
        showMessage("This submission has already been reviewed.", true);
        return;
    }

    const reason = $("rejectionReason").value.trim();

    if (!reason) {
        showMessage("Please provide a rejection reason.", true);
        return;
    }

    const button = $("confirmRejectionBtn");

    try {
        if (button) {
            button.disabled = true;
            button.textContent = "Rejecting...";
        }

        const admin = await getAdminIdentity();

        await updateDoc(
            doc(db, SUBMISSIONS, selectedSubmission.id),
            {
                status: "rejected",
                approval_status: "rejected",
                rejection_reason: reason,
                reviewed_by: admin.uid,
                reviewed_by_name: admin.name,
                reviewed_at: serverTimestamp(),
                updated_at: serverTimestamp()
            }
        );

        showMessage("Centre submission rejected successfully.");

        hideModal(rejectionModal);
        selectedSubmission = null;

    } catch (error) {
        console.error("Rejection error:", error);
        showMessage(
            error.message || "Unable to reject this submission.",
            true
        );
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Confirm Rejection";
        }
    }
});

// ==========================================
// EVENT LISTENERS
// ==========================================

tableBody?.addEventListener("click", event => {
    const button = event.target.closest("[data-review]");
    if (!button) return;

    openReview(button.dataset.review);
});

$("approvalSearch")?.addEventListener("input", () => {
    currentPage = 1;
    renderApprovals();
});

$("approvalStatusFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderApprovals();
});

$("approvalDateFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderApprovals();
});

$("approvalsPagination")?.addEventListener("click", event => {
    const button = event.target.closest("button[data-page]");
    if (!button || button.disabled) return;

    currentPage = Number(button.dataset.page);
    renderApprovals();
});

$("closeApprovalModal")?.addEventListener("click", () => {
    hideModal(reviewModal);
});

$("closeApprovalDetailsBtn")?.addEventListener("click", () => {
    hideModal(reviewModal);
});

$("approveApprovalBtn")?.addEventListener(
    "click",
    approveSubmission
);

$("rejectApprovalBtn")?.addEventListener(
    "click",
    openRejectionForm
);

$("closeRejectionModal")?.addEventListener("click", () => {
    hideModal(rejectionModal);
});

$("cancelRejectionBtn")?.addEventListener("click", () => {
    hideModal(rejectionModal);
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

    listenToSubmissions();
}

initialisePage();
