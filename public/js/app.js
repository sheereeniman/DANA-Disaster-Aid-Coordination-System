// =========================================
// DANA - AUTHENTICATION SYSTEM
// =========================================

import { auth, db } from "./firebase.js";

import {
    createUserWithEmailAndPassword,
    updateProfile,
    signInWithEmailAndPassword,
    sendPasswordResetEmail,
    updatePassword,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    onSnapshot,
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// =========================================
// PUBLIC DONOR REGISTRATION
// =========================================

const registerForm = document.getElementById("registerForm");

if (registerForm) {

    registerForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const fullName = document.getElementById("fullName").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const confirmPassword = document.getElementById("confirmPassword").value;

        const message = document.getElementById("registerMessage");
        const submitButton = registerForm.querySelector('button[type="submit"]');

        if (password !== confirmPassword) {
            message.textContent = "Passwords do not match.";
            message.style.color = "#C83B3D";
            return;
        }

        if (password.length < 8) {
            message.textContent = "Password must contain at least 8 characters.";
            message.style.color = "#C83B3D";
            return;
        }

        try {

            submitButton.disabled = true;
            submitButton.textContent = "Creating account...";

            const userCredential = await createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

            await updateProfile(userCredential.user, {
                displayName: fullName
            });

            message.textContent =
                "Account created successfully! Welcome to DANA.";

            message.style.color = "#32815A";

            registerForm.reset();

            console.log("Registration successful:", userCredential.user.uid);

            // Return donor to the original donation page
            const registrationReturnTo = new URLSearchParams(
                window.location.search
            ).get("returnTo");

            let registrationDestination = "donor-dashboard.html";

            if (registrationReturnTo) {
                try {
                    const registrationTarget = new URL(
                        registrationReturnTo,
                        window.location.origin
                    );

                    if (
                        registrationTarget.origin === window.location.origin &&
                        registrationTarget.pathname.endsWith("/donation.html")
                    ) {
                        registrationDestination = registrationTarget.href;
                    }
                } catch (error) {
                    console.error("Invalid return URL:", error);
                }
            }

            setTimeout(() => {
                window.location.href = registrationDestination;
            }, 1000);

        } catch (error) {

            console.error("Registration error:", error);

            let errorMessage = "Registration failed. Please try again.";

            if (error.code === "auth/email-already-in-use") {
                errorMessage = "This email is already registered.";
            } else if (error.code === "auth/invalid-email") {
                errorMessage = "Please enter a valid email address.";
            } else if (error.code === "auth/weak-password") {
                errorMessage = "Your password is too weak.";
            } else if (error.code === "auth/operation-not-allowed") {
                errorMessage = "Email/Password is not enabled in Firebase.";
            }

            message.textContent = errorMessage;
            message.style.color = "#C83B3D";

        } finally {

            submitButton.disabled = false;
            submitButton.textContent = "Create Account";

        }

    });

}



// =========================================
// USER LOGIN - ROLE-BASED REDIRECTION
// =========================================

const loginForm = document.getElementById("loginForm");

