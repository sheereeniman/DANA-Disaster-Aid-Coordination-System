
import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    updateProfile,
    signOut,
    EmailAuthProvider,
    reauthenticateWithCredential,
    updateEmail,
    updatePassword,
    sendEmailVerification
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc,
    setDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// HTML elements
const profileForm = document.getElementById("profileForm");
const displayNameInput = document.getElementById("displayName");
const emailInput = document.getElementById("email");

const profileAvatar = document.getElementById("profileAvatar");
const profileDisplayName = document.getElementById("profileDisplayName");
const profileEmail = document.getElementById("profileEmail");
const profileMessage = document.getElementById("profileMessage");

const avatarButtons = document.querySelectorAll(".avatar-option");
const logoutButton = document.getElementById("navLogoutLink");

const securityForm = document.getElementById("securityForm");
const currentPasswordInput = document.getElementById("currentPassword");
const newEmailInput = document.getElementById("newEmail");
const newPasswordInput = document.getElementById("newPassword");
const securityMessage = document.getElementById("securityMessage");

// Available avatars

const avatarList = {
    "avatar-1": "👤",
    "avatar-2": "👩🏻",
    "avatar-3": "👨🏻",
    "avatar-4": "👩🏽",
    "avatar-5": "👨🏽",
    "avatar-6": "🧑‍🦱",
    "avatar-7": "👩‍🦰",
    "avatar-8": "👨‍🦱",
    "avatar-9": "🧕",
    "avatar-10": "👳‍♀️",
    "avatar-11": "👳",
    "avatar-12": "👩🏾",
    "avatar-13": "🍎",
    "avatar-14": "🍓",
    "avatar-15": "🍊",
    "avatar-16": "🍉",
    "avatar-17": "🍍",
    "avatar-18": "🥑",
    "avatar-19": "🥕",
    "avatar-20": "🌽",
    "avatar-21": "🥦",
    "avatar-22": "🍅",
    "avatar-23": "🐱",
    "avatar-24": "🐶",
    "avatar-25": "🐰",
    "avatar-26": "🐼",
    "avatar-27": "🦊",
    "avatar-28": "🐻",
    "avatar-29": "🐸",
    "avatar-30": "🐧",
    "avatar-31": "🦋",
    "avatar-32": "🐨"
};


let currentUser = null;
let selectedAvatar = "avatar-1";

// Display selected avatar
function updateAvatar(avatarId) {
    selectedAvatar = avatarList[avatarId] ? avatarId : "avatar-1";

    profileAvatar.textContent = avatarList[selectedAvatar];

    avatarButtons.forEach(button => {
        button.classList.toggle(
            "selected",
            button.dataset.avatar === selectedAvatar
        );
    });
}

// Select avatar
avatarButtons.forEach(button => {
    button.addEventListener("click", () => {
        updateAvatar(button.dataset.avatar);
    });
});

// Load donor profile
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    currentUser = user;

    try {
        const profileRef = doc(db, "donor_profiles", user.uid);
        const profileSnapshot = await getDoc(profileRef);

        let avatarId = "avatar-1";
        let name = user.displayName || "";

        if (profileSnapshot.exists()) {
            const profileData = profileSnapshot.data();

            name = profileData.displayName || name;
            avatarId = profileData.photoURL || "avatar-1";
        }

        displayNameInput.value = name;
        emailInput.value = user.email || "";

        profileDisplayName.textContent = name || "DANA Donor";
        profileEmail.textContent = user.email || "";

        updateAvatar(avatarId);

    } catch (error) {
        console.error("Profile loading error:", error);
        profileMessage.textContent = "Unable to load your profile.";
    }
});

// Save profile changes
profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser) return;

    const newName = displayNameInput.value.trim();

    if (!newName) {
        profileMessage.textContent = "Please enter your name.";
        return;
    }

    try {
        profileMessage.textContent = "Saving your changes...";

        // Update Firebase Authentication name
        await updateProfile(currentUser, {
            displayName: newName
        });

        // Save profile information in Firestore
        const profileRef = doc(
            db,
            "donor_profiles",
            currentUser.uid
        );

        await setDoc(profileRef, {
            displayName: newName,
            photoURL: selectedAvatar,
            updatedAt: serverTimestamp()
        }, { merge: true });

        // Update profile display
        profileDisplayName.textContent = newName;
        profileEmail.textContent = currentUser.email || "";

        profileMessage.textContent = "Profile updated successfully!";

    } catch (error) {
        console.error("Profile saving error:", error);

        profileMessage.textContent =
            "Unable to save changes. Please try again.";
    }
});

// Logout
if (logoutButton) {
    logoutButton.addEventListener("click", async (event) => {
        event.preventDefault();

        try {
            await signOut(auth);
            window.location.href = "index.html";
        } catch (error) {
            console.error("Logout error:", error);
            alert("Unable to log out. Please try again.");
        }
    });
}


// =====================================
// UPDATE EMAIL AND PASSWORD
// =====================================

securityForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser) return;

    const currentPassword = currentPasswordInput.value;
    const newEmail = newEmailInput.value.trim();
    const newPassword = newPasswordInput.value;

    if (!currentPassword) {
        securityMessage.textContent = "Please enter your current password.";
        return;
    }

    if (!newEmail && !newPassword) {
        securityMessage.textContent =
            "Please enter a new email or password.";
        return;
    }

    if (newPassword && newPassword.length < 6) {
        securityMessage.textContent =
            "Your new password must contain at least 6 characters.";
        return;
    }

    try {
        securityMessage.textContent = "Verifying your account...";

        // Confirm the donor's identity
        const credential = EmailAuthProvider.credential(
            currentUser.email,
            currentPassword
        );

        await reauthenticateWithCredential(
            currentUser,
            credential
        );

        // Update email if provided
        if (newEmail && newEmail !== currentUser.email) {
            await updateEmail(currentUser, newEmail);

            // Ask Firebase to send verification email
            await sendEmailVerification(currentUser);

            emailInput.value = newEmail;
            profileEmail.textContent = newEmail;
        }

        // Update password if provided
        if (newPassword) {
            await updatePassword(currentUser, newPassword);
        }

        securityMessage.textContent =
            "Account information updated successfully!";

        securityForm.reset();

    } catch (error) {
        console.error("Account update error:", error);

        if (error.code === "auth/wrong-password" ||
            error.code === "auth/invalid-credential") {
            securityMessage.textContent =
                "Your current password is incorrect.";

        } else if (error.code === "auth/email-already-in-use") {
            securityMessage.textContent =
                "This email address is already registered.";

        } else if (error.code === "auth/invalid-email") {
            securityMessage.textContent =
                "Please enter a valid email address.";

        } else if (error.code === "auth/requires-recent-login") {
            securityMessage.textContent =
                "Please log in again before changing your account.";

        } else {
            securityMessage.textContent =
                error.message || "Unable to update your account.";
        }
    }
});
