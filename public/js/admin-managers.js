import {
    db,
    $,
    authReady,
    showMessage
} from "./admin-common.js";

import {
    collection,
    doc,
    getDocs,
    updateDoc,
    onSnapshot,
    serverTimestamp,
    writeBatch
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

import {
    getApp,
    initializeApp,
    deleteApp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";

import {
    getAuth,
    createUserWithEmailAndPassword,
    updateProfile,
    deleteUser,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";


// ==========================================
// DANA ADMIN - PPS MANAGERS
// ==========================================

const MANAGERS_COLLECTION = "pps_manager";
const CENTRES_COLLECTION = "evacuation_center";
const SECONDARY_APP_NAME = "DANA-Manager-Creation";

async function createManagerAuthAccount(email, password, name) {
    const primaryApp = getApp();

    const secondaryApp = initializeApp(
        primaryApp.options,
        `${SECONDARY_APP_NAME}-${Date.now()}`
    );

    const secondaryAuth = getAuth(secondaryApp);
    let newUser = null;

    try {
        const credential = await createUserWithEmailAndPassword(
            secondaryAuth,
            email.trim().toLowerCase(),
            password
        );

        newUser = credential.user;

        await updateProfile(newUser, {
            displayName: name.trim()
        });

        return {
            uid: newUser.uid,
            auth: secondaryAuth,
            app: secondaryApp,
            user: newUser
        };

    } catch (error) {
        if (newUser) {
            await deleteUser(newUser).catch(cleanupError => {
                console.error("Authentication cleanup failed:", cleanupError);
            });
        }

        await signOut(secondaryAuth).catch(() => { });
        await deleteApp(secondaryApp).catch(() => { });

        throw error;
    }
}

let managers = [];
let centres = [];
let currentAdmin = null;
let selectedManagerId = null;
let pendingStatus = null;
let unsubscribeManagers = null;
let unsubscribeCentres = null;

let currentPage = 1;
const rowsPerPage = 10;

const managersTableBody = $("managersTableBody");
const managerForm = $("managerForm");

const managerFormModal = $("managerFormModal");
const managerDetailsModal = $("managerDetailsModal");
const managerStatusModal = $("managerStatusModal");

// ==========================================
// HELPERS
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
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

function managerStatus(manager) {
    return String(manager.status || "pending").toLowerCase();
}

function managerName(manager) {
    return manager.name || "Unnamed Manager";
}

function formatRegistrationDate(manager) {
    const value =
        manager.created_at ||
        manager.registered_at ||
        manager.registration_date ||
        manager.timestamp;

    if (!value) return "Legacy Account";

    const date = value.toDate
        ? value.toDate()
        : new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleDateString("en-MY", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function getAssignedCentres(manager) {
    const idsFromProfile = Array.isArray(manager.centre_ids)
        ? manager.centre_ids
        : [];

    // Include centre documents already linked to this manager so older
    // records remain visible while both sides of the relationship align.
    const assignedIds = new Set([
        ...idsFromProfile,
        ...centres
            .filter(centre => centre.manager_id === manager.id)
            .map(centre => centre.id)
    ]);

    return centres.filter(centre => assignedIds.has(centre.id));
}

function getAssignedCentreName(manager) {
    const names = getAssignedCentres(manager)
        .map(centre => centre.center_name || "Unnamed Centre");

    return names.length ? names.join(", ") : "Not assigned";
}

function getSelectedCentreIds() {
    return [...document.querySelectorAll(
        '#managerCentreOptions input[name="managerCentreIds"]:checked'
    )].map(input => input.value);
}

// ==========================================
// LOAD CENTRES
// ==========================================

async function loadCentres() {
    try {
        const snapshot = await getDocs(
            collection(db, CENTRES_COLLECTION)
        );

        centres = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
        }));

        renderCentreFilter();
        renderCentreOptions();

    } catch (error) {
        console.error("Centre loading error:", error);
        showMessage("Unable to load evacuation centre information.", true);
    }
}

function renderCentreFilter() {
    const filter = $("managerCentreFilter");
    if (!filter) return;

    const previousValue = filter.value;

    filter.innerHTML = '<option value="all">All Evacuation Centres</option>';

    centres.forEach(centre => {
        const option = document.createElement("option");
        option.value = centre.id;
        option.textContent = centre.center_name || "Unnamed Centre";
        filter.appendChild(option);
    });

    if ([...filter.options].some(option => option.value === previousValue)) {
        filter.value = previousValue;
    }
}


function renderCentreOptions(selectedIds = []) {
    const container = $("managerCentreOptions");
    if (!container) return;

    const editingManagerId = $("managerDocumentId").value.trim();
    const selectedSet = new Set(selectedIds);

    if (!centres.length) {
        container.innerHTML =
            '<p class="admin-centre-empty">No evacuation centres found.</p>';
        return;
    }

    container.innerHTML = centres.map(centre => {
        const assignedManagerId = String(centre.manager_id || "").trim();

        const assignedToThisManager =
            assignedManagerId === editingManagerId &&
            editingManagerId !== "";

        const assignedToOtherManager =
            assignedManagerId !== "" &&
            assignedManagerId !== editingManagerId;

        const approved = centre.approval_status === "approved";
        const active = centre.status === "active";

        const available = approved && active &&
            !assignedToOtherManager;

        const checked = selectedSet.has(centre.id) ||
            assignedToThisManager;

        let statusLabel = "";

        if (assignedToOtherManager) {
            statusLabel = "Assigned to another manager";
        } else if (!approved) {
            statusLabel = "Not approved";
        } else if (!active) {
            statusLabel = "Inactive";
        } else if (assignedToThisManager) {
            statusLabel = "Currently assigned";
        } else {
            statusLabel = "Available";
        }

        const disabled = !available;
        const centreName = escapeHTML(
            centre.center_name || "Unnamed Centre"
        );
        const centreId = escapeHTML(centre.id);

        return `
            <label class="admin-centre-checkbox">
                <input
                    type="checkbox"
                    name="managerCentreIds"
                    value="${centreId}"
                    ${checked ? "checked" : ""}
                    ${disabled ? "disabled" : ""}
                >
                <span class="admin-centre-option-text">
                    <strong>${centreName}</strong>
                    <small>${statusLabel}</small>
                </span>
            </label>
        `;
    }).join("");
}

// ==========================================
// LOAD MANAGERS
// ==========================================

function listenToManagers() {
    if (unsubscribeManagers) unsubscribeManagers();

    unsubscribeManagers = onSnapshot(
        collection(db, MANAGERS_COLLECTION),
        snapshot => {
            managers = snapshot.docs.map(item => ({
                id: item.id,
                ...item.data()
            }));

            renderStatistics();
            renderManagers();
        },
        error => {
            console.error("Manager loading error:", error);
            showMessage("Unable to load PPS Manager records.", true);

            if (managersTableBody) {
                managersTableBody.innerHTML = `
                    <tr><td colspan="8">Unable to load manager records.</td></tr>
                `;
            }
        }
    );
}

// ==========================================
// STATISTICS
// ==========================================

function renderStatistics() {
    const total = managers.length;

    const active = managers.filter(manager =>
        managerStatus(manager) === "active" &&
        manager.is_verified === true
    ).length;

    const pending = managers.filter(manager =>
        managerStatus(manager) === "pending" ||
        manager.is_verified !== true
    ).length;

    const assigned = managers.filter(manager =>
        getAssignedCentres(manager).length > 0
    ).length;

    setText("totalManagers", total);
    setText("activeManagers", active);
    setText("pendingManagers", pending);
    setText("assignedManagers", assigned);
}

// ==========================================
// RENDER MANAGER TABLE
// ==========================================

function renderManagers() {
    if (!managersTableBody) return;

    const searchTerm =
        $("managerSearch")?.value.toLowerCase().trim() || "";

    const statusFilter =
        $("managerStatusFilter")?.value || "all";

    const centreFilter =
        $("managerCentreFilter")?.value || "all";

    const filtered = managers.filter(manager => {
        const name = managerName(manager).toLowerCase();
        const email = String(manager.email || "").toLowerCase();
        const staffId = String(manager.staff_id || "").toLowerCase();

        const matchesSearch =
            name.includes(searchTerm) ||
            email.includes(searchTerm) ||
            staffId.includes(searchTerm);

        const status = managerStatus(manager);

        const matchesStatus =
            statusFilter === "all" || status === statusFilter;

        const assignedCentreIds = getAssignedCentres(manager)
            .map(centre => centre.id);

        const matchesCentre =
            centreFilter === "all" ||
            assignedCentreIds.includes(centreFilter);

        return matchesSearch && matchesStatus && matchesCentre;
    });

    const totalPages = Math.max(
        1,
        Math.ceil(filtered.length / rowsPerPage)
    );

    currentPage = Math.min(currentPage, totalPages);

    const start = (currentPage - 1) * rowsPerPage;
    const pageItems = filtered.slice(start, start + rowsPerPage);

    if (!pageItems.length) {
        managersTableBody.innerHTML = `
        <tr>
            <td colspan="8">No PPS Managers found.</td>
        </tr>
    `;
    } else {
        managersTableBody.innerHTML = pageItems.map(manager => {
            const status = managerStatus(manager);

            const verification = manager.is_verified === true
                ? "Verified"
                : "Not verified";

            return `
            <tr>
                <td>${escapeHTML(managerName(manager))}</td>
                <td>${escapeHTML(manager.staff_id || "Not provided")}</td>
                <td>${escapeHTML(manager.email || "No email")}</td>
                <td>${escapeHTML(manager.phone || "Not provided")}</td>
                <td>${escapeHTML(getAssignedCentreName(manager))}</td>
                <td>${escapeHTML(formatRegistrationDate(manager))}</td>
                <td>
                    <span class="admin-status ${escapeHTML(status)}">
                        ${escapeHTML(status)}
                    </span>
                    <br>
                    <small class="admin-status ${manager.is_verified === true ? "verified" : "pending"}">
                        ${escapeHTML(verification)}
                    </small>
                </td>
                <td>
                    <button type="button"
                        class="admin-btn-secondary"
                        data-action="view"
                        data-id="${escapeHTML(manager.id)}">
                        View
                    </button>

                    <button type="button"
                        class="admin-btn-secondary"
                        data-action="edit"
                        data-id="${escapeHTML(manager.id)}">
                        Edit
                    </button>

                    <button type="button"
                        class="admin-btn-danger"
                        data-action="status"
                        data-id="${escapeHTML(manager.id)}">
                        ${status === "active" ? "Suspend" : "Activate"}
                    </button>
                </td>
            </tr>
        `;
        }).join("");
    }

    setText(
        "managersResultCount",
        `${filtered.length} manager${filtered.length === 1 ? "" : "s"}`
    );

    renderPagination(totalPages);
}

// ==========================================
// PAGINATION
// ==========================================

function renderPagination(totalPages) {
    const container = $("managersPagination");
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
// OPEN EDIT FORM
// ==========================================


function openEditManager(id) {
    const manager = managers.find(item => item.id === id);
    if (!manager) return;

    $("managerDocumentId").value = manager.id;
    $("managerName").value = manager.name || "";
    $("managerEmail").value = manager.email || "";
    $("managerPhone").value = manager.phone || "";
    $("managerStaffId").value = manager.staff_id || "";
    $("managerState").value = manager.state || "";
    $("managerPassword").value = "";
    renderCentreOptions(
        getAssignedCentres(manager).map(centre => centre.id)
    );

    $("managerStatus").value = managerStatus(manager);
    $("managerStatus").disabled = false;

    $("managerPassword").required = false;
    $("managerStaffId").required = false;
    $("managerState").required = false;

    setText("managerModalTitle", "Edit PPS Manager");
    $("saveManagerBtn").textContent = "Save Changes";

    $("managerEmail").disabled = true;
    $("managerStaffId").disabled = true;
    $("managerState").disabled = true;

    $("managerPassword").disabled = true;
    $("managerPassword").closest(".admin-form-group").style.display = "none";

    showModal(managerFormModal);
}


// ==========================================
// SAVE MANAGER PROFILE
// ==========================================

if (managerForm) {

    managerForm.addEventListener("submit", async event => {
        event.preventDefault();

        const id = $("managerDocumentId").value.trim();
        const isCreating = !id;

        const saveButton = $("saveManagerBtn");

        const name = $("managerName").value.trim();
        const email = $("managerEmail").value.trim();
        const phone = $("managerPhone").value.trim();
        const staffId = $("managerStaffId").value.trim();
        const state = $("managerState").value.trim();
        const password = $("managerPassword").value;
        const centreIds = getSelectedCentreIds();
        const status = $("managerStatus").value;

        if (!name) {
            showMessage("Please enter the manager's name.", true);
            return;
        }

        const selectedCentres = centreIds.map(centreId =>
            centres.find(centre => centre.id === centreId)
        );

        if (selectedCentres.some(centre => !centre)) {
            showMessage("One or more selected centres are invalid. Please refresh and try again.", true);
            return;
        }

        if (!centreIds.length) {
            showMessage("Please assign at least one evacuation centre.", true);
            return;
        }

        if (isCreating && !phone) {
            showMessage("Contact number is required.", true);
            return;
        }

        try {
            if (saveButton) {
                saveButton.disabled = true;
                saveButton.textContent = isCreating
                    ? "Creating Account..."
                    : "Saving...";
            }

            // CREATE NEW PPS MANAGER
            if (isCreating) {

                if (!email || !staffId || !state || !password) {
                    throw new Error(
                        "Please complete all required fields, including the password."
                    );
                }

                if (password.length < 8) {
                    throw new Error(
                        "Password must contain at least 8 characters."
                    );
                }

                const unavailableCentre = selectedCentres.find(centre =>
                    centre.manager_id &&
                    centre.manager_id.trim() !== ""
                );

                if (unavailableCentre) {
                    throw new Error(
                        `${unavailableCentre.center_name || "A selected centre"} is already assigned to another manager.`
                    );
                }

                const invalidCentre = selectedCentres.find(centre =>
                    centre.approval_status !== "approved" ||
                    centre.status !== "active"
                );

                if (invalidCentre) {
                    throw new Error(
                        "Only approved and active evacuation centres can be assigned."
                    );
                }

                const duplicateStaffId = managers.some(manager =>
                    String(manager.staff_id || "").toLowerCase() ===
                    staffId.toLowerCase()
                );

                if (duplicateStaffId) {
                    throw new Error("This Staff ID is already registered.");
                }

                let authAccount = null;

                try {
                    authAccount = await createManagerAuthAccount(
                        email,
                        password,
                        name
                    );

                    const batch = writeBatch(db);

                    const managerRef = doc(
                        db,
                        MANAGERS_COLLECTION,
                        authAccount.uid
                    );

                    batch.set(managerRef, {
                        centre_ids: centreIds,
                        created_by: currentAdmin.uid,
                        created_by_name: currentAdmin.displayName || currentAdmin.email || "Administrator",
                        email: email.trim().toLowerCase(),
                        is_verified: true,
                        name: name.trim(),
                        phone: phone.trim(),
                        role: "pps_manager",
                        staff_id: staffId.trim(),
                        state: state.trim(),
                        status: "active",
                        created_at: serverTimestamp(),
                        updated_at: serverTimestamp()
                    });

                    selectedCentres.forEach(centre => {
                        batch.update(
                            doc(db, CENTRES_COLLECTION, centre.id),
                            {
                                manager_id: authAccount.uid,
                                manager_name: name.trim(),
                                updated_at: serverTimestamp()
                            }
                        );
                    });

                    await batch.commit();

                } catch (error) {
                    if (authAccount?.user) {
                        await deleteUser(authAccount.user).catch(cleanupError => {
                            console.error(
                                "Manager Auth cleanup failed:",
                                cleanupError
                            );
                        });
                    }

                    throw error;

                } finally {
                    if (authAccount) {
                        await signOut(authAccount.auth).catch(() => { });
                        await deleteApp(authAccount.app).catch(() => { });
                    }
                }

                $("managerPassword").value = "";

                await loadCentres();
                renderManagers();
                renderStatistics();

                showMessage(
                    "PPS Manager account created successfully. Please share the login credentials securely."
                );

                hideModal(managerFormModal);
                return;
            }

            // EDIT EXISTING PPS MANAGER
            const manager = managers.find(item => item.id === id);
            if (!manager) return;

            const unavailableCentre = selectedCentres.find(centre =>
                centre.manager_id &&
                centre.manager_id.trim() !== "" &&
                centre.manager_id !== id
            );

            if (unavailableCentre) {
                throw new Error(
                    `${unavailableCentre.center_name || "A selected centre"} is already assigned to another manager.`
                );
            }

            const batch = writeBatch(db);
            const selectedIdSet = new Set(centreIds);
            const previousCentres = centres.filter(centre =>
                centre.manager_id === id
            );

            // Release centres removed from this manager's assignment.
            previousCentres
                .filter(centre => !selectedIdSet.has(centre.id))
                .forEach(centre => {
                    batch.update(
                        doc(db, CENTRES_COLLECTION, centre.id),
                        {
                            manager_id: "",
                            manager_name: "",
                            updated_at: serverTimestamp()
                        }
                    );
                });

            // Assign all selected centres to this manager.
            selectedCentres.forEach(centre => {
                batch.update(
                    doc(db, CENTRES_COLLECTION, centre.id),
                    {
                        manager_id: id,
                        manager_name: name,
                        updated_at: serverTimestamp()
                    }
                );
            });

            batch.update(
                doc(db, MANAGERS_COLLECTION, id),
                {
                    name,
                    phone,
                    status,
                    centre_ids: centreIds,
                    updated_at: serverTimestamp()
                }
            );

            await batch.commit();

            await loadCentres();
            renderManagers();
            renderStatistics();

            showMessage("PPS Manager profile updated successfully.");
            hideModal(managerFormModal);

        } catch (error) {
            console.error("Manager form error:", error);

            showMessage(
                error.message || "Unable to process manager information.",
                true
            );

        } finally {
            if (saveButton) {
                saveButton.disabled = false;
                saveButton.textContent = isCreating
                    ? "Create Manager"
                    : "Save Changes";
            }
        }
    });
}

// ==========================================
// VIEW MANAGER DETAILS
// ==========================================


function viewManager(id) {
    const manager = managers.find(item => item.id === id);
    if (!manager) return;

    const content = $("managerDetailsContent");
    if (!content) return;

    const details = [
        ["Full Name", manager.name || "Not provided"],
        ["Email", manager.email || "Not provided"],
        ["Phone", manager.phone || "Not provided"],
        ["Staff ID", manager.staff_id || "Not provided"],
        ["State", manager.state || "Not provided"],
        ["Role", manager.role || "Not provided"],
        ["Status", manager.status || "Not provided"],
        ["Verification", manager.is_verified ? "Verified" : "Not verified"]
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

            <p style="
                margin: 0;
                line-height: 1.6;
                grid-column: 1 / -1;
            ">
                <strong>Assigned Evacuation Centres</strong><br>
                ${escapeHTML(getAssignedCentreName(manager))}
            </p>
        </div>
    `;

    showModal(managerDetailsModal);
}


// ==========================================
// STATUS CONFIRMATION
// ==========================================

function requestStatusChange(id) {
    const manager = managers.find(item => item.id === id);
    if (!manager) return;

    selectedManagerId = id;

    const currentlyActive = managerStatus(manager) === "active";
    pendingStatus = currentlyActive ? "suspended" : "active";

    setText(
        "managerStatusTitle",
        currentlyActive ? "Suspend Manager?" : "Activate Manager?"
    );

    setText(
        "managerStatusMessage",
        currentlyActive
            ? `Are you sure you want to suspend ${managerName(manager)}?`
            : `Are you sure you want to activate ${managerName(manager)}?`
    );

    showModal(managerStatusModal);
}

async function confirmStatusChange() {
    if (!selectedManagerId || !pendingStatus) return;

    const button = $("confirmManagerStatus");

    try {
        if (button) {
            button.disabled = true;
            button.textContent = "Updating...";
        }

        await updateDoc(
            doc(db, MANAGERS_COLLECTION, selectedManagerId),
            {
                status: pendingStatus,
                updated_at: serverTimestamp()
            }
        );

        showMessage(
            pendingStatus === "active"
                ? "Manager activated successfully."
                : "Manager suspended successfully."
        );

        hideModal(managerStatusModal);
        selectedManagerId = null;
        pendingStatus = null;

    } catch (error) {
        console.error("Manager status update error:", error);
        showMessage("Unable to update manager status.", true);
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Confirm";
        }
    }
}

// ==========================================
// EVENT LISTENERS
// ==========================================


$("addManagerBtn")?.addEventListener("click", () => {

    managerForm.reset();

    $("managerDocumentId").value = "";
    renderCentreOptions();

    setText("managerModalTitle", "Add PPS Manager");

    $("saveManagerBtn").textContent = "Create Manager";

    $("managerStatus").value = "active";

    $("managerStatus").disabled = true;

    $("managerPassword").required = true;
    $("managerStaffId").required = true;
    $("managerState").required = true;

    $("managerEmail").disabled = false;
    $("managerStaffId").disabled = false;
    $("managerState").disabled = false;

    $("managerPassword").disabled = false;
    $("managerPassword").closest(".admin-form-group").style.display = "";

    showModal(managerFormModal);

});


$("closeManagerModal")?.addEventListener("click", () => {
    hideModal(managerFormModal);
});

$("cancelManagerForm")?.addEventListener("click", () => {
    hideModal(managerFormModal);
});

$("closeManagerDetails")?.addEventListener("click", () => {
    hideModal(managerDetailsModal);
});

$("closeManagerDetailsBtn")?.addEventListener("click", () => {
    hideModal(managerDetailsModal);
});

$("cancelManagerStatus")?.addEventListener("click", () => {
    hideModal(managerStatusModal);
    selectedManagerId = null;
    pendingStatus = null;
});

$("confirmManagerStatus")?.addEventListener(
    "click",
    confirmStatusChange
);

managersTableBody?.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const id = button.dataset.id;

    if (button.dataset.action === "view") {
        viewManager(id);
    }

    if (button.dataset.action === "edit") {
        openEditManager(id);
    }

    if (button.dataset.action === "status") {
        requestStatusChange(id);
    }
});

$("managerSearch")?.addEventListener("input", () => {
    currentPage = 1;
    renderManagers();
});

$("managerStatusFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderManagers();
});

$("managerCentreFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderManagers();
});

$("managersPagination")?.addEventListener("click", event => {
    const button = event.target.closest("button[data-page]");
    if (!button || button.disabled) return;

    currentPage = Number(button.dataset.page);
    renderManagers();
});

// ==========================================
// INITIALISE
// ==========================================

async function initialisePage() {
    const admin = await authReady;
    if (!admin) return;

    currentAdmin = admin;

    const sessionStatus = $("sessionStatus");

    if (sessionStatus) {
        sessionStatus.textContent = "Authenticated administrator";
    }

    await loadCentres();
    listenToManagers();
}

initialisePage();