if (loginForm) {

    loginForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const email = document.getElementById("loginEmail").value.trim();
        const password = document.getElementById("loginPassword").value;

        const message = document.getElementById("loginMessage");
        const submitButton = loginForm.querySelector('button[type="submit"]');

        try {

            submitButton.disabled = true;
            submitButton.textContent = "Logging in...";

            // Step 1: Authenticate with Firebase
            const userCredential = await signInWithEmailAndPassword(
                auth,
                email,
                password
            );

            const user = userCredential.user;
            const uid = user.uid;

            console.log("Login successful:", uid);

            // Step 2: Check Admin and PPS Manager profiles
            const [adminSnapshot, managerSnapshot] = await Promise.all([

                getDoc(doc(db, "admin_users", uid)),

                getDoc(doc(db, "pps_manager", uid))

            ]);

            const adminData = adminSnapshot.exists()
                ? adminSnapshot.data()
                : null;

            const managerData = managerSnapshot.exists()
                ? managerSnapshot.data()
                : null;

            // Step 3: Verify active roles
            const isAdmin = adminData
                && adminData.role?.trim() === "admin"
                && adminData.status?.trim() === "active"
                && adminData.is_verified === true;

            const isManager = managerData
                && managerData.role?.trim() === "pps_manager"
                && managerData.status?.trim() === "active"
                && managerData.is_verified === true;



            // Step 4: Select dashboard
            let destination = "donor-dashboard.html";

            if (isAdmin) {

                destination = "admin-dashboard.html";
                message.textContent = "Welcome to DANA Admin Portal!";

            } else if (isManager) {

                destination = "pps-manager-dashboard.html";
                message.textContent =
                    "Welcome back, " + (managerData.name || "PPS Manager") + "!";

            } else {

                const returnTo = new URLSearchParams(
                    window.location.search
                ).get("returnTo");

                if (returnTo) {
                    try {
                        const target = new URL(returnTo, window.location.origin);

                        if (
                            target.origin === window.location.origin &&
                            target.pathname.endsWith("/donation.html")
                        ) {
                            destination = target.href;
                        }
                    } catch (error) {
                        console.error("Invalid return URL:", error);
                    }
                }

                message.textContent =
                    `Welcome back, ${user.displayName || "DANA Donor"}!`;
            }

            message.style.color = "#32815A";


            // Step 5: Redirect
            setTimeout(() => {

                window.location.href = destination;

            }, 1000);

        } catch (error) {

            console.error("Login error:", error);

            let errorMessage = "Login failed. Please try again.";

            if (
                error.code === "auth/invalid-credential" ||
                error.code === "auth/wrong-password" ||
                error.code === "auth/user-not-found"
            ) {

                errorMessage = "Incorrect email or password.";

            } else if (error.code === "auth/invalid-email") {

                errorMessage = "Please enter a valid email address.";

            } else if (error.code === "auth/too-many-requests") {

                errorMessage = "Too many attempts. Please try again later.";

            } else if (
                error.code === "permission-denied" ||
                error.code === "firestore/permission-denied"
            ) {

                errorMessage =
                    "Unable to verify your account role. Please contact the administrator.";

            }

            message.textContent = errorMessage;
            message.style.color = "#C83B3D";

        } finally {

            submitButton.disabled = false;
            submitButton.textContent = "Log In";

        }

    });

}

// =========================================
// FORGOT PASSWORD
// =========================================

const forgotPasswordLink = document.getElementById("forgotPassword");

if (forgotPasswordLink) {

    forgotPasswordLink.addEventListener("click", async (event) => {

        event.preventDefault();

        const email = document.getElementById("loginEmail").value.trim();
        const message = document.getElementById("loginMessage");

        if (!email) {

            message.textContent = "Please enter your email address first.";
            message.style.color = "#C83B3D";

            return;
        }

        try {

            await sendPasswordResetEmail(auth, email);

            message.textContent =
                "Password reset email sent. Please check your inbox.";

            message.style.color = "#32815A";

        } catch (error) {

            console.error("Password reset error:", error);

            message.textContent =
                "Unable to send reset email. Check your email address and try again.";

            message.style.color = "#C83B3D";

        }

    });

}


// =========================================
// DANA - LIVE EVACUATION CENTRES
// =========================================

const centreGrid = document.getElementById("centreGrid");

