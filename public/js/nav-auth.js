
import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    query,
    where,
    onSnapshot,
    updateDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// =====================================
// DANA NAVIGATION ELEMENTS
// =====================================

const loginLink = document.getElementById("navLoginLink");
const registerLink = document.getElementById("navRegisterLink");
const dashboardLink = document.getElementById("navDashboardLink");
const logoutLink = document.getElementById("navLogoutLink");
const joinDanaLink = document.getElementById("joinDanaLink");
const centresLink = document.getElementById("navCentresLink");
const historyLink = document.getElementById("navHistoryLink");
const profileLink = document.getElementById("navProfileLink");
const profileAvatar = document.getElementById("navProfileAvatar");

const navActions = document.querySelector(".nav-actions");

let notificationUnsubscribe = null;

// =====================================
// DEFAULT AVATARS
// =====================================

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

// =====================================
// NOTIFICATION STYLING
// =====================================

function addNotificationStyles() {

    if (document.getElementById("danaNotificationStyles")) return;

    const style = document.createElement("style");

    style.id = "danaNotificationStyles";

    style.textContent = `
        .dana-notification-wrapper {
            position: relative;
            display: inline-flex;
            align-items: center;
        }
        .dana-notification-bell {
            position: relative;
            width: auto;
            height: auto;
            padding: 8px;
            border: none;
            border-radius: 0;
            background: transparent;
            color: #173b4a;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
        }

        .dana-notification-bell:hover {
            background: transparent;
            color: #079db0;
        }

        .dana-notification-bell svg {
            width: 23px;
            height: 23px;
            stroke: currentColor;
            stroke-width: 1.8;
            fill: none;
        }

        .dana-notification-count {
            position: absolute;
            top: -5px;
            right: -5px;
            min-width: 18px;
            height: 18px;
            padding: 0 4px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 20px;
            background: #e74c3c;
            color: #ffffff;
            font-size: 10px;
            font-weight: 700;
        }

        .dana-notification-panel {
            position: absolute;
            top: calc(100% + 14px);
            right: 0;
            width: 350px;
            max-width: calc(100vw - 30px);
            height: min(430px, calc(100vh - 100px));
            display: none;
            flex-direction: column;
            overflow: hidden;
            background: #ffffff;
            border: 1px solid #e1ebee;
            border-radius: 14px;
            box-shadow: 0 12px 35px rgba(0, 40, 55, 0.14);
            z-index: 9999;
        }

        .dana-notification-panel.open {
            display: flex;
        }

        .dana-notification-header {
            flex-shrink: 0;
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 17px;
            background: #ffffff;
            border-bottom: 1px solid #edf1f3;
        }
            #danaNotificationList {
                flex: 1;
                min-height: 0;
                overflow-y: auto;
                overscroll-behavior: contain;
            }

        .dana-notification-header h3 {
            margin: 0;
            font-size: 16px;
            color: #173b4a;
        }

        .dana-notification-header button {
            border: none;
            background: none;
            color: #079db0;
            cursor: pointer;
            font-size: 12px;
            font-weight: 600;
        }

        .dana-notification-item {
            display: flex;
            gap: 12px;
            padding: 15px 17px;
            border-bottom: 1px solid #edf1f3;
            cursor: pointer;
        }

        .dana-notification-item:hover {
            background: #f7fbfc;
        }

        .dana-notification-item.unread {
            background: #f0fbfc;
        }

        .dana-notification-icon {
            flex: 0 0 36px;
            width: 36px;
            height: 36px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            background: #e5f7f9;
            font-size: 17px;
        }

        .dana-notification-content {
            flex: 1;
            min-width: 0;
        }

        .dana-notification-content strong {
            display: block;
            margin-bottom: 5px;
            color: #173b4a;
            font-size: 13px;
        }

        .dana-notification-content p {
            margin: 0;
            color: #617b87;
            font-size: 12px;
            line-height: 1.5;
        }

        .dana-notification-content small {
            display: block;
            margin-top: 7px;
            color: #8a9ca4;
            font-size: 10px;
        }

        .dana-notification-empty {
            padding: 30px 20px;
            text-align: center;
            color: #78909a;
            font-size: 13px;
        }

        @media (max-width: 600px) {
            .dana-notification-panel {
                position: fixed;
                top: 75px;
                right: 12px;
                width: calc(100vw - 24px);
            }
        }
    `;

    document.head.appendChild(style);
}

