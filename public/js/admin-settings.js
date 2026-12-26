import {
    auth,
    db,
    authReady,
    showMessage,
    logoutAdmin
} from "./admin-common.js";

import {
    updateProfile,
    updatePassword,
    reauthenticateWithCredential,
    EmailAuthProvider
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc,
    updateDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// DANA ADMIN - SETTINGS
// ==========================================

const NOTIFICATION_KEY = "dana_admin_notification_preferences";

const $ = id => document.getElementById(id);

let currentUser = null;

// ==========================================
// MESSAGE HELPER
// ==========================================

function showSettingsMessage(message, isError = false) {
    showMessage(message, isError);
}

// ==========================================
// LOAD ADMIN PROFILE
// ==========================================

async function loadAdminProfile() {
    if (!currentUser) return;

    const name = currentUser.displayName || "Administrator";
    const email = currentUser.email || "";

    if ($("adminName")) $("adminName").value = name;
    if ($("adminEmail")) $("adminEmail").value = email;
    if ($("adminRole")) $("adminRole").value = "System Administrator";

    if ($("adminEmail")) {
        $("adminEmail").readOnly = true;
    }

    try {
        const adminRef = doc(db, "admin_users", currentUser.uid);
        const adminSnap = await getDoc(adminRef);

        if (adminSnap.exists() && $("adminPhone")) {
            $("adminPhone").value =
                adminSnap.data().phone || "";
        }
    } catch (error) {
        console.error("Unable to load admin phone:", error);
    }
}

// ==========================================
// SAVE ADMIN PROFILE
// ==========================================

async function saveAdminProfile(event) {
    event.preventDefault();

    if (!currentUser) return;

    const name = $("adminName")?.value.trim();
    const phone = $("adminPhone")?.value.trim() || "";

    if (!name) {
        showSettingsMessage("Please enter your name.", true);
        return;
    }

    if (phone.length > 20) {
        showSettingsMessage(
            "Phone number must not exceed 20 characters.",
            true
        );
        return;
    }

    const button = $("saveAdminProfileBtn");

    try {
        if (button) {
            button.disabled = true;
            button.textContent = "Saving...";
        }

        await updateProfile(currentUser, {
            displayName: name
        });

        const adminRef = doc(db, "admin_users", currentUser.uid);

        await updateDoc(adminRef, {
            phone: phone,
            updated_at: serverTimestamp()
        });

        await loadAdminProfile();

        showSettingsMessage(
            "Administrator profile updated successfully."
        );

    } catch (error) {
        console.error("Profile update error:", error);

        showSettingsMessage(
            "Unable to update your profile. Please try again.",
            true
        );

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Save Changes";
        }
    }
}

// ==========================================
// CHANGE PASSWORD
// ==========================================

async function changeAdminPassword(event) {
    event.preventDefault();

    if (!currentUser || !currentUser.email) return;

    const currentPassword = $("currentPassword")?.value || "";
    const newPassword = $("newPassword")?.value || "";
    const confirmPassword = $("confirmNewPassword")?.value || "";

    if (!currentPassword || !newPassword || !confirmPassword) {
        showSettingsMessage("Please complete all password fields.", true);
        return;
    }

    if (newPassword.length < 8) {
        showSettingsMessage(
            "New password must contain at least 8 characters.",
            true
        );
        return;
    }

    if (newPassword !== confirmPassword) {
        showSettingsMessage("New passwords do not match.", true);
        return;
    }

    if (currentPassword === newPassword) {
        showSettingsMessage(
            "Your new password must be different from your current password.",
            true
        );
        return;
    }

    const button = $("changeAdminPasswordBtn");

    try {
        if (button) {
            button.disabled = true;
            button.textContent = "Updating...";
        }

        const credential = EmailAuthProvider.credential(
            currentUser.email,
            currentPassword
        );

        await reauthenticateWithCredential(
            currentUser,
            credential
        );

        await updatePassword(currentUser, newPassword);

        $("adminPasswordForm")?.reset();

        showSettingsMessage("Password changed successfully.");

    } catch (error) {
        console.error("Password change error:", error);

        let message = "Unable to change password. Please try again.";

        if (error.code === "auth/wrong-password" ||
            error.code === "auth/invalid-credential") {
            message = "Your current password is incorrect.";
        } else if (error.code === "auth/weak-password") {
            message = "The new password is too weak.";
        } else if (error.code === "auth/requires-recent-login") {
            message = "Please sign in again before changing your password.";
        }

        showSettingsMessage(message, true);

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Change Password";
        }
    }
}

