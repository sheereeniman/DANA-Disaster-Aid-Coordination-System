
import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    query,
    where,
    onSnapshot,
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// =====================================
// DANA - DONOR DASHBOARD
// =====================================

const donorName = document.getElementById("donorName");
const donorEmail = document.getElementById("donorEmail");

const totalDonations = document.getElementById("totalDonations");
const totalAmount = document.getElementById("totalAmount");
const totalQuantity = document.getElementById("totalQuantity");

const latestDonation = document.getElementById("latestDonation");

// NEWS SLIDESHOW ELEMENTS
const newsSlide = document.getElementById("newsSlide");
const newsCategory = document.getElementById("newsCategory");
const newsTitle = document.getElementById("newsTitle");
const newsDescription = document.getElementById("newsDescription");
const newsLink = document.getElementById("newsLink");
const newsPrev = document.getElementById("newsPrev");
const newsNext = document.getElementById("newsNext");
const newsDots = document.getElementById("newsDots");

let newsItems = [];
let currentNewsIndex = 0;
let newsTimer = null;

// =====================================
// CHECK DONOR LOGIN STATUS
// =====================================

onAuthStateChanged(auth, (user) => {

    if (!user) {
        window.location.href = "login.html";
        return;
    }

    // DISPLAY DONOR INFORMATION
    if (donorName) {
        donorName.textContent =
            user.displayName || "Name not available";
    }

    if (donorEmail) {
        donorEmail.textContent =
            user.email || "Email not available";
    }

    // LOAD DONOR CONTRIBUTIONS
    loadDonationOverview(user);

    // LOAD NEWS SLIDESHOW
    loadNewsUpdates();
});

// =====================================
// LOAD DONATION OVERVIEW
// =====================================

function loadDonationOverview(user) {

    const donationQuery = query(
        collection(db, "donation_ledger"),
        where("donor_uid", "==", user.uid)
    );

    onSnapshot(
        donationQuery,
        async (snapshot) => {

            const donations = snapshot.docs.map((document) => ({
                id: document.id,
                ...document.data()
            }));

            // TOTAL NUMBER OF DONATIONS
            const donationCount = donations.length;

            // TOTAL SIMULATED CONTRIBUTION
            const amountSum = donations.reduce(
                (total, donation) =>
                    total + (Number(donation.amount_simulated) || 0),
                0
            );

            // TOTAL QUANTITY DONATED
            const quantitySum = donations.reduce(
                (total, donation) =>
                    total + (Number(donation.quantity_donated) || 0),
                0
            );

            if (totalDonations) {
                totalDonations.textContent = donationCount;
            }

            if (totalAmount) {
                totalAmount.textContent =
                    `RM ${amountSum.toFixed(2)}`;
            }

            if (totalQuantity) {
                totalQuantity.textContent = quantitySum;
            }

            // NO DONATIONS
            if (donations.length === 0) {

                if (latestDonation) {
                    latestDonation.textContent =
                        "You have not made any donations yet.";
                }

                return;
            }

            // SORT DONATIONS BY DATE
            donations.sort((a, b) => {

                const dateA = a.timestamp?.toMillis
                    ? a.timestamp.toMillis()
                    : 0;

                const dateB = b.timestamp?.toMillis
                    ? b.timestamp.toMillis()
                    : 0;

                return dateB - dateA;
            });

            // GET MOST RECENT DONATION
            const latest = donations[0];

            await displayLatestDonation(latest);
        },

        (error) => {

            console.error("Donation overview error:", error);

            if (latestDonation) {
                latestDonation.textContent =
                    "Unable to load donation overview.";
            }
        }
    );
}

// =====================================
// LOAD NEWS UPDATES FROM FIRESTORE
// =====================================

