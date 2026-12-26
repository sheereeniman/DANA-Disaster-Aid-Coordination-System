
import { db } from "./firebase.js";

import {
    doc,
    collection,
    query,
    where,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// =====================================
// DANA - CENTRE DETAILS PAGE
// =====================================

// GET CENTRE ID FROM URL
const urlParams = new URLSearchParams(window.location.search);
const centreId = urlParams.get("id");

// PAGE ELEMENTS
const centreName = document.getElementById("centreName");
const centreDistrict = document.getElementById("centreDistrict");
const victimCount = document.getElementById("victimCount");
const familyCount = document.getElementById("familyCount");
const needsGrid = document.getElementById("needsGrid");


// =====================================
// ESCAPE DATABASE TEXT
// =====================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// =====================================
// CHECK CENTRE ID
// =====================================

if (!centreId) {

    if (centreName) centreName.textContent = "Centre not found";

    if (centreDistrict) {
        centreDistrict.textContent = "No evacuation centre was selected.";
    }

    if (needsGrid) {
        needsGrid.textContent =
            "Please return and select an evacuation centre.";
    }

} else {

    // =====================================
    // LOAD CENTRE INFORMATION
    // =====================================

    onSnapshot(
        doc(db, "evacuation_center", centreId),

        snapshot => {

            if (!snapshot.exists()) {

                centreName.textContent = "Centre not found";
                centreDistrict.textContent =
                    "This evacuation centre is unavailable.";

                return;
            }

            const data = snapshot.data();

            centreName.textContent =
                data.center_name || "Unnamed Centre";

            centreDistrict.textContent =
                data.district || "District unavailable";

            victimCount.textContent =
                Number(data.total_victim) || 0;

            familyCount.textContent =
                Number(data.total_family) || 0;
        },

        error => {

            console.error("Centre error:", error);

            centreName.textContent =
                "Unable to load centre information.";
        }
    );


    // =====================================
    // LOAD SUPPLY REQUESTS
    // =====================================

    const requestsQuery = query(
        collection(db, "supply_request"),
        where("center_id", "==", centreId)
    );

    onSnapshot(
        requestsQuery,

        snapshot => {

            if (snapshot.empty) {

                needsGrid.innerHTML = `
                    <p class="loading-message">
                        No supply requests are available for this centre.
                    </p>
                `;

                return;
            }

            needsGrid.innerHTML = "";

            snapshot.docs.forEach(documentSnapshot => {

                const item = documentSnapshot.data();

                // ITEM INFORMATION
                const itemName = escapeHTML(item.item_name || "Supply item");
                const category = escapeHTML(item.category || "General");

                // QUANTITIES
                const needed = Math.max(
                    0,
                    Number(item.quantity_needed) || 0
                );

                const funded = Math.max(
                    0,
                    Number(item.quantity_funded) || 0
                );

                const remaining = Math.max(0, needed - funded);

                // FUNDING PERCENTAGE
                const percentage = needed > 0
                    ? Math.min(100, Math.round((funded / needed) * 100))
                    : 0;

                // CALCULATE STATUS
                let status = "Pending";
                let statusClass = "pending";

                if (needed > 0 && funded >= needed) {
                    status = "Fully Funded";
                    statusClass = "fulfilled";
                } else if (funded > 0) {
                    status = "Partially Funded";
                    statusClass = "partial";
                }

                // DONATION LINK
                const donationLink =
                    `donation.html?centreId=${encodeURIComponent(centreId)}&requestId=${encodeURIComponent(documentSnapshot.id)}`;

                // CREATE SUPPLY CARD
                const card = document.createElement("article");
                card.className = "need-card";

                card.innerHTML = `
                    <div class="need-card-top">

                        <span class="need-category">
                            ${category}
                        </span>

                        <span class="need-status ${statusClass}">
                            ${status}
                        </span>

                    </div>

                    <h3 class="need-item-name">
                        ${itemName}
                    </h3>

                    <div class="need-quantity-grid">

                        <div class="need-quantity">
                            <strong>${needed}</strong>
                            <span>Quantity Needed</span>
                        </div>

                        <div class="need-quantity">
                            <strong>${funded}</strong>
                            <span>Quantity Funded</span>
                        </div>

                        <div class="need-quantity">
                            <strong>${remaining}</strong>
                            <span>Remaining</span>
                        </div>

                    </div>

                    <div class="need-progress-section">

                        <div class="need-progress-heading">
                            <span>Funding Progress</span>
                            <strong>${percentage}%</strong>
                        </div>

                        <div class="need-progress-track">
                            <div
                                class="need-progress-fill"
                                style="width: ${percentage}%">
                            </div>
                        </div>

                    </div>

                    <a
                        href="${donationLink}"
                        class="btn btn-primary need-support-button"
                        ${remaining === 0 ? "aria-disabled=\"true\"" : ""}
                    >
                        ${remaining === 0 ? "Fully Supported" : "Support This Item"}
                    </a>
                `;

                // Disable support link for fulfilled requests
                if (remaining === 0) {
                    const supportButton = card.querySelector(
                        ".need-support-button"
                    );

                    supportButton.removeAttribute("href");
                    supportButton.classList.add("need-button-disabled");
                }

                needsGrid.appendChild(card);
            });

        },

        error => {

            console.error("Supply request error:", error);

            needsGrid.innerHTML = `
                <p class="loading-message">
                    Unable to load supply requests. Please try again.
                </p>
            `;
        }
    );
}
