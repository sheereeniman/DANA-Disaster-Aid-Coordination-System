import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc,
    onSnapshot,
    collection,
    serverTimestamp,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// =====================================
// DANA - BULK DONATION SYSTEM
// =====================================

const itemNameElement = document.getElementById("donationItemName");
const categoryElement = document.getElementById("donationCategory");

const neededElement = document.getElementById("quantityNeeded");
const fundedElement = document.getElementById("quantityFunded");
const remainingElement = document.getElementById("quantityRemaining");

const quantityInput = document.getElementById("donationQuantity");
const totalElement = document.getElementById("donationTotal");

const donationForm = document.getElementById("donationForm");
const donationButton = document.getElementById("donationButton");
const donationMessage = document.getElementById("donationMessage");

const anonymousDonationInput = document.getElementById("anonymousDonation");

// =====================================
// DONATION PACKAGE CATALOGUE
// =====================================


const donationPackages = {

    "baby diapers": {
        unit: "diapers",
        unitsPerPackage: 10,
        packagePrice: 15
    },

    "canned sardines": {
        unit: "cans",
        unitsPerPackage: 5,
        packagePrice: 20
    },

    "sardines": {
        unit: "cans",
        unitsPerPackage: 5,
        packagePrice: 20
    },

    "milk formula": {
        unit: "tins",
        unitsPerPackage: 1,
        packagePrice: 45
    },

    "rice": {
        unit: "5kg bags",
        unitsPerPackage: 1,
        packagePrice: 20
    },

    "drinking water": {
        unit: "bottles",
        unitsPerPackage: 12,
        packagePrice: 15
    },

    "hygiene kit": {
        unit: "kits",
        unitsPerPackage: 1,
        packagePrice: 25
    },

    "instant noodles": {
        unit: "packs",
        unitsPerPackage: 5,
        packagePrice: 25
    },

    "biscuits": {
        unit: "packs",
        unitsPerPackage: 5,
        packagePrice: 20
    },

    "cooking oil": {
        unit: "bottles",
        unitsPerPackage: 2,
        packagePrice: 15
    },

    "canned food": {
        unit: "cans",
        unitsPerPackage: 5,
        packagePrice: 20
    }

};


// =====================================
// GET SELECTED REQUEST
// =====================================

const urlParameters = new URLSearchParams(window.location.search);

const centreId = urlParameters.get("centreId");
const requestId = urlParameters.get("requestId");

let selectedPackage = null;
let remainingQuantity = 0;
let requestAvailable = false;

// Extra information shown below the quantity field
const packageInfo = document.createElement("p");
packageInfo.className = "donation-note";
quantityInput.insertAdjacentElement("afterend", packageInfo);


// =====================================
// CHECK DONOR LOGIN
// =====================================

onAuthStateChanged(auth, (user) => {

    // Check whether the donation URL is valid
    if (!centreId || !requestId) {
        showError("Invalid donation request. Please return to the evacuation centre.");
        return;
    }

    // If donor is not logged in, redirect to login
    if (!user) {

        const returnTo = encodeURIComponent(
            window.location.href
        );

        window.location.href =
            `login.html?returnTo=${returnTo}`;

        return;
    }

    // Logged-in donor can continue
    loadSelectedRequest();

});


// =====================================
// LOAD REQUEST FROM FIRESTORE
// =====================================