function loadNewsUpdates() {

    if (!newsSlide) return;

    const newsCollection = collection(db, "news_updates");

    onSnapshot(
        newsCollection,
        (snapshot) => {

            newsItems = snapshot.docs
                .map((document) => ({
                    id: document.id,
                    ...document.data()
                }))
                .filter((news) => news.is_active === true);

            // SORT NEWS BY PUBLICATION DATE
            newsItems.sort((a, b) => {

                const dateA = a.published_at?.toMillis
                    ? a.published_at.toMillis()
                    : 0;

                const dateB = b.published_at?.toMillis
                    ? b.published_at.toMillis()
                    : 0;

                return dateB - dateA;
            });

            currentNewsIndex = 0;

            // NO ACTIVE NEWS
            if (newsItems.length === 0) {

                newsCategory.textContent = "DANA UPDATES";
                newsTitle.textContent = "No news updates available";
                newsDescription.textContent =
                    "Please check again later for the latest updates.";

                newsLink.hidden = true;
                newsDots.replaceChildren();

                stopNewsSlideshow();
                return;
            }

            renderNewsSlide();
            startNewsSlideshow();
        },

        (error) => {

            console.error("News loading error:", error);

            newsTitle.textContent =
                "Unable to load news updates";

            newsDescription.textContent =
                "Please refresh the page and try again.";

            newsLink.hidden = true;
        }
    );
}

// =====================================
// DISPLAY CURRENT NEWS SLIDE
// =====================================

function renderNewsSlide() {

    if (newsItems.length === 0) return;

    const news = newsItems[currentNewsIndex];

    // CATEGORY
    if (news.category === "disaster") {
        newsCategory.textContent = "DISASTER NEWS";
    } else {
        newsCategory.textContent = "DANA UPDATES";
    }

    // HEADLINE AND DESCRIPTION
    newsTitle.textContent =
        news.title || "Untitled news update";

    newsDescription.textContent =
        news.description || "Read the latest DANA updates.";

    // NEWS IMAGE
    const imageUrl = getSafeHttpUrl(news.image_url);

    if (imageUrl) {

        newsSlide.style.backgroundImage = `
            linear-gradient(
                90deg,
                rgba(4, 45, 52, 0.94),
                rgba(4, 45, 52, 0.55)
            ),
            url("${imageUrl}")
        `;

    } else {

        newsSlide.style.backgroundImage = "";
    }

    // ARTICLE LINK
    const articleUrl = getSafeHttpUrl(news.article_url);

    if (articleUrl) {

        newsLink.href = articleUrl;
        newsLink.target = "_blank";
        newsLink.rel = "noopener noreferrer";
        newsLink.hidden = false;

    } else {

        newsLink.removeAttribute("href");
        newsLink.hidden = true;
    }

    // UPDATE NAVIGATION DOTS
    renderNewsDots();
}

// =====================================
// VALIDATE NEWS URL
// =====================================

function getSafeHttpUrl(value) {

    if (typeof value !== "string" || !value.trim()) {
        return null;
    }

    try {

        const url = new URL(value);

        if (url.protocol === "https:" || url.protocol === "http:") {
            return url.href;
        }

    } catch (error) {
        return null;
    }

    return null;
}

// =====================================
// CREATE NEWS NAVIGATION DOTS
// =====================================

function renderNewsDots() {

    if (!newsDots) return;

    newsDots.replaceChildren();

    newsItems.forEach((news, index) => {

        const dot = document.createElement("button");

        dot.type = "button";
        dot.className = "news-dot";

        dot.setAttribute(
            "aria-label",
            `Show news ${index + 1}`
        );

        if (index === currentNewsIndex) {
            dot.classList.add("active");
        }

        dot.addEventListener("click", () => {

            currentNewsIndex = index;

            renderNewsSlide();
            restartNewsSlideshow();
        });

        newsDots.appendChild(dot);
    });
}

// =====================================
// NEXT AND PREVIOUS NEWS
// =====================================

function showNextNews() {

    if (newsItems.length <= 1) return;

    currentNewsIndex =
        (currentNewsIndex + 1) % newsItems.length;

    renderNewsSlide();
}

function showPreviousNews() {

    if (newsItems.length <= 1) return;

    currentNewsIndex =
        (currentNewsIndex - 1 + newsItems.length)
        % newsItems.length;

    renderNewsSlide();
}

// =====================================
// AUTOMATIC NEWS SLIDESHOW
// =====================================

function startNewsSlideshow() {

    stopNewsSlideshow();

    if (newsItems.length <= 1) return;

    newsTimer = window.setInterval(() => {
        showNextNews();
    }, 6000);
}

