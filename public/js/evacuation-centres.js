
import { db } from "./firebase.js";

import {
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// =====================================
// DANA - EVACUATION CENTRES PAGE
// =====================================

const centreGrid = document.getElementById("dashboardCentreGrid");

const centreSearchInput = document.getElementById("centreSearchInput");
const centreDistrictFilter = document.getElementById("centreDistrictFilter");

let centresData = [];
let requestsData = [];

let centresLoaded = false;
let requestsLoaded = false;

// =====================================
// POPULATE DISTRICT FILTER
// =====================================

function populateDistrictFilter() {

    if (!centreDistrictFilter) return;

    const selectedDistrict = centreDistrictFilter.value;

    const districts = [
        ...new Set(
            centresData
                .map(({ data: centre }) => centre.district?.trim())
                .filter(Boolean)
        )
    ].sort((a, b) => a.localeCompare(b));

    centreDistrictFilter.innerHTML = `
        <option value="all">All Districts</option>
    `;

    districts.forEach(district => {

        const option = document.createElement("option");

        option.value = district;
        option.textContent = district;

        centreDistrictFilter.appendChild(option);

    });

    if (districts.includes(selectedDistrict)) {
        centreDistrictFilter.value = selectedDistrict;
    }
}

// =====================================
// FILTER EVACUATION CENTRES
// =====================================

function getFilteredCentres() {

    const searchTerm = centreSearchInput?.value
        .trim()
        .toLowerCase() || "";

    const selectedDistrict = centreDistrictFilter?.value || "all";

    return centresData.filter(({ data: centre }) => {

        const centreName = (centre.center_name || "").toLowerCase();
        const district = (centre.district || "").toLowerCase();

        const matchesSearch =
            centreName.includes(searchTerm) ||
            district.includes(searchTerm);

        const matchesDistrict =
            selectedDistrict === "all" ||
            district === selectedDistrict.toLowerCase();

        return matchesSearch && matchesDistrict;

    });
}

// =====================================
// RENDER EVACUATION CENTRES
// =====================================

function renderEvacuationCentres() {

    if (!centreGrid || !centresLoaded || !requestsLoaded) return;

    centreGrid.innerHTML = "";

    const filteredCentres = getFilteredCentres();

    if (filteredCentres.length === 0) {

        const emptyMessage = document.createElement("p");

        emptyMessage.textContent = centresData.length === 0
            ? "No evacuation centres available."
            : "No centres match your search or selected district.";

        centreGrid.appendChild(emptyMessage);
        return;
    }

    filteredCentres.forEach(({ id, data: centre }) => {

        // GET SUPPLY REQUESTS FOR THIS CENTRE
        const centreRequests = requestsData.filter(
            request => request.center_id === id
        );

        // =====================================
        // REQUEST COUNTS
        // =====================================

        const totalRequests = centreRequests.length;

        const fullyFunded = centreRequests.filter(request => {
            const needed = Number(request.quantity_needed) || 0;
            const funded = Number(request.quantity_funded) || 0;

            return needed > 0 && funded >= needed;
        }).length;

        const partiallyFunded = centreRequests.filter(request => {
            const needed = Number(request.quantity_needed) || 0;
            const funded = Number(request.quantity_funded) || 0;

            return funded > 0 && funded < needed;
        }).length;

        const pendingRequests = centreRequests.filter(request => {
            const funded = Number(request.quantity_funded) || 0;

            return funded === 0;
        }).length;

        const awaitingSupport = centreRequests.filter(request => {
            const needed = Number(request.quantity_needed) || 0;
            const funded = Number(request.quantity_funded) || 0;

            return funded < needed;
        }).length;


        // =====================================
        // OVERALL FUNDING PROGRESS
        // =====================================

        const totalNeeded = centreRequests.reduce(
            (total, request) =>
                total + (Number(request.quantity_needed) || 0),
            0
        );

        const totalFunded = centreRequests.reduce(
            (total, request) =>
                total + (Number(request.quantity_funded) || 0),
            0
        );

        const fundingPercentage = totalNeeded > 0
            ? Math.min(100, Math.round((totalFunded / totalNeeded) * 100))
            : 0;


        // =====================================
        // CREATE CENTRE CARD
        // =====================================

        const card = document.createElement("article");
        card.className = "centre-card";


        // =====================================
        // TOP LEFT: CENTRE INFORMATION
        // =====================================

        const centreTitleArea = document.createElement("div");
        centreTitleArea.className = "centre-title-area";

        const title = document.createElement("h3");
        title.textContent = centre.center_name || "Evacuation Centre";

        const centreInfo = document.createElement("div");
        centreInfo.className = "centre-info";

        const district = document.createElement("p");
        district.textContent = centre.district || "District not available";

        const victims = document.createElement("p");
        victims.textContent = `Victims: ${centre.total_victim ?? 0}`;

        const families = document.createElement("p");
        families.textContent = `Families: ${centre.total_family ?? 0}`;

        centreInfo.append(
            district,
            victims,
            families
        );

        centreTitleArea.append(
            title,
            centreInfo
        );


        // =====================================
        // TOP RIGHT: MOST NEEDED SUPPLIES
        // =====================================

        const supplyPreview = document.createElement("div");
        supplyPreview.className = "supply-preview";

        const supplyHeading = document.createElement("h4");
        supplyHeading.textContent = "Most Needed Supplies";

        const supplyList = document.createElement("div");
        supplyList.className = "supply-preview-list";


        // SORT BY LOWEST FUNDING PERCENTAGE
        const sortedRequests = [...centreRequests].sort((a, b) => {

            const getProgress = request => {
                const needed = Number(request.quantity_needed) || 0;
                const funded = Number(request.quantity_funded) || 0;

                return needed > 0
                    ? Math.min(100, funded / needed * 100)
                    : 100;
            };

            return getProgress(a) - getProgress(b);
        });


        // DISPLAY UP TO THREE MOST NEEDED SUPPLIES
        sortedRequests.slice(0, 3).forEach(request => {

            const needed = Number(request.quantity_needed) || 0;
            const funded = Number(request.quantity_funded) || 0;

            let status = "Pending";
            let statusClass = "pending";

            if (needed > 0 && funded >= needed) {
                status = "Fully funded";
                statusClass = "fulfilled";
            } else if (funded > 0) {
                status = "Partially funded";
                statusClass = "partial";
            }

            const item = document.createElement("div");
            item.className = "supply-preview-item";

            const itemName = document.createElement("span");
            itemName.textContent = request.item_name || "Supply item";

            const statusLabel = document.createElement("span");
            statusLabel.className = `supply-status ${statusClass}`;
            statusLabel.textContent = status;

            item.append(
                itemName,
                statusLabel
            );

            supplyList.appendChild(item);
        });


        if (sortedRequests.length === 0) {
            const emptyMessage = document.createElement("p");
            emptyMessage.textContent = "No supply requests available.";

            supplyList.appendChild(emptyMessage);
        }

        supplyPreview.append(
            supplyHeading,
            supplyList
        );


        // =====================================
        // TOP SECTION: TWO COLUMNS
        // =====================================

        const centreHeader = document.createElement("div");
        centreHeader.className = "centre-card-header";

        centreHeader.append(
            centreTitleArea,
            supplyPreview
        );


        // =====================================
        // BOTTOM: SUPPLY REQUEST SUMMARY
        // =====================================

        const requestSection = document.createElement("div");
        requestSection.className = "centre-request-summary";

        const requestHeading = document.createElement("h4");
        requestHeading.textContent = "Supply Request Summary";


        // REQUEST STATISTICS
        const requestStats = document.createElement("div");
        requestStats.className = "centre-summary-columns";

        const totalText = document.createElement("p");
        totalText.textContent = `Total Requests: ${totalRequests}`;

        const awaitingText = document.createElement("p");
        awaitingText.textContent = `Awaiting Support: ${awaitingSupport}`;

        const fullyFundedText = document.createElement("p");
        fullyFundedText.textContent = `Fully Funded: ${fullyFunded}`;

        const partiallyFundedText = document.createElement("p");
        partiallyFundedText.textContent = `Partially Funded: ${partiallyFunded}`;

        const pendingText = document.createElement("p");
        pendingText.textContent = `Pending: ${pendingRequests}`;

        requestStats.append(
            totalText,
            awaitingText,
            fullyFundedText,
            partiallyFundedText,
            pendingText
        );


        // OVERALL FUNDING PROGRESS
        const progressContainer = document.createElement("div");
        progressContainer.className = "centre-funding-progress";

        const progressLabel = document.createElement("p");
        progressLabel.textContent = "Overall Funding Progress";

        const progressInfo = document.createElement("div");
        progressInfo.className = "funding-progress-info";

        const fundedText = document.createElement("span");
        fundedText.textContent = `${fundingPercentage}% funded`;

        const progressTrack = document.createElement("div");
        progressTrack.className = "funding-progress-track";

        const progressBar = document.createElement("div");
        progressBar.className = "funding-progress-bar";
        progressBar.style.width = `${fundingPercentage}%`;

        progressTrack.appendChild(progressBar);
        progressInfo.appendChild(fundedText);

        progressContainer.append(
            progressLabel,
            progressInfo,
            progressTrack
        );


        // COMBINE REQUEST SUMMARY
        requestSection.append(
            requestHeading,
            requestStats,
            progressContainer
        );


        // =====================================
        // VIEW CENTRE NEEDS BUTTON
        // =====================================

        const link = document.createElement("a");
        link.className = "btn btn-primary";
        link.textContent = "View Centre Needs";
        link.href = `centre.html?id=${encodeURIComponent(id)}`;


        // =====================================
        // COMPLETE CENTRE CARD
        // =====================================

        card.append(
            centreHeader,
            requestSection,
            link
        );

        centreGrid.appendChild(card);

    });
}


// =====================================
// LOAD EVACUATION CENTRES
// =====================================

function loadEvacuationCentres() {

    onSnapshot(
        collection(db, "evacuation_center"),

        snapshot => {

            centresData = snapshot.docs.map(documentSnapshot => ({
                id: documentSnapshot.id,
                data: documentSnapshot.data()
            }));

            centresLoaded = true;

            // Populate district dropdown using Firestore data
            populateDistrictFilter();

            renderEvacuationCentres();
        },

        error => {
            console.error("Centre loading error:", error);

            centreGrid.textContent =
                "Unable to load evacuation centres. Please try again.";
        }
    );
}


// =====================================
// LOAD SUPPLY REQUESTS
// =====================================

function loadSupplyRequests() {

    onSnapshot(
        collection(db, "supply_request"),

        snapshot => {

            requestsData = snapshot.docs.map(documentSnapshot =>
                documentSnapshot.data()
            );

            requestsLoaded = true;
            renderEvacuationCentres();
        },

        error => {
            console.error("Supply request loading error:", error);

            centreGrid.textContent =
                "Unable to load supply requests. Please try again.";
        }
    );
}


// =====================================
// START PAGE
// =====================================

if (centreGrid) {

    // Search as the user types
    centreSearchInput?.addEventListener("input", () => {
        renderEvacuationCentres();
    });

    // Filter when district changes
    centreDistrictFilter?.addEventListener("change", () => {
        renderEvacuationCentres();
    });

    loadEvacuationCentres();
    loadSupplyRequests();
}