// =====================================
// CREATE NOTIFICATION BELL
// =====================================

function createNotificationBell() {

    if (!navActions || document.getElementById("danaNotificationWrapper")) {
        return;
    }

    const wrapper = document.createElement("div");

    wrapper.className = "dana-notification-wrapper";
    wrapper.id = "danaNotificationWrapper";

    wrapper.innerHTML = `
        <button
            type="button"
            class="dana-notification-bell"
            id="danaNotificationBell"
            aria-label="Notifications"
            aria-expanded="false">
            <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/>
                <path d="M10 21h4"/>
            </svg>
            <span
                class="dana-notification-count"
                id="danaNotificationCount"
                hidden>
                0
            </span>
        </button>

        <div
            class="dana-notification-panel"
            id="danaNotificationPanel">

            <div class="dana-notification-header">
                <h3>Notifications</h3>

                <button
                    type="button"
                    id="danaMarkAllRead">
                    Mark all as read
                </button>
            </div>

            <div id="danaNotificationList">
                <div class="dana-notification-empty">
                    Loading notifications...
                </div>
            </div>

        </div>
    `;

    // Insert bell before profile icon
    if (profileLink && profileLink.parentNode === navActions) {
        navActions.insertBefore(wrapper, profileLink);
    } else {
        navActions.appendChild(wrapper);
    }

    const bell = document.getElementById("danaNotificationBell");
    const panel = document.getElementById("danaNotificationPanel");

    bell.addEventListener("click", () => {

        const isOpen = panel.classList.toggle("open");

        bell.setAttribute("aria-expanded", String(isOpen));
    });

    // Close panel when clicking outside
    document.addEventListener("click", (event) => {

        if (!wrapper.contains(event.target)) {
            panel.classList.remove("open");
            bell.setAttribute("aria-expanded", "false");
        }
    });

    document.getElementById("danaMarkAllRead")
        .addEventListener("click", markAllNotificationsRead);
}

// =====================================
// FORMAT NOTIFICATION DATE
// =====================================