function stopNewsSlideshow() {

    if (newsTimer !== null) {
        window.clearInterval(newsTimer);
        newsTimer = null;
    }
}

function restartNewsSlideshow() {
    startNewsSlideshow();
}

// CONNECT NAVIGATION BUTTONS
if (newsNext) {
    newsNext.addEventListener("click", () => {
        showNextNews();
        restartNewsSlideshow();
    });
}

if (newsPrev) {
    newsPrev.addEventListener("click", () => {
        showPreviousNews();
        restartNewsSlideshow();
    });
}

// =====================================
// DISPLAY LATEST DONATION
// =====================================

async function displayLatestDonation(donation) {

    if (!latestDonation) return;

    let itemName = "Item information unavailable";
    let centreName = "Centre information unavailable";

    // GET SUPPLY REQUEST DETAILS
    if (donation.request_id) {

        try {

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

        } catch (error) {
            console.error("Unable to load item details:", error);
        }
    }

    // GET EVACUATION CENTRE DETAILS
    if (donation.center_id) {

        try {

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

        } catch (error) {
            console.error("Unable to load centre details:", error);
        }
    }

    // FORMAT DONATION DATE
    const donationDate = donation.timestamp?.toDate
        ? donation.timestamp.toDate().toLocaleString("en-MY", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        })
        : "Date unavailable";

    const amount =
        (Number(donation.amount_simulated) || 0).toFixed(2);

    const quantity =
        Number(donation.quantity_donated) || 0;

    const status =
        donation.fulfillment_status || "funded";

    // CREATE DONATION CARD
    const card = document.createElement("article");
    card.className = "profile-card latest-donation-card";

    // TOP ROW
    const top = document.createElement("div");
    top.className = "latest-donation-top";

    const label = document.createElement("span");
    label.className = "eyebrow";
    label.textContent = "LATEST CONTRIBUTION";

    const statusLabel = document.createElement("span");
    statusLabel.className =
        `latest-status ${status.toLowerCase()}`;

    statusLabel.textContent = status;

    top.append(label);

    // MAIN ROW
    const main = document.createElement("div");
    main.className = "latest-donation-main";

    const itemDetails = document.createElement("div");
    itemDetails.className = "latest-item-details";

    const heading = document.createElement("h3");
    heading.textContent = itemName;

    const centre = document.createElement("p");
    centre.textContent = centreName;

    itemDetails.append(heading, centre);

    const contribution = document.createElement("div");
    contribution.className = "latest-contribution";

    const contributionLabel = document.createElement("span");
    contributionLabel.textContent = "Contribution";

    const contributionAmount = document.createElement("strong");
    contributionAmount.textContent = `RM ${amount}`;

    const contributionRow = document.createElement("div");
    contributionRow.className = "latest-contribution-row";

    contributionRow.append(contributionAmount);

    contribution.append(
        contributionLabel,
        contributionRow
    );

    main.append(itemDetails, contribution);

    // BOTTOM ROW
    const bottom = document.createElement("div");
    bottom.className = "latest-donation-bottom";

    const quantityInfo = document.createElement("div");

    const quantityLabel = document.createElement("span");
    quantityLabel.textContent = "Quantity donated";

    const quantityValue = document.createElement("strong");
    quantityValue.textContent =
        `${quantity} ${quantity === 1 ? "unit" : "units"}`;

    quantityInfo.append(quantityLabel, quantityValue);

    const dateInfo = document.createElement("div");

    const dateLabel = document.createElement("span");
    dateLabel.textContent = "Donation date";

    const dateValue = document.createElement("strong");
    dateValue.textContent = donationDate;

    dateInfo.append(dateLabel, dateValue);

    // FULFILMENT STATUS
    const statusInfo = document.createElement("div");

    const statusInfoLabel = document.createElement("span");
    statusInfoLabel.textContent = "Fulfilment status";

    statusInfo.append(statusInfoLabel, statusLabel);

    // Arrange three details along the bottom
    bottom.append(quantityInfo, dateInfo, statusInfo);

    card.append(top, main, bottom);

    latestDonation.replaceChildren(card);
}