if (centreGrid) {

    let danaCentres = [];
    let danaRequests = [];

    let centresLoaded = false;
    let requestsLoaded = false;

    // Protect HTML from special characters in database values
    function danaEscapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]);
    }

    // Calculate funding progress for each centre
    function danaGetProgress(centreId) {

        const centreRequests = danaRequests.filter(
            request => String(request.center_id) === centreId
        );

        const needed = centreRequests.reduce(
            (total, request) =>
                total + Math.max(0, Number(request.quantity_needed) || 0),
            0
        );

        const funded = centreRequests.reduce(
            (total, request) =>
                total + Math.max(0, Number(request.quantity_funded) || 0),
            0
        );

        const percentage = needed > 0
            ? Math.min(100, Math.round((funded / needed) * 100))
            : 0;

        return { needed, funded, percentage };
    }

    // Display evacuation centre cards

    // Display evacuation centre cards
    function danaRenderCentres() {

        if (!centresLoaded || !requestsLoaded) return;

        if (danaCentres.length === 0) {
            centreGrid.innerHTML = `
            <p class="loading-message">
                No evacuation centres are currently available.
            </p>
        `;
            return;
        }

        centreGrid.innerHTML = danaCentres.map((centre) => {

            const centreId = centre.id;
            const data = centre.data;

            const name = danaEscapeHTML(
                data.center_name || "Unnamed Evacuation Centre"
            );

            const district = danaEscapeHTML(
                data.district || "District information unavailable"
            );

            const victims = Math.max(0, Number(data.total_victim) || 0);
            const families = Math.max(0, Number(data.total_family) || 0);

            // Get requests belonging to this centre
            const centreRequests = danaRequests.filter(
                request => String(request.center_id) === String(centreId)
            );

            // Calculate request statistics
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
                return (Number(request.quantity_funded) || 0) === 0;
            }).length;

            const awaitingSupport = centreRequests.filter(request => {
                const needed = Number(request.quantity_needed) || 0;
                const funded = Number(request.quantity_funded) || 0;
                return funded < needed;
            }).length;

            // Overall funding progress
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

            // Sort requests by lowest funding percentage
            const sortedRequests = [...centreRequests].sort((a, b) => {

                const getProgress = request => {
                    const needed = Number(request.quantity_needed) || 0;
                    const funded = Number(request.quantity_funded) || 0;

                    return needed > 0 ? funded / needed : 1;
                };

                return getProgress(a) - getProgress(b);
            });

            // Most needed supplies preview
            const supplyItems = sortedRequests.slice(0, 3).map(request => {

                const needed = Number(request.quantity_needed) || 0;
                const funded = Number(request.quantity_funded) || 0;

                let status = "Awaiting Support";
                let statusClass = "pending";

                if (needed > 0 && funded >= needed) {
                    status = "Fully Funded";
                    statusClass = "fulfilled";
                } else if (funded > 0) {
                    status = "Partially Funded";
                    statusClass = "partial";
                }

                return `
                <div class="supply-preview-item">
                    <span>${danaEscapeHTML(request.item_name || "Supply item")}</span>
                    <span class="supply-status ${statusClass}">
                        ${status}
                    </span>
                </div>
            `;
            }).join("");

            const supplyPreview = `
            <div class="supply-preview">
                <h4>Most Needed Supplies</h4>
                <div class="supply-preview-list">
                    ${supplyItems || "<p>No supply requests available.</p>"}
                </div>
            </div>
        `;

            return `
            <article class="centre-card">

                <div class="centre-card-header">

                    <div class="centre-title-area">
                        <span class="centre-tag">ACTIVE CENTRE</span>

                        <h3>${name}</h3>

                        <div class="centre-info">
                            <p>${district}</p>
                            <p>Victims: ${victims}</p>
                            <p>Families: ${families}</p>
                        </div>
                    </div>

                    ${supplyPreview}

                </div>

                <div class="centre-request-summary">

                    <h4>Supply Request Summary</h4>

                    <div class="centre-summary-columns">
                        <p>Total Requests: <strong>${totalRequests}</strong></p>
                        <p>Awaiting Support: <strong>${awaitingSupport}</strong></p>
                        <p>Fully Funded: <strong>${fullyFunded}</strong></p>
                        <p>Partially Funded: <strong>${partiallyFunded}</strong></p>
                        <p>Pending: <strong>${pendingRequests}</strong></p>
                    </div>

                    <div class="centre-funding-progress">

                        <p>Overall Funding Progress</p>

                        <div class="funding-progress-info">
                            <span>${fundingPercentage}% funded</span>
                        </div>

                        <div class="funding-progress-track">
                            <div
                                class="funding-progress-bar"
                                style="width: ${fundingPercentage}%"
                            ></div>
                        </div>

                    </div>

                </div>

                <a
                    href="centre.html?id=${encodeURIComponent(centreId)}"
                    class="btn btn-primary"
                >
                    View Centre Needs
                </a>

            </article>
        `;

        }).join("");

    }


    // Listen for evacuation centre updates
    onSnapshot(
        collection(db, "evacuation_center"),

        (snapshot) => {

            danaCentres = snapshot.docs.map(document => ({
                id: document.id,
                data: document.data()
            }));

            centresLoaded = true;

            danaRenderCentres();

            console.log(
                "DANA centres updated:",
                danaCentres.length
            );

        },

        (error) => {

            console.error("Centre loading error:", error);

            centreGrid.innerHTML = `
                <p class="loading-message">
                    Unable to load evacuation centres.
                    Please try again later.
                </p>
            `;

        }
    );

    // Listen for supply request updates
    onSnapshot(
        collection(db, "supply_request"),

        (snapshot) => {

            danaRequests = snapshot.docs.map(document => document.data());

            requestsLoaded = true;

            danaRenderCentres();

            console.log(
                "DANA supply requests updated:",
                danaRequests.length
            );

        },

        (error) => {

            console.error("Supply request loading error:", error);

        }
    );

}

// Preserve donation URL when moving from login to registration
const registerLink = document.getElementById("registerLink");

if (registerLink) {
    const returnTo = new URLSearchParams(
        window.location.search
    ).get("returnTo");

    if (returnTo) {
        registerLink.href =
            `register.html?returnTo=${encodeURIComponent(returnTo)}`;
    }
}