function loadSelectedRequest() {

    const requestReference = doc(
        db,
        "supply_request",
        requestId
    );

    onSnapshot(
        requestReference,

        (snapshot) => {

            if (!snapshot.exists()) {
                itemNameElement.textContent = "Request unavailable";
                showError("This supply request could not be found.");
                return;
            }

            const item = snapshot.data();

            if (item.center_id !== centreId) {
                itemNameElement.textContent = "Request unavailable";
                showError("This request does not belong to the selected centre.");
                return;
            }

            const itemName = item.item_name || "Supply Item";
            const category = item.category || "General";

            const needed = Math.max(
                0,
                Number(item.quantity_needed) || 0
            );

            const funded = Math.max(
                0,
                Number(item.quantity_funded) || 0
            );

            remainingQuantity = Math.max(0, needed - funded);

            itemNameElement.textContent = itemName;
            categoryElement.textContent = category;

            neededElement.textContent = needed;
            fundedElement.textContent = funded;
            remainingElement.textContent = remainingQuantity;

            // The PPS Manager's request record is the source of truth for
            // unit and unit_price. This supports newly created/custom items.
            const normalizedName = itemName.toLowerCase().trim();
            const legacyPackage = donationPackages[normalizedName];
            const savedUnitPrice = Number(item.unit_price);

            if (Number.isFinite(savedUnitPrice) && savedUnitPrice > 0) {
                selectedPackage = {
                    unit: item.unit || legacyPackage?.unit || "units",
                    unitPrice: savedUnitPrice
                };
            } else if (legacyPackage) {
                // Backward compatibility for older requests created before
                // unit_price was stored in Firestore.
                selectedPackage = {
                    unit: legacyPackage.unit,
                    unitPrice: legacyPackage.packagePrice / legacyPackage.unitsPerPackage
                };
            } else {
                selectedPackage = null;
                requestAvailable = false;
                itemNameElement.textContent = itemName;
                showError("This request has no valid price per unit. Ask the PPS Manager to edit the request and save a unit price.");
                return;
            }

            if (remainingQuantity < 1) {
                selectedPackage = null;
                requestAvailable = false;
                itemNameElement.textContent = itemName;
                showError("This request is already fully funded or has no remaining quantity.");
                return;
            }

            requestAvailable = true;
            const maximumUnits = Math.floor(remainingQuantity);

            quantityInput.min = 1;
            quantityInput.max = maximumUnits;
            quantityInput.step = 1;
            quantityInput.value = 1;
            quantityInput.disabled = false;
            donationButton.disabled = false;

            itemNameElement.textContent = itemName;
            packageInfo.textContent =
                `RM ${selectedPackage.unitPrice.toFixed(2)} per ${selectedPackage.unit} • Maximum ${maximumUnits} ${selectedPackage.unit} available.`;

            updateDonationTotal();

            donationMessage.textContent = "";

        },

        (error) => {
            console.error("Request loading error:", error);
            showError("Unable to load this supply request.");
        }
    );

}

// =====================================
// CALCULATE SIMULATED CONTRIBUTION
// =====================================

function updateDonationTotal() {

    if (!selectedPackage || !requestAvailable) return;

    let quantity = Number(quantityInput.value);

    if (!Number.isInteger(quantity) || quantity < 1) {
        totalElement.textContent = "RM 0.00";
        return;
    }

    const maximumUnits = Math.floor(remainingQuantity);
    if (quantity > maximumUnits) {
        quantity = maximumUnits;
        quantityInput.value = maximumUnits;
    }

    const totalAmount = quantity * selectedPackage.unitPrice;
    totalElement.textContent = `RM ${totalAmount.toFixed(2)}`;
    packageInfo.textContent =
        `${quantity} ${selectedPackage.unit} × RM ${selectedPackage.unitPrice.toFixed(2)} each • Maximum ${maximumUnits} ${selectedPackage.unit} available.`;
}

quantityInput.addEventListener("input", updateDonationTotal);

// =====================================
// DONATION FORM VALIDATION
// =====================================


donationForm.addEventListener("submit", (event) => {

    event.preventDefault();

    if (!requestAvailable || !selectedPackage) {
        showError("This donation request is currently unavailable.");
        return;
    }

    const totalItems = Number(quantityInput.value);

    if (!Number.isInteger(totalItems) || totalItems < 1 || totalItems > remainingQuantity) {
        showError("Please select a valid quantity within the remaining request amount.");
        return;
    }

    const totalAmount = totalItems * selectedPackage.unitPrice;

    // Prepare the confirmation details
    document.getElementById("confirmItemName").textContent =
        itemNameElement.textContent;
    document.getElementById("confirmQuantity").textContent =
        `${totalItems} ${selectedPackage.unit}`;

    document.getElementById("confirmAmount").textContent =
        `RM ${totalAmount.toFixed(2)}`;

    // Show confirmation and hide the selection form
    donationForm.hidden = true;

    document.getElementById("donationConfirmation").hidden = false;

});

document.getElementById("backToDonationButton")
    .addEventListener("click", () => {

        donationForm.hidden = false;

        document.getElementById("donationConfirmation").hidden = true;

    });


// =====================================
// DANA - SIMULATED PAYMENT TERMINAL
// =====================================

const confirmation = document.getElementById("donationConfirmation");
const paymentTerminal = document.getElementById("paymentTerminal");
const paymentSuccess = document.getElementById("paymentSuccess");

