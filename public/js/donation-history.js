
import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    onSnapshot,
    query,
    where,
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// =====================================
// DANA - DONATION HISTORY
// =====================================

const historyGrid = document.getElementById("donationHistoryGrid");

const historyTotalDonations = document.getElementById("historyTotalDonations");

const historyTotalAmount = document.getElementById("historyTotalAmount");

const historyTotalQuantity = document.getElementById("historyTotalQuantity");

// =====================================
// CHECK DONOR LOGIN
// =====================================

onAuthStateChanged(auth, (user) => {

    if (!user) {
        window.location.href = "login.html";
        return;
    }

    loadDonationHistory(user);
});

// =====================================
// FORMAT DONATION DATE
// =====================================

function formatDonationDate(timestamp) {

    if (!timestamp?.toDate) {
        return "Date unavailable";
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
// FORMAT FULFILMENT STATUS
// =====================================

function formatStatus(status) {

    const normalised = String(status || "funded").toLowerCase();

    const statusLabels = {
        funded: "Funded",
        dispatched: "Dispatched",
        received: "Received"
    };

    return {
        label: statusLabels[normalised] || "Funded",
        className: statusLabels[normalised] ? normalised : "funded"
    };
}

// =====================================
// FORMAT VERIFICATION STATUS
// =====================================

function formatVerificationStatus(status) {

    const normalised = String(status || "pending").toLowerCase();

    const statusLabels = {
        pending: "Pending Verification",
        verified: "Verified"
    };

    return {
        label: statusLabels[normalised] || "Pending Verification",
        className: statusLabels[normalised] ? normalised : "pending"
    };
}

// =====================================
// UPDATE DONATION SUMMARY
// =====================================

function updateDonationSummary(donations) {

    const totalCount = donations.length;

    const totalAmount = donations.reduce(
        (total, donation) =>
            total + (Number(donation.amount_simulated) || 0),
        0
    );

    const totalQuantity = donations.reduce(
        (total, donation) =>
            total + (Number(donation.quantity_donated) || 0),
        0
    );

    if (historyTotalDonations) {
        historyTotalDonations.textContent = totalCount;
    }

    if (historyTotalAmount) {
        historyTotalAmount.textContent =
            `RM ${totalAmount.toFixed(2)}`;
    }

    if (historyTotalQuantity) {
        historyTotalQuantity.textContent = totalQuantity;
    }
}

// =====================================
// LOAD DONATION HISTORY
// =====================================

function loadDonationHistory(user) {

    if (!historyGrid) return;

    const donationQuery = query(
        collection(db, "donation_ledger"),
        where("donor_uid", "==", user.uid)
    );

    onSnapshot(donationQuery, async (snapshot) => {

        const sortedDocs = [...snapshot.docs].sort((a, b) => {

            const dateA = a.data().timestamp?.toMillis?.() || 0;
            const dateB = b.data().timestamp?.toMillis?.() || 0;

            return dateB - dateA;
        });

        const donations = sortedDocs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        // UPDATE SUMMARY
        updateDonationSummary(donations);

        // NO DONATIONS
        if (donations.length === 0) {

            historyGrid.innerHTML = `
                <div class="profile-card no-donations">
                    <h3>No donations yet</h3>
                    <p>
                        Your contributions will appear here
                        after you support an evacuation centre.
                    </p>
                    <a href="evacuation-centres.html"
                       class="btn btn-primary">
                        Explore Centres
                    </a>
                </div>
            `;

            return;
        }

        historyGrid.innerHTML =
            "<p>Loading donation details...</p>";

        try {

            const donationCards = await Promise.all(
                sortedDocs.map(async (donationDoc) => {

                    const donation = donationDoc.data();

                    let itemName = "Item information unavailable";
                    let centreName = "Centre information unavailable";

                    // GET SUPPLY REQUEST DETAILS
                    if (donation.request_id) {

                        const requestRef = doc(
                            db,
                            "supply_request",
                            donation.request_id
                        );

                        const requestSnap = await getDoc(requestRef);

                        if (requestSnap.exists()) {
                            itemName =
                                requestSnap.data().item_name || itemName;
                        }
                    }

                    // GET EVACUATION CENTRE DETAILS
                    if (donation.center_id) {

                        const centreRef = doc(
                            db,
                            "evacuation_center",
                            donation.center_id
                        );

                        const centreSnap = await getDoc(centreRef);

                        if (centreSnap.exists()) {
                            centreName =
                                centreSnap.data().center_name || centreName;
                        }
                    }

                    // DONATION DETAILS
                    const amount =
                        Number(donation.amount_simulated) || 0;

                    const quantity =
                        Number(donation.quantity_donated) || 0;

                    const date = formatDonationDate(
                        donation.timestamp
                    );

                    const status = formatStatus(
                        donation.fulfillment_status
                    );

                    const verificationStatus = formatVerificationStatus(
                        donation.verification_status
                    );

                    // CREATE DONATION CARD
                    const card = document.createElement("article");

                    card.className = "donation-record-card";

                    card.innerHTML = `
                        <div class="donation-record-top">

                            <div>
                                <span class="eyebrow">
                                    DONATION CONTRIBUTION
                                </span>

                                <h3 class="donation-item-name"></h3>

                                <p class="donation-centre-name"></p>
                            </div>

                            <div class="donation-amount">
                                <span>Contribution</span>
                                <strong></strong>
                            </div>

                        </div>

                        <div class="donation-record-divider"></div>

                        <div class="donation-record-bottom">

                        <div class="donation-detail">
                            <span>Quantity donated</span>
                            <strong class="donation-quantity"></strong>
                        </div>

                        <div class="donation-detail">
                            <span>Donation date</span>
                            <strong class="donation-date"></strong>
                        </div>

                        <div class="donation-detail">
                            <span>Verification status</span>
                            <span class="donation-verification-status"></span>
                        </div>

                        <div class="donation-detail">
                            <span>Fulfilment status</span>
                            <span class="donation-status"></span>
                        </div>

                    </div>

                        <div class="donation-receipt-action"
                             style="display:flex; justify-content:flex-end; margin-top:20px;">

                            <button type="button"
                                    class="btn btn-outline donation-print-button">
                                Print Receipt
                            </button>

                        </div>
                    `;

                    // INSERT DATABASE TEXT SAFELY
                    card.querySelector(".donation-item-name")
                        .textContent = itemName;

                    card.querySelector(".donation-centre-name")
                        .textContent = centreName;

                    card.querySelector(".donation-amount strong")
                        .textContent = `RM ${amount.toFixed(2)}`;

                    card.querySelector(".donation-quantity")
                        .textContent =
                        `${quantity} ${quantity === 1 ? "unit" : "units"}`;

                    card.querySelector(".donation-date")
                        .textContent = date;

                    const statusBadge =
                        card.querySelector(".donation-status");

                    statusBadge.textContent = status.label;

                    statusBadge.className =
                        `donation-status status-${status.className}`;

                    const verificationBadge =
                        card.querySelector(".donation-verification-status");

                    verificationBadge.textContent = verificationStatus.label;

                    verificationBadge.className =
                        `donation-verification-status verification-${verificationStatus.className}`;

                    // CONNECT THIS CARD TO ITS OWN RECEIPT
                    const printButton =
                        card.querySelector(".donation-print-button");

                    printButton.addEventListener("click", () => {

                        printDonationReceipt(
                            {
                                ...donation,
                                id: donationDoc.id
                            },
                            {
                                itemName,
                                centreName
                            },
                            user
                        );

                    });

                    return card;
                })
            );

            historyGrid.replaceChildren(...donationCards);

        } catch (error) {

            console.error("Donation history error:", error);

            historyGrid.textContent =
                "Unable to load donation details. Please try again.";
        }

    }, (error) => {

        console.error("Donation history listener error:", error);

        historyGrid.textContent =
            "Unable to load donation history. Please try again.";
    });
}

// =====================================
// PRINT INDIVIDUAL DONATION RECEIPT
// =====================================

function escapeReceiptText(value) {

    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function printDonationReceipt(donation, details, user) {

    const printWindow = window.open(
        "",
        "_blank",
        "width=850,height=900"
    );

    if (!printWindow) {
        alert("Please allow pop-ups to print your donation receipt.");
        return;
    }

    const donorName =
        user.displayName || user.email || "DANA Donor";

    const receiptDate = formatDonationDate(donation.timestamp);

    const amount = Number(donation.amount_simulated) || 0;

    const quantity = Number(donation.quantity_donated) || 0;

    const status = formatStatus(donation.fulfillment_status);

    const verificationStatus = formatVerificationStatus(
        donation.verification_status
    );

    const receiptFields = [
        ["Transaction Reference", donation.id],
        ["Date", receiptDate],
        ["Donor", donorName],
        ["Evacuation Centre", details.centreName],
        ["Supply Item", details.itemName],
        ["Quantity", `${quantity} ${quantity === 1 ? "unit" : "units"}`],
        ["Payment Method (Simulation)", donation.payment_method || "Not recorded"],
        ["Verification Status", verificationStatus.label],
        ["Fulfilment Status", status.label]
    ];

    const rows = receiptFields.map(([label, value]) => `
        <div class="receipt-row">
            <span>${escapeReceiptText(label)}</span>
            <strong>${escapeReceiptText(value)}</strong>
        </div>
    `).join("");

    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="en">

        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">

            <title>DANA Simulated Contribution Receipt</title>

            <style>

                * {
                    box-sizing: border-box;
                }

                body {
                    margin: 0;
                    padding: 35px;
                    font-family: Arial, sans-serif;
                    color: #173b4a;
                    background: #ffffff;
                }

                .receipt {
                    max-width: 700px;
                    margin: auto;
                    border: 1px solid #d7e5e9;
                    padding: 30px;
                    border-radius: 12px;
                }

                .brand {
                    font-size: 30px;
                    font-weight: bold;
                    color: #173b4a;
                }

                .brand span {
                    color: #0b9fb2;
                }

                .brand small {
                    display: block;
                    margin-top: 5px;
                    font-size: 10px;
                    letter-spacing: 2px;
                    color: #64808d;
                }

                h2 {
                    margin-top: 28px;
                    font-size: 23px;
                }

                .intro {
                    color: #617b87;
                    line-height: 1.6;
                    margin-bottom: 25px;
                }

                .receipt-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: 20px;
                    padding: 14px 0;
                    border-bottom: 1px solid #e5eef1;
                }

                .receipt-row span {
                    flex: 1;
                    color: #617b87;
                }

                .receipt-row strong {
                    flex: 1;
                    text-align: right;
                    overflow-wrap: anywhere;
                }

                .total {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 15px;
                    margin-top: 18px;
                    padding: 18px;
                    background: #eaf9fb;
                    border-radius: 10px;
                }

                .total strong {
                    color: #079db0;
                    font-size: 23px;
                }

                .disclaimer {
                    margin-top: 25px;
                    padding: 15px;
                    background: #fff8e8;
                    border: 1px solid #f0dfb7;
                    border-radius: 8px;
                    color: #725b2d;
                    font-size: 12px;
                    line-height: 1.7;
                }

                .print-button {
                    display: block;
                    margin: 25px auto 0;
                    padding: 13px 25px;
                    border: 0;
                    border-radius: 8px;
                    background: #0b9fb2;
                    color: white;
                    font-size: 15px;
                    cursor: pointer;
                }

                @media print {

                    @page {
                        size: A4;
                        margin: 15mm;
                    }

                    body {
                        padding: 0;
                    }

                    .receipt {
                        border: none;
                        padding: 0;
                    }

                    .print-button {
                        display: none;
                    }
                }

            </style>
        </head>

        <body>

            <div class="receipt">

                <div class="brand">
                    DANA<span>.</span>
                    <small>DISASTER AID COORDINATION SYSTEM</small>
                </div>

                <h2>Simulated Contribution Receipt</h2>

                <p class="intro">
                    This document records a simulated contribution
                    in the DANA system.
                </p>

                ${rows}

                <div class="total">
                    <span>Simulated Contribution</span>
                    <strong>RM ${amount.toFixed(2)}</strong>
                </div>

                <div class="disclaimer">
                    IMPORTANT: No real payment was processed and no money
                    was collected. This is a system-generated simulated
                    contribution record only. It is not an actual payment
                    receipt, proof of funds transferred, or a
                    tax-deductible donation receipt.
                </div>

                <button class="print-button" onclick="window.print()">
                    Print / Save as PDF
                </button>

            </div>

        </body>
        </html>
    `);

    printWindow.document.close();
}
