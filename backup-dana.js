const fs = require("fs");
const path = require("path");

const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");

// Load service account key
const serviceAccount = require("./serviceAccountKey.json");

// Initialize Firebase Admin
initializeApp({
    credential: cert(serviceAccount)
});

const db = getFirestore();
const auth = getAuth();


// Convert Firestore special values into readable JSON
function serializeValue(value) {
    if (value === null || value === undefined) {
        return value;
    }

    if (value instanceof Date) {
        return {
            _type: "Date",
            value: value.toISOString()
        };
    }

    if (
        typeof value.seconds === "number" &&
        typeof value.nanoseconds === "number" &&
        typeof value.toDate === "function"
    ) {
        return {
            _type: "Timestamp",
            seconds: value.seconds,
            nanoseconds: value.nanoseconds
        };
    }

    if (
        typeof value.latitude === "number" &&
        typeof value.longitude === "number"
    ) {
        return {
            _type: "GeoPoint",
            latitude: value.latitude,
            longitude: value.longitude
        };
    }

    if (typeof value.toBase64 === "function") {
        return {
            _type: "Bytes",
            base64: value.toBase64()
        };
    }

    if (
        typeof value.path === "string" &&
        value.firestore
    ) {
        return {
            _type: "DocumentReference",
            path: value.path
        };
    }

    if (Array.isArray(value)) {
        return value.map(serializeValue);
    }

    if (typeof value === "object") {
        const result = {};

        for (const [key, item] of Object.entries(value)) {
            result[key] = serializeValue(item);
        }

        return result;
    }

    return value;
}

// Backup all Firestore collections and nested subcollections
async function backupCollection(collectionRef, backup) {

    backup.collections.push(collectionRef.path);

    const snapshot = await collectionRef.get();

    for (const document of snapshot.docs) {

        backup.documents.push({
            path: document.ref.path,
            data: serializeValue(document.data())
        });

        // Find nested subcollections
        const subcollections = await document.ref.listCollections();

        for (const subcollection of subcollections) {
            await backupCollection(subcollection, backup);
        }
    }
}

// Backup Firebase Authentication users
async function backupAuthUsers() {

    const users = [];
    let pageToken;

    do {
        const result = await auth.listUsers(1000, pageToken);

        for (const user of result.users) {
            const userData = user.toJSON();

            // Never include password hashes or salts
            delete userData.passwordHash;
            delete userData.passwordSalt;

            users.push(serializeValue(userData));
        }

        pageToken = result.pageToken;

    } while (pageToken);

    return users;
}

// Main backup process
async function createBackup() {

    console.log("Starting DANA system backup...");

    const backup = {
        project: serviceAccount.project_id,
        generatedAt: new Date().toISOString(),
        collections: [],
        documents: [],
        authenticationUsers: []
    };

    // Step 1: Firestore backup
    console.log("Backing up Firestore...");

    const collections = await db.listCollections();

    for (const collection of collections) {
        await backupCollection(collection, backup);
    }

    // Step 2: Authentication backup
    console.log("Backing up Authentication users...");

    backup.authenticationUsers = await backupAuthUsers();

    // Step 3: Save backup locally
    const backupFolder = path.join(__dirname, "backups");

    fs.mkdirSync(backupFolder, { recursive: true });

    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-");

    const filename = `DANA-backup-${timestamp}.json`;

    const backupPath = path.join(backupFolder, filename);

    fs.writeFileSync(
        backupPath,
        JSON.stringify(backup, null, 2),
        "utf8"
    );

    console.log("\n========== BACKUP COMPLETE ==========");
    console.log("Firestore collections:", backup.collections.length);
    console.log("Firestore documents:", backup.documents.length);
    console.log("Authentication users:", backup.authenticationUsers.length);
    console.log("Backup saved at:", backupPath);
    console.log("=====================================");
}

// Execute backup
createBackup().catch(error => {
    console.error("DANA BACKUP FAILED:", error);
    process.exitCode = 1;
});
