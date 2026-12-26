
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const fs = require("fs");
const path = require("path");

const serviceAccount = require("./serviceAccountKey.json");

initializeApp({
    credential: cert(serviceAccount)
});

const db = getFirestore();

function pick(data, fields) {
    const result = {};

    for (const field of fields) {
        if (data[field] !== undefined) {
            const value = data[field];

            result[field] =
                value && typeof value.toDate === "function"
                    ? value.toDate().toISOString()
                    : value;
        }
    }

    return result;
}

async function getRecords(collection) {
    const snapshot = await db.collection(collection).get();

    return snapshot.docs.map(doc => ({
        id: doc.id,
        data: doc.data()
    }));
}

async function main() {
    console.log("STARTING DANA DATA AUDIT...\n");

    const managers = await getRecords("pps_manager");
    const centres = await getRecords("evacuation_center");
    const submissions = await getRecords("centre_submissions");
    const donations = await getRecords("donation_ledger");
    const requests = await getRecords("supply_request");
    const news = await getRecords("news_updates");

    const centreIds = new Set(centres.map(c => c.id));
    const managerIds = new Set(managers.map(m => m.id));
    const requestIds = new Set(requests.map(r => r.id));

    // PPS Manager audit
    const managerReport = managers.map(m => ({
        id: m.id,
        ...pick(m.data, [
            "name",
            "staff_id",
            "role",
            "status",
            "is_verified",
            "state",
            "centre_ids"
        ])
    }));

    // Evacuation Centre audit
    const centreReport = centres.map(c => ({
        id: c.id,
        ...pick(c.data, [
            "center_name",
            "district",
            "approval_status",
            "status",
            "manager_id",
            "manager_name",
            "capacity",
            "total_victim",
            "total_family"
        ])
    }));

    // Centre Submission audit
    const submissionReport = submissions.map(s => ({
        id: s.id,
        ...pick(s.data, [
            "centre_name",
            "district",
            "approval_status",
            "status",
            "manager_id",
            "approved_centre_id",
            "created_at"
        ])
    }));

    // Donation audit - no donor personal details
    const donationReport = donations.map(d => ({
        id: d.id,
        ...pick(d.data, [
            "center_id",
            "request_id",
            "amount_simulated",
            "quantity_donated",
            "verification_status",
            "fulfillment_status",
            "verified_by",
            "dispatched_by",
            "received_by",
            "timestamp"
        ])
    }));

    // Supply Request audit
    const requestReport = requests.map(r => ({
        id: r.id,
        ...pick(r.data, [
            "center_id",
            "item_name",
            "category",
            "quantity_needed",
            "quantity_funded",
            "request_status",
            "unit",
            "unit_price",
            "last_donation_id"
        ])
    }));

    // Relationship checks
    const issues = [];

    for (const manager of managers) {
        const assigned = manager.data.centre_ids || [];

        for (const centreId of assigned) {
            if (!centreIds.has(centreId)) {
                issues.push({
                    type: "Manager assignment",
                    managerId: manager.id,
                    missingCentreId: centreId
                });
            }
        }
    }

    for (const centre of centres) {
        const managerId = centre.data.manager_id;

        if (managerId && !managerIds.has(managerId)) {
            issues.push({
                type: "Centre manager",
                centreId: centre.id,
                missingManagerId: managerId
            });
        }
    }

    for (const donation of donations) {
        const centerId = donation.data.center_id;
        const requestId = donation.data.request_id;

        if (centerId && !centreIds.has(centerId)) {
            issues.push({
                type: "Donation centre",
                donationId: donation.id,
                missingCentreId: centerId
            });
        }

        if (requestId && !requestIds.has(requestId)) {
            issues.push({
                type: "Donation request",
                donationId: donation.id,
                missingRequestId: requestId
            });
        }
    }

    for (const request of requests) {
        const centerId = request.data.center_id;

        if (centerId && !centreIds.has(centerId)) {
            issues.push({
                type: "Supply request centre",
                requestId: request.id,
                missingCentreId: centerId
            });
        }
    }

    const report = {
        project: serviceAccount.project_id,
        generatedAt: new Date().toISOString(),

        totals: {
            managers: managers.length,
            evacuationCentres: centres.length,
            centreSubmissions: submissions.length,
            donations: donations.length,
            supplyRequests: requests.length,
            newsUpdatesPreserved: news.length
        },

        managers: managerReport,
        evacuationCentres: centreReport,
        centreSubmissions: submissionReport,
        donations: donationReport,
        supplyRequests: requestReport,

        relationshipIssues: issues
    };

    const backupFolder = path.join(__dirname, "backups");

    fs.mkdirSync(backupFolder, { recursive: true });

    const outputPath = path.join(
        backupFolder,
        "DANA-audit-report.json"
    );

    fs.writeFileSync(
        outputPath,
        JSON.stringify(report, null, 2),
        "utf8"
    );

    console.log("========== DANA AUDIT COMPLETE ==========");
    console.log("Managers:", managers.length);
    console.log("Evacuation Centres:", centres.length);
    console.log("Centre Submissions:", submissions.length);
    console.log("Donations:", donations.length);
    console.log("Supply Requests:", requests.length);
    console.log("News Updates (preserved):", news.length);
    console.log("Relationship Issues:", issues.length);
    console.log("Audit saved:", outputPath);
    console.log("=========================================");
}

main().catch(error => {
    console.error("DANA AUDIT FAILED:", error);
    process.exitCode = 1;
});