// ==========================================
// NOTIFICATION PREFERENCES
// Browser-local preferences
// ==========================================

function getDefaultNotifications() {
    return {
        centreSubmissions: true,
        pendingDonations: true,
        fulfilmentUpdates: true,
        managerUpdates: true
    };
}

function loadNotificationPreferences() {
    let preferences = getDefaultNotifications();

    try {
        const saved = localStorage.getItem(NOTIFICATION_KEY);

        if (saved) {
            preferences = {
                ...preferences,
                ...JSON.parse(saved)
            };
        }
    } catch (error) {
        console.error("Unable to load notification preferences:", error);
    }

    if ($("notifyCentreSubmissions")) {
        $("notifyCentreSubmissions").checked =
            preferences.centreSubmissions;
    }

    if ($("notifyPendingDonations")) {
        $("notifyPendingDonations").checked =
            preferences.pendingDonations;
    }

    if ($("notifyFulfilmentUpdates")) {
        $("notifyFulfilmentUpdates").checked =
            preferences.fulfilmentUpdates;
    }

    if ($("notifyManagerUpdates")) {
        $("notifyManagerUpdates").checked =
            preferences.managerUpdates;
    }
}

function saveNotificationPreferences(event) {
    event.preventDefault();

    const preferences = {
        centreSubmissions:
            $("notifyCentreSubmissions")?.checked ?? true,

        pendingDonations:
            $("notifyPendingDonations")?.checked ?? true,

        fulfilmentUpdates:
            $("notifyFulfilmentUpdates")?.checked ?? true,

        managerUpdates:
            $("notifyManagerUpdates")?.checked ?? true
    };

    try {
        localStorage.setItem(
            NOTIFICATION_KEY,
            JSON.stringify(preferences)
        );

        showSettingsMessage(
            "Notification preferences saved on this browser."
        );

    } catch (error) {
        console.error("Notification preferences error:", error);
        showSettingsMessage(
            "Unable to save notification preferences.",
            true
        );
    }
}

// ==========================================
// SYSTEM VERSION
// ==========================================

function loadSystemVersion() {
    if ($("systemVersion")) {
        $("systemVersion").textContent = "DANA Admin Portal";
    }
}

// ==========================================
// LOGOUT MODAL
// ==========================================

function openLogoutModal() {
    const modal = $("adminLogoutModal");
    if (modal) modal.hidden = false;
}

function closeLogoutModal() {
    const modal = $("adminLogoutModal");
    if (modal) modal.hidden = true;
}

function setupLogoutButtons() {
    $("adminLogoutBtn")?.addEventListener(
        "click",
        openLogoutModal
    );

    $("settingsLogoutBtn")?.addEventListener(
        "click",
        openLogoutModal
    );

    $("closeAdminLogoutModal")?.addEventListener(
        "click",
        closeLogoutModal
    );

    $("cancelAdminLogout")?.addEventListener(
        "click",
        closeLogoutModal
    );

    $("confirmAdminLogout")?.addEventListener(
        "click",
        async () => {
            try {
                await logoutAdmin();
            } catch (error) {
                console.error("Logout error:", error);
                showSettingsMessage(
                    "Unable to log out. Please try again.",
                    true
                );
            }
        }
    );
}

// ==========================================
// EVENT LISTENERS
// ==========================================

$("adminProfileForm")?.addEventListener(
    "submit",
    saveAdminProfile
);

$("adminPasswordForm")?.addEventListener(
    "submit",
    changeAdminPassword
);

$("adminNotificationForm")?.addEventListener(
    "submit",
    saveNotificationPreferences
);

// ==========================================
// INITIALISE SETTINGS PAGE
// ==========================================

async function initialiseSettings() {
    try {
        const admin = await authReady;

        if (!admin) return;

        const sessionStatus = $("sessionStatus");

        if (sessionStatus) {
            sessionStatus.textContent = "Authenticated administrator";
        }

        currentUser = auth.currentUser;

        if (!currentUser) return;

        await loadAdminProfile();
        loadNotificationPreferences();
        loadSystemVersion();
        setupLogoutButtons();

    } catch (error) {
        console.error("Settings initialisation error:", error);
        showSettingsMessage(
            "Unable to load Admin settings.",
            true
        );
    }
}

initialiseSettings();
