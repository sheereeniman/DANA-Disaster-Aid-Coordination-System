import {
    db,
    $,
    authReady,
    showMessage
} from "./admin-common.js";

import {
    collection,
    doc,
    addDoc,
    updateDoc,
    getDocs,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// DANA ADMIN - EVACUATION CENTRES
// ==========================================

const CENTRES_COLLECTION = "evacuation_center";
const MANAGERS_COLLECTION = "pps_manager";

let centres = [];
let managers = [];
let selectedCentreId = null;
let unsubscribeCentres = null;

const centreForm = $("centreForm");
const centreFormModal = $("centreFormModal");
const centreDetailsModal = $("centreDetailsModal");
const deleteCentreModal = $("deleteCentreModal");

const centresTableBody = $("centresTableBody");

let currentPage = 1;
const rowsPerPage = 10;

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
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

function normaliseStatus(value) {
    return String(value || "pending").toLowerCase().trim();
}

function getManagerName(managerId) {
    const manager = managers.find(item => item.id === managerId);
    return manager?.name || manager?.full_name || "Not assigned";
}

function getCentreStatus(centre) {
    return normaliseStatus(centre.approval_status || centre.status);
}

function getCapacity(centre) {
    const capacity = centre.capacity ?? centre.total_capacity;

    if (capacity === undefined || capacity === null || capacity === "") {
        return "";
    }

    return Number(capacity);
}

function getOccupancy(centre) {
    return Number(centre.total_victim || 0);
}

// ==========================================
// LOAD PPS MANAGERS
// ==========================================

async function loadManagers() {
    try {
        const snapshot = await getDocs(
            collection(db, MANAGERS_COLLECTION)
        );

        managers = snapshot.docs
            .map(item => ({
                id: item.id,
                ...item.data()
            }))
            .filter(manager =>
                manager.role === "pps_manager" &&
                manager.status === "active" &&
                manager.is_verified === true
            );

        const managerSelect = $("centreManager");

        if (!managerSelect) return;

        managerSelect.innerHTML =
            '<option value="">Select a PPS Manager</option>';

        managers.forEach(manager => {
            const option = document.createElement("option");
            option.value = manager.id;
            option.textContent =
                manager.name || manager.full_name || manager.email || manager.id;

            managerSelect.appendChild(option);
        });

    } catch (error) {
        console.error("Unable to load PPS managers:", error);
        showMessage("Unable to load PPS Manager accounts.", true);
    }
}

// ==========================================
// LOAD CENTRES FROM FIRESTORE
// ==========================================

function listenToCentres() {
    if (unsubscribeCentres) unsubscribeCentres();

    unsubscribeCentres = onSnapshot(
        collection(db, CENTRES_COLLECTION),
        snapshot => {
            centres = snapshot.docs.map(item => ({
                id: item.id,
                ...item.data()
            }));

            renderStatistics();
            renderCentres();
        },
        error => {
            console.error("Centre loading error:", error);
            showMessage(
                "Unable to load evacuation centres. Check Firestore permissions.",
                true
            );

            if (centresTableBody) {
                centresTableBody.innerHTML = `
                    <tr>
                        <td colspan="7">Unable to load centre records.</td>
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
    const total = centres.length;

    const approved = centres.filter(centre =>
        getCentreStatus(centre) === "approved"
    ).length;

    const pending = centres.filter(centre =>
        getCentreStatus(centre) === "pending"
    ).length;

    const evacuees = centres.reduce(
        (sum, centre) => sum + getOccupancy(centre),
        0
    );

    setText("totalCentres", total);
    setText("approvedCentres", approved);
    setText("pendingCentres", pending);
    setText("totalCentreEvacuees", evacuees.toLocaleString());
}

// ==========================================
// RENDER CENTRE TABLE
// ==========================================

function renderCentres() {
    if (!centresTableBody) return;

    const searchTerm =
        $("centreSearch")?.value.toLowerCase().trim() || "";

    const statusFilter =
        $("centreStatusFilter")?.value || "all";

    const capacityFilter =
        $("centreCapacityFilter")?.value || "all";

    let filtered = centres.filter(centre => {
        const name = String(centre.center_name || "").toLowerCase();
        const location = String(centre.district || "").toLowerCase();

        const matchesSearch =
            name.includes(searchTerm) ||
            location.includes(searchTerm);

        const status = getCentreStatus(centre);

        const matchesStatus =
            statusFilter === "all" || status === statusFilter;

        const capacity = getCapacity(centre);
        const occupancy = getOccupancy(centre);

        let matchesCapacity = true;

        if (capacityFilter === "available") {
            matchesCapacity = capacity === 0 || occupancy < capacity;
        } else if (capacityFilter === "full") {
            matchesCapacity = capacity > 0 && occupancy >= capacity;
        }

        return matchesSearch && matchesStatus && matchesCapacity;
    });

    const totalPages = Math.max(
        1,
        Math.ceil(filtered.length / rowsPerPage)
    );

    currentPage = Math.min(currentPage, totalPages);

    const start = (currentPage - 1) * rowsPerPage;
    const pageItems = filtered.slice(start, start + rowsPerPage);

    if (!pageItems.length) {
        centresTableBody.innerHTML = `
            <tr>
                <td colspan="7">No evacuation centres found.</td>
            </tr>
        `;
    } else {
        centresTableBody.innerHTML = pageItems.map(centre => {
            const status = getCentreStatus(centre);
            const capacity = getCapacity(centre);
            const occupancy = getOccupancy(centre);

            return `
                <tr>
                    <td>${escapeHTML(centre.center_name || "Unnamed Centre")}</td>
                    <td>${escapeHTML(centre.district || "Not provided")}</td>
                    <td>${capacity || "Not recorded"}</td>
                    <td>${occupancy}</td>
                    <td>${escapeHTML(getManagerName(centre.manager_id))}</td>
                    <td>
                        <span class="admin-status ${escapeHTML(status)}">
                            ${escapeHTML(status)}
                        </span>
                    </td>
                    <td>
                        <button type="button"
                            class="admin-btn-secondary"
                            data-action="view"
                            data-id="${escapeHTML(centre.id)}">
                            View
                        </button>
                        <button type="button"
                            class="admin-btn-secondary"
                            data-action="edit"
                            data-id="${escapeHTML(centre.id)}">
                            Edit
                        </button>
${(() => {
                    const approvalStatus = getCentreStatus(centre);
                    const operationalStatus = String(centre.status || "inactive").toLowerCase();

                    if (approvalStatus !== "approved") {
                        return `<button type="button"
            class="admin-btn-secondary"
            disabled>
            Awaiting Approval
        </button>`;
                    }

                    if (operationalStatus === "inactive") {
                        return `<button type="button"
            class="admin-btn-primary"
            data-action="activate"
            data-id="${escapeHTML(centre.id)}">
            Activate
        </button>`;
                    }

                    return `<button type="button"
        class="admin-btn-danger"
        data-action="deactivate"
        data-id="${escapeHTML(centre.id)}">
        Deactivate
    </button>`;
                })()}

                    </td>
                </tr>
            `;
        }).join("");
    }

    setText(
        "centresResultCount",
        `${filtered.length} centre${filtered.length === 1 ? "" : "s"}`
    );

    renderPagination(totalPages);
}

// ==========================================
// PAGINATION
// ==========================================

function renderPagination(totalPages) {
    const container = $("centresPagination");
    if (!container) return;

    container.innerHTML = `
        <button type="button" data-page="${currentPage - 1}"
            ${currentPage <= 1 ? "disabled" : ""}>
            Previous
        </button>
        <span>Page ${currentPage} of ${totalPages}</span>
        <button type="button" data-page="${currentPage + 1}"
            ${currentPage >= totalPages ? "disabled" : ""}>
            Next
        </button>
    `;
}

// ==========================================
// OPEN ADD CENTRE FORM
// ==========================================

function openAddCentreForm() {
    if (!centreForm) return;

    centreForm.reset();

    $("centreDocumentId").value = "";
    $("centreApprovalStatus").value = "pending";

    setText("centreModalTitle", "Add Evacuation Centre");

    showModal(centreFormModal);
}

// ==========================================
// OPEN EDIT CENTRE FORM
// ==========================================
function openEditCentreForm(id) {
    const centre = centres.find(item => item.id === id);
    if (!centre || !centreForm) return;

    $("centreDocumentId").value = centre.id;
    $("centreName").value = centre.center_name || "";
    $("centreLocation").value = centre.district || "";
    $("centreCapacity").value = getCapacity(centre);
    $("centreManager").value = centre.manager_id || "";
    $("centreApprovalStatus").value = getCentreStatus(centre);
    $("centreContact").value = centre.contact || "";

    setText("centreModalTitle", "Edit Evacuation Centre");

    showModal(centreFormModal);
}

// ==========================================
// SAVE CENTRE
// ==========================================

if (centreForm) {
    centreForm.addEventListener("submit", async event => {
        event.preventDefault();

        const saveButton = centreForm.querySelector(
            'button[type="submit"]'
        );

        const id = $("centreDocumentId").value.trim();
        const name = $("centreName").value.trim();
        const location = $("centreLocation").value.trim();
        const capacityValue = $("centreCapacity").value.trim();
        const capacity = capacityValue === "" ? null : Number(capacityValue); const managerId = $("centreManager").value;
        const approvalStatus = $("centreApprovalStatus").value;
        const contact = $("centreContact").value.trim();

        if (!name || !location) {
            showMessage("Please enter the centre name and location.", true);
            return;
        }

        if (
            capacity !== null &&
            (!Number.isInteger(capacity) || capacity < 1)
        ) {
            showMessage("Capacity must be a positive whole number.", true);
            return;
        }
        const selectedManager = managers.find(
            manager => manager.id === managerId
        );

        const centreData = {
            center_name: name,
            district: location,
            manager_id: managerId || "",
            contact,
            approval_status: approvalStatus,
            updated_at: serverTimestamp()
        };

        if (capacity !== null) {
            centreData.capacity = capacity;
        }

        centreData.manager_name = selectedManager
            ? (selectedManager.name || selectedManager.full_name || "")
            : "";

        try {
            if (saveButton) {
                saveButton.disabled = true;
                saveButton.textContent = "Saving...";
            }

            if (id) {
                await updateDoc(
                    doc(db, CENTRES_COLLECTION, id),
                    centreData
                );

                showMessage("Evacuation centre updated successfully.");
            } else {
                centreData.total_victim = 0;
                centreData.total_family = 0;
                centreData.status = approvalStatus === "approved"
                    ? "active"
                    : "inactive";
                centreData.created_at = serverTimestamp();

                await addDoc(
                    collection(db, CENTRES_COLLECTION),
                    centreData
                );

                showMessage("New evacuation centre added successfully.");
            }

            hideModal(centreFormModal);
            centreForm.reset();

        } catch (error) {
            console.error("Unable to save centre:", error);
            showMessage(
                "Unable to save centre information. Check Firestore permissions.",
                true
            );
        } finally {
            if (saveButton) {
                saveButton.disabled = false;
                saveButton.textContent = "Save Centre";
            }
        }
    });
}

// ==========================================
// VIEW CENTRE DETAILS
// ==========================================


function viewCentreDetails(id) {
    const centre = centres.find(item => item.id === id);
    if (!centre) return;

    const content = $("centreDetailsContent");
    if (!content) return;

    const details = [
        ["Centre Name", centre.center_name || "Not provided"],
        ["Location", centre.district || "Not provided"],
        ["Capacity", getCapacity(centre) || "Not recorded"],
        ["Current Evacuees", getOccupancy(centre)],
        ["Families", Number(centre.total_family) || 0],
        ["Assigned Manager", getManagerName(centre.manager_id)],
        ["Contact", centre.contact || "Not provided"],
        ["Approval Status", centre.approval_status || getCentreStatus(centre)],
        ["Operational Status", centre.status || "Not recorded"]
    ];

    content.innerHTML = `
        <div style="
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
            gap: 14px;
            padding: 12px 0;
        ">
            ${details.map(([label, value]) => `
                <p style="margin: 0; line-height: 1.6;">
                    <strong>${escapeHTML(label)}</strong><br>
                    ${escapeHTML(value)}
                </p>
            `).join("")}
        </div>
    `;

    showModal(centreDetailsModal);
}


// ==========================================
// DEACTIVATE CENTRE
// ==========================================

function requestDeactivateCentre(id) {
    const centre = centres.find(item => item.id === id);
    if (!centre) return;

    selectedCentreId = id;

    setText(
        "deleteCentreMessage",
        `Are you sure you want to deactivate ${centre.center_name || "this centre"}?`
    );

    showModal(deleteCentreModal);
}

async function confirmDeactivateCentre() {
    if (!selectedCentreId) return;

    const button = $("confirmDeleteCentre");

    try {
        if (button) {
            button.disabled = true;
            button.textContent = "Updating...";
        }

        await updateDoc(
            doc(db, CENTRES_COLLECTION, selectedCentreId),
            {
                status: "inactive",
                updated_at: serverTimestamp()
            }
        );

        showMessage("Centre deactivated successfully.");
        hideModal(deleteCentreModal);
        selectedCentreId = null;

        window.location.reload();

    } catch (error) {
        console.error("Centre deactivation failed:", error);
        showMessage("Unable to deactivate this centre.", true);
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Confirm";
        }
    }
}

async function confirmActivateCentre(id) {
    try {
        const centre = centres.find(item => item.id === id);

        if (!centre) {
            showMessage("Centre record not found.", true);
            return;
        }

        if (normaliseStatus(centre.approval_status) !== "approved") {
            showMessage("Only approved centres can be activated.", true);
            return;
        }

        await updateDoc(
            doc(db, CENTRES_COLLECTION, id),
            {
                status: "active",
                updated_at: serverTimestamp()
            }
        );

        showMessage("Centre activated successfully.");
        window.location.reload();

    } catch (error) {
        console.error("Centre activation failed:", error);
        showMessage("Unable to activate this centre.", true);
    }
}

// ==========================================
// EVENT LISTENERS
// ==========================================

$("addCentreBtn")?.addEventListener("click", openAddCentreForm);

$("closeCentreModal")?.addEventListener("click", () => {
    hideModal(centreFormModal);
});

$("cancelCentreForm")?.addEventListener("click", () => {
    hideModal(centreFormModal);
});

$("closeCentreDetails")?.addEventListener("click", () => {
    hideModal(centreDetailsModal);
});

$("closeCentreDetailsBtn")?.addEventListener("click", () => {
    hideModal(centreDetailsModal);
});

$("cancelDeleteCentre")?.addEventListener("click", () => {
    hideModal(deleteCentreModal);
    selectedCentreId = null;
});

$("confirmDeleteCentre")?.addEventListener(
    "click",
    confirmDeactivateCentre
);

centresTableBody?.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const id = button.dataset.id;

    if (button.dataset.action === "view") {
        viewCentreDetails(id);
    }

    if (button.dataset.action === "edit") {
        openEditCentreForm(id);
    }

    if (button.dataset.action === "deactivate") {
        requestDeactivateCentre(id);
    }

    if (button.dataset.action === "activate") {
        confirmActivateCentre(id);
    }
});

$("centreSearch")?.addEventListener("input", () => {
    currentPage = 1;
    renderCentres();
});

$("centreStatusFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderCentres();
});

$("centreCapacityFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderCentres();
});

$("centresPagination")?.addEventListener("click", event => {
    const button = event.target.closest("button[data-page]");
    if (!button || button.disabled) return;

    currentPage = Number(button.dataset.page);
    renderCentres();
});

// ==========================================
// INITIALISE PAGE
// ==========================================

async function initialisePage() {
    const admin = await authReady;

    if (!admin) return;

    const sessionStatus = $("sessionStatus");

    if (sessionStatus) {
        sessionStatus.textContent = "Authenticated administrator";
    }

    await loadManagers();
    listenToCentres();
}

initialisePage();
