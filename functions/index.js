const { setGlobalOptions } = require("firebase-functions");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

initializeApp();

const db = getFirestore();
const adminAuth = getAuth();

setGlobalOptions({
    maxInstances: 10,
    region: "asia-southeast1"
});

async function verifyActiveAdmin(uid) {
    if (!uid) {
        throw new HttpsError("unauthenticated", "Please log in first.");
    }

    const adminDoc = await db.collection("admin_users").doc(uid).get();

    if (
        !adminDoc.exists ||
        adminDoc.data().role !== "admin" ||
        adminDoc.data().status !== "active" ||
        adminDoc.data().is_verified !== true
    ) {
        throw new HttpsError(
            "permission-denied",
            "Only active administrators can perform this action."
        );
    }
}

// 1. Admin creates a PPS Manager account.
exports.createPpsManager = onCall(async (request) => {
    const adminUid = request.auth?.uid;
    await verifyActiveAdmin(adminUid);

    const {
        name,
        email,
        phone,
        staff_id,
        state,
        centre_ids,
        password
    } = request.data || {};


    if (
        typeof name !== "string" || !name.trim() ||
        typeof email !== "string" || !email.trim() ||
        typeof phone !== "string" || !phone.trim() ||
        typeof staff_id !== "string" || !staff_id.trim() ||
        typeof state !== "string" || !state.trim() ||
        typeof password !== "string" || password.length < 8 ||
        !Array.isArray(centre_ids) ||
        centre_ids.length === 0 ||
        centre_ids.some(id => typeof id !== "string" || !id.trim())
    ) {

        throw new HttpsError(
            "invalid-argument",
            "Please provide all required manager details, a password of at least 8 characters, and at least one centre."
        );
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanStaffId = staff_id.trim();

    const staffQuery = await db.collection("pps_manager")
        .where("staff_id", "==", cleanStaffId)
        .limit(1)
        .get();

    if (!staffQuery.empty) {
        throw new HttpsError(
            "already-exists",
            "This Staff ID is already registered."
        );
    }

    const uniqueCentreIds = [...new Set(centre_ids)];

    for (const centreId of uniqueCentreIds) {
        const centreRef = db.collection("evacuation_center").doc(centreId);
        const centreDoc = await centreRef.get();

        if (!centreDoc.exists) {
            throw new HttpsError(
                "not-found",
                `Centre ${centreId} does not exist.`
            );
        }

        const centreData = centreDoc.data();

        if (
            centreData.approval_status !== "approved" ||
            centreData.status !== "active"
        ) {
            throw new HttpsError(
                "failed-precondition",
                `Centre ${centreId} must be approved and active before manager assignment.`
            );
        }

        if (
            centreData.manager_id &&
            centreData.manager_id.trim() !== ""
        ) {
            throw new HttpsError(
                "failed-precondition",
                `Centre ${centreId} is already assigned to a manager.`
            );
        }
    }

    let newUser;

    try {
        newUser = await adminAuth.createUser({
            email: cleanEmail,
            password: password,
            displayName: name.trim(),
            disabled: false
        });

        const batch = db.batch();

        const managerRef = db.collection("pps_manager").doc(newUser.uid);

        batch.set(managerRef, {
            centre_ids: uniqueCentreIds,
            email: cleanEmail,
            is_verified: true,
            name: name.trim(),
            phone: phone.trim(),
            role: "pps_manager",
            staff_id: cleanStaffId,
            state: state.trim(),
            status: "active",
            created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp()
        });

        for (const centreId of uniqueCentreIds) {
            const centreRef = db.collection("evacuation_center").doc(centreId);

            batch.update(centreRef, {
                manager_id: newUser.uid,
                manager_name: name.trim(),
                updated_at: FieldValue.serverTimestamp()
            });
        }

        await batch.commit();

        return {
            success: true,
            uid: newUser.uid,
            email: cleanEmail
        };

    } catch (error) {
        console.error("PPS Manager creation failed:", {
            code: error.code,
            message: error.message,
            stack: error.stack
        });

        if (newUser) {
            await adminAuth.deleteUser(newUser.uid).catch(deleteError => {
                console.error("Failed to clean up Auth user:", deleteError);
            });
        }

        if (error instanceof HttpsError) {
            throw error;
        }

        throw new HttpsError(
            "internal",
            error.message || "Unable to create the PPS Manager account."
        );
    }
});