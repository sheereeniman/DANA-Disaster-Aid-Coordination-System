
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const serviceAccount = require("./serviceAccountKey.json");

initializeApp({
    credential: cert(serviceAccount)
});

const db = getFirestore();

async function inspectCollection(collectionRef) {
    const snapshot = await collectionRef.get();

    console.log(`\nCOLLECTION: ${collectionRef.path}`);
    console.log(`DOCUMENTS: ${snapshot.size}`);

    for (const doc of snapshot.docs) {
        const data = doc.data();

        console.log(`\n  Document ID: ${doc.id}`);
        console.log(`  Fields: ${Object.keys(data).join(", ")}`);

        const subcollections = await doc.ref.listCollections();

        for (const subcollection of subcollections) {
            await inspectCollection(subcollection);
        }
    }
}

async function main() {
    console.log("DANA DATABASE INSPECTION");
    console.log("========================");

    const collections = await db.listCollections();

    for (const collection of collections) {
        await inspectCollection(collection);
    }

    console.log("\nINSPECTION COMPLETE");
}

main().catch(console.error);