function formatNotificationDate(timestamp) {

    if (!timestamp?.toDate) {
        return "Recently";
    }

    return timestamp.toDate().toLocaleString("en-MY", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

// =====================================
// LOAD DONOR NOTIFICATIONS
// =====================================

function loadDonorNotifications(user) {

    const notificationList =
        document.getElementById("danaNotificationList");

    const notificationCount =
        document.getElementById("danaNotificationCount");

    if (!notificationList || !notificationCount) return;

    if (notificationUnsubscribe) {
        notificationUnsubscribe();
        notificationUnsubscribe = null;
    }

    const notificationQuery = query(
        collection(db, "donor_notifications"),
        where("donor_uid", "==", user.uid)
    );

    notificationUnsubscribe = onSnapshot(
        notificationQuery,

        (snapshot) => {

            const notifications = snapshot.docs.map(document => ({
                id: document.id,
                ...document.data()
            }));

            notifications.sort((a, b) => {

                const dateA = a.created_at?.toMillis?.() || 0;
                const dateB = b.created_at?.toMillis?.() || 0;

                return dateB - dateA;
            });

            const unreadCount = notifications.filter(
                notification => notification.is_read !== true
            ).length;

            notificationCount.textContent =
                unreadCount > 99 ? "99+" : unreadCount;

            notificationCount.hidden = unreadCount === 0;

            notificationList.replaceChildren();

            if (notifications.length === 0) {

                notificationList.innerHTML = `
                    <div class="dana-notification-empty">
                        <p>No notifications yet.</p>
                        <small>
                            Updates about your donations will appear here.
                        </small>
                    </div>
                `;

                return;
            }

            notifications.forEach(notification => {

                const item = document.createElement("div");

                item.className = "dana-notification-item";

                if (notification.is_read !== true) {
                    item.classList.add("unread");
                }

                const icon = document.createElement("div");
                icon.className = "dana-notification-icon";

                icon.textContent =
                    notification.type === "donation_verified"
                        ? "✓"
                        : "🔔";

                const content = document.createElement("div");
                content.className = "dana-notification-content";

                const title = document.createElement("strong");
                title.textContent =
                    notification.title || "DANA Update";

                const message = document.createElement("p");
                message.textContent =
                    notification.message || "You have a new donation update.";

                const date = document.createElement("small");
                date.textContent =
                    formatNotificationDate(notification.created_at);

                content.append(title, message, date);
                item.append(icon, content);

                item.addEventListener("click", async () => {

                    if (notification.is_read === true) return;

                    try {

                        await updateDoc(
                            doc(db, "donor_notifications", notification.id),
                            {
                                is_read: true
                            }
                        );

                    } catch (error) {

                        console.error("Unable to mark notification as read:", error);

                    }
                });

                notificationList.appendChild(item);
            });
        },

        (error) => {

            console.error("Notification loading error:", error);

            notificationList.textContent =
                "Unable to load notifications. Please try again.";
        }
    );
}

// =====================================
// MARK ALL NOTIFICATIONS AS READ
// =====================================

async function markAllNotificationsRead() {

    const notificationList =
        document.getElementById("danaNotificationList");

    if (!notificationList) return;

    const notificationItems = notificationList.querySelectorAll(
        ".dana-notification-item.unread"
    );

    // Read current donor
    const user = auth.currentUser;

    if (!user) return;

    const notificationQuery = query(
        collection(db, "donor_notifications"),
        where("donor_uid", "==", user.uid)
    );

    try {

        // Get current notifications through the existing listener data
        const { getDocs } = await import(
            "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js"
        );

        const snapshot = await getDocs(notificationQuery);

        const updates = snapshot.docs
            .filter(document => document.data().is_read !== true)
            .map(document => updateDoc(document.ref, {
                is_read: true
            }));

        await Promise.all(updates);

    } catch (error) {

        console.error("Unable to mark all notifications as read:", error);

    }
}

// =====================================
// CHECK LOGIN STATUS
// =====================================

addNotificationStyles();
createNotificationBell();

onAuthStateChanged(auth, async (user) => {

    if (user) {

        if (loginLink) loginLink.hidden = true;
        if (registerLink) registerLink.hidden = true;

        if (dashboardLink) dashboardLink.hidden = false;
        if (logoutLink) logoutLink.hidden = false;
        if (centresLink) centresLink.hidden = false;
        if (historyLink) historyLink.hidden = false;
        if (profileLink) profileLink.hidden = false;

        if (joinDanaLink) {
            joinDanaLink.href = "donor-dashboard.html";
            joinDanaLink.textContent = "Go to My Dashboard";
        }

        // LOAD SAVED DONOR AVATAR
        if (profileAvatar) {

            try {

                const profileRef = doc(db, "donor_profiles", user.uid);

                const profileSnapshot = await getDoc(profileRef);

                const savedAvatar = profileSnapshot.exists()
                    ? profileSnapshot.data().photoURL
                    : "avatar-1";

                profileAvatar.textContent =
                    avatarList[savedAvatar] || "👤";

            } catch (error) {

                console.error("Unable to load navigation avatar:", error);

                profileAvatar.textContent = "👤";
            }
        }

        // LOAD DONOR NOTIFICATIONS
        loadDonorNotifications(user);

    } else {

        if (notificationUnsubscribe) {
            notificationUnsubscribe();
            notificationUnsubscribe = null;
        }

        const notificationWrapper =
            document.getElementById("danaNotificationWrapper");

        if (notificationWrapper) {
            notificationWrapper.remove();
        }

        if (loginLink) loginLink.hidden = false;
        if (registerLink) registerLink.hidden = false;

        if (dashboardLink) dashboardLink.hidden = true;
        if (logoutLink) logoutLink.hidden = true;
        if (centresLink) centresLink.hidden = true;
        if (historyLink) historyLink.hidden = true;
        if (profileLink) profileLink.hidden = true;

        if (joinDanaLink) {
            joinDanaLink.href = "register.html";
            joinDanaLink.textContent = "Join DANA Today";
        }
    }
});

// =====================================
// LOGOUT
// =====================================

if (logoutLink) {

    logoutLink.addEventListener("click", async (event) => {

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