const confirmDonationButton = document.getElementById("confirmDonationButton");
const backToConfirmationButton = document.getElementById("backToConfirmationButton");
const payNowButton = document.getElementById("payNowButton");

const paymentTotal = document.getElementById("paymentTotal");
const paymentMessage = document.getElementById("paymentMessage");

const paymentMethodDetails = document.getElementById("paymentMethodDetails");
const paymentMethodTitle = document.getElementById("paymentMethodTitle");
const paymentMethodDescription = document.getElementById("paymentMethodDescription");

const paymentSuccessDescription = document.getElementById("paymentSuccessDescription");

let selectedPaymentMethod = "";

// Payment method descriptions
const paymentMethods = {
    "FPX Banking": {
        title: "Online Banking Simulation",
        description: "Your simulated FPX banking payment is ready to process."
    },
    "Credit / Debit Card": {
        title: "Card Payment Simulation",
        description: "Your simulated card payment is ready to process."
    },
    "E-Wallet": {
        title: "E-Wallet Simulation",
        description: "Your simulated e-wallet payment is ready to process."
    },
    "QR Payment": {
        title: "QR Payment Simulation",
        description: "Your simulated QR payment is ready to process."
    }
};

// Move from donation review to payment terminal
confirmDonationButton.addEventListener("click", () => {

    const currentUser = auth.currentUser;

    if (!currentUser) {
        window.location.href =
            `login.html?returnTo=${encodeURIComponent(window.location.href)}`;
        return;
    }

    if (!requestAvailable || !selectedPackage) {
        document.getElementById("confirmationMessage").textContent =
            "This supply request is no longer available.";
        return;
    }

    const totalItems = Number(quantityInput.value);

    if (!Number.isInteger(totalItems) || totalItems < 1 || totalItems > remainingQuantity) {
        document.getElementById("confirmationMessage").textContent =
            "Please select a valid quantity within the remaining request amount.";
        return;
    }

    const totalAmount = totalItems * selectedPackage.unitPrice;

    paymentTotal.textContent = `RM ${totalAmount.toFixed(2)}`;

    confirmation.hidden = true;
    paymentTerminal.hidden = false;

    paymentMessage.textContent = "";
    selectedPaymentMethod = "";

    payNowButton.disabled = true;

    document.querySelectorAll('input[name="paymentMethod"]').forEach(input => {
        input.checked = false;
    });

    paymentMethodDetails.hidden = true;
});

// Choose a payment method
document.querySelectorAll('input[name="paymentMethod"]').forEach(input => {

    input.addEventListener("change", () => {

        selectedPaymentMethod = input.value;

        const method = paymentMethods[selectedPaymentMethod];

        if (!method) return;

        paymentMethodTitle.textContent = method.title;
        paymentMethodDescription.textContent = method.description;

        paymentMethodDetails.hidden = false;
        paymentMessage.textContent = "";

        payNowButton.disabled = false;

        payNowButton.textContent = "Proceed to Simulated Payment";
    });

});

// Return to donation review
backToConfirmationButton.addEventListener("click", () => {

    paymentTerminal.hidden = true;
    confirmation.hidden = false;

    paymentMessage.textContent = "";

});

// =====================================
// PROCESS SIMULATED PAYMENT
// =====================================

payNowButton.addEventListener("click", async () => {

    const currentUser = auth.currentUser;

    if (!currentUser) {
        paymentMessage.textContent = "Please log in before proceeding.";
        return;
    }

    if (!selectedPaymentMethod) {
        paymentMessage.textContent = "Please select a payment method.";
        return;
    }

    if (!requestAvailable || !selectedPackage) {
        paymentMessage.textContent = "This supply request is no longer available.";
        return;
    }

    const totalItems = Number(quantityInput.value);

    if (!Number.isInteger(totalItems) || totalItems < 1 || totalItems > remainingQuantity) {
        paymentMessage.textContent = "Please select a valid quantity within the remaining request amount.";
        return;
    }

    const totalAmount = totalItems * selectedPackage.unitPrice;

    payNowButton.disabled = true;
    payNowButton.textContent = "Processing Payment...";

    paymentMessage.style.color = "#32815A";
    paymentMessage.textContent = "Please wait while your simulated payment is processed.";

    try {

        // Simulate a short payment-processing delay
        await new Promise(resolve => setTimeout(resolve, 1800));

        const requestReference = doc(
            db,
            "supply_request",
            requestId
        );

        const ledgerReference = doc(
            collection(db, "donation_ledger")
        );

        // Record the donation using an atomic Firestore transaction
        await runTransaction(db, async (transaction) => {

            const requestSnapshot = await transaction.get(requestReference);

            if (!requestSnapshot.exists()) {
                throw new Error("Supply request no longer exists.");
            }

            const requestData = requestSnapshot.data();

            const needed = Number(requestData.quantity_needed);
            const funded = Number(requestData.quantity_funded || 0);

            const remaining = Math.max(0, needed - funded);

            if (totalItems > remaining) {
                throw new Error(
                    "The remaining quantity is no longer sufficient. Please review your donation."
                );
            }

            const newFundedQuantity = funded + totalItems;

            const newStatus = newFundedQuantity >= needed
                ? "fulfilled"
                : "partially funded";

            // Update the supply request
            transaction.update(requestReference, {
                quantity_funded: newFundedQuantity,
                request_status: newStatus,
                last_donation_id: ledgerReference.id
            });

            // Save the donation record
            transaction.set(ledgerReference, {

                center_id: centreId,
                request_id: requestId,

                amount_simulated: totalAmount,
                quantity_donated: totalItems,

                // Keep the real donor identity in the private record
                donor_name: currentUser.displayName || "DANA Donor",
                donor_uid: currentUser.uid,

                // Public identity settings
                is_anonymous: anonymousDonationInput?.checked === true,

                public_donor_name: anonymousDonationInput?.checked === true
                    ? "Anonymous Donor"
                    : (currentUser.displayName || "DANA Donor"),
                fulfillment_status: "funded",
                payment_method: selectedPaymentMethod,

                timestamp: serverTimestamp()

            });

        });


        // Prepare the printable simulated contribution receipt.
        let receiptCentreName = "Selected Evacuation Centre";

        try {
            const centreSnapshot = await getDoc(
                doc(db, "evacuation_center", centreId)
            );

            if (centreSnapshot.exists()) {
                const centreData = centreSnapshot.data();

                receiptCentreName =
                    centreData.centre_name ||
                    centreData.center_name ||
                    centreData.name ||
                    receiptCentreName;
            }
        } catch (centreError) {
            console.warn("Could not load centre name for receipt:", centreError);
        }

        // Transaction reference
        document.getElementById("receiptReference").textContent =
            ledgerReference.id;

        // Donation date
        document.getElementById("receiptDate").textContent =
            new Date().toLocaleString("en-MY", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            });

        // Donor information
        document.getElementById("receiptDonor").textContent =
            currentUser.displayName || currentUser.email || "DANA Donor";

        // Evacuation centre
        document.getElementById("receiptCentre").textContent =
            receiptCentreName;

        // Donation item
        document.getElementById("receiptItem").textContent =
            itemNameElement.textContent;

        // Quantity donated
        document.getElementById("receiptQuantity").textContent =
            `${totalItems} ${selectedPackage.unit}`;

        // Payment method
        document.getElementById("receiptMethod").textContent =
            selectedPaymentMethod;

        // Contribution amount
        document.getElementById("receiptAmount").textContent =
            `RM ${totalAmount.toFixed(2)}`;

        // Donation status
        document.getElementById("receiptStatus").textContent =
            "Funded";

        paymentSuccessDescription.textContent =
            `Your simulated contribution of RM ${totalAmount.toFixed(2)} has been successfully recorded. Thank you for supporting this community.`;


        paymentTerminal.hidden = true;
        paymentSuccess.hidden = false;

    } catch (error) {

        console.error("Simulated payment error:", error);

        paymentMessage.style.color = "#C83B3D";
        paymentMessage.textContent =
            error.message || "Unable to process your simulated payment.";

        payNowButton.disabled = false;
        payNowButton.textContent = "Try Again";

    }

});


// =====================================
// ERROR MESSAGE
// =====================================

function showError(message) {

    requestAvailable = false;

    packageInfo.textContent = message;

    quantityInput.disabled = true;
    donationButton.disabled = true;

    donationMessage.style.color = "#C83B3D";
    donationMessage.textContent = message;

}

// Print the receipt or save it as PDF
document.getElementById("printReceiptButton")?.addEventListener("click", () => {
    window.print();
});