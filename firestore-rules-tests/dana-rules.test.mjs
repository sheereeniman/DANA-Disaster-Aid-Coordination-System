import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp
} from "firebase/firestore";
import assert from "node:assert/strict";

const PROJECT_ID = "demo-dana-validation";

const env = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    host: "127.0.0.1",
    port: 8080
  },
  rules: readFileSync(
    new URL("../firestore.rules", import.meta.url),
    "utf8"
  )
});

// Clear previous test data before each test run.
await env.clearFirestore();

try {
  // Create test records without applying security rules.
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await setDoc(doc(db, "admin_users/admin1"), {
      role: "admin",
      status: "active",
      is_verified: true
    });

    await setDoc(doc(db, "pps_manager/manager1"), {
      role: "pps_manager",
      status: "active",
      is_verified: true,
      name: "Test Manager",
      created_by: "admin1",
      created_by_name: "Test Admin"
    });

    await setDoc(doc(db, "pps_manager/manager2"), {
      role: "pps_manager",
      status: "active",
      is_verified: true,
      name: "Second Test Manager",
      centre_ids: ["centre1"],
      created_by: "admin1",
      created_by_name: "Test Admin"
    });

    await setDoc(doc(db, "evacuation_center/centre1"), {
      center_name: "Test Centre",
      manager_id: "manager1",
      approval_status: "approved",
      status: "active"
    });

    await setDoc(doc(db, "centre_submissions/application1"), {
      centre_name: "Test Application",
      manager_id: "manager1",
      status: "pending"
    });

    await setDoc(doc(db, "donation_ledger/donation1"), {
      donor_uid: "donor1",
      center_id: "centre1",
      request_id: "request1",
      fulfillment_status: "funded",
      verification_status: "pending",
      quantity_donated: 5,
      amount_simulated: 20,
      timestamp: new Date()
    });

    await setDoc(doc(db, "donation_ledger/donation2"), {
      donor_uid: "donor2",
      center_id: "centre1",
      request_id: "request2",
      fulfillment_status: "funded",
      quantity_donated: 3,
      amount_simulated: 10,
      timestamp: new Date()
    });

    await setDoc(doc(db, "donation_ledger/donation3"), {
      donor_uid: "donor3",
      center_id: "centre1",
      request_id: "request3",
      fulfillment_status: "funded",
      verification_status: "pending",
      quantity_donated: 2,
      amount_simulated: 15,
      timestamp: new Date()
    });
  });

  const adminDb = env.authenticatedContext("admin1").firestore();
  const managerDb = env.authenticatedContext("manager1").firestore();
  const manager2Db = env.authenticatedContext("manager2").firestore();
  const donorDb = env.authenticatedContext("donor1").firestore();
  const donor3Db = env.authenticatedContext("donor3").firestore();
  const strangerDb = env.unauthenticatedContext().firestore();

  // Additional test data for donor notifications.
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await setDoc(doc(db, "donor_notifications/notification1"), {
      donor_uid: "donor1",
      title: "Test Notification",
      message: "This is a test notification.",
      is_read: false
    });

    await setDoc(doc(db, "donor_notifications/notification2"), {
      donor_uid: "donor2",
      title: "Another Notification",
      message: "This belongs to another donor.",
      is_read: false
    });

    await setDoc(doc(db, "donor_profiles/donor2"), {
      displayName: "Second Donor",
      photoURL: "",
      updatedAt: new Date()
    });

    // Test data for supply requests.
    await setDoc(doc(db, "supply_request/request1"), {
      center_id: "centre1",
      item_name: "Rice",
      category: "Food",
      quantity_needed: 100,
      quantity_funded: 0,
      request_status: "pending",
      unit: "kg",
      unit_price: 25.00,
      description: "Rice for disaster victims",
      created_by: "manager1",
      created_at: new Date()
    });

  });


  console.log("\n--- DANA FIRESTORE SECURITY TESTS ---\n");

  // 1. Admin can list PPS Managers.
  await assertSucceeds(getDocs(collection(adminDb, "pps_manager")));
  console.log("PASS: Admin can list PPS Managers.");

  // 2. Admin can review centre applications.
  await assertSucceeds(getDocs(collection(adminDb, "centre_submissions")));
  console.log("PASS: Admin can read centre applications.");

  // 3. Admin can read donation records.
  await assertSucceeds(getDocs(collection(adminDb, "donation_ledger")));
  console.log("PASS: Admin can read donation records.");

  // 3A. Admin can update their own phone number.
  await assertSucceeds(
    updateDoc(doc(adminDb, "admin_users/admin1"), {
      phone: "0123456789",
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can update their own phone number.");

  // 3B. Admin cannot change their own role.
  await assertFails(
    updateDoc(doc(adminDb, "admin_users/admin1"), {
      role: "pps_manager"
    })
  );
  console.log("PASS: Admin cannot change their own role.");

  // 3C. Admin cannot change their verification status.
  await assertFails(
    updateDoc(doc(adminDb, "admin_users/admin1"), {
      is_verified: false
    })
  );
  console.log("PASS: Admin cannot change their verification status.");

  // 3D. Another user cannot update the Admin profile.
  await assertFails(
    updateDoc(doc(donorDb, "admin_users/admin1"), {
      phone: "0198765432"
    })
  );
  console.log("PASS: Other users cannot update Admin profiles.");

  // 4. Manager can read their assigned centre.
  await assertSucceeds(getDoc(doc(managerDb, "evacuation_center/centre1")));
  console.log("PASS: Manager can read assigned centre.");

  // 5. Manager can read donations for assigned centre.
  await assertSucceeds(getDoc(doc(managerDb, "donation_ledger/donation1")));
  console.log("PASS: Manager can read assigned-centre donation.");

  // 6. Donor can read their own donation.
  await assertSucceeds(getDoc(doc(donorDb, "donation_ledger/donation1")));
  console.log("PASS: Donor can read own donation.");

  // 7. Donor cannot read another donor's donation.
  await assertFails(getDoc(doc(donorDb, "donation_ledger/donation2")));
  console.log("PASS: Donor cannot read another donor's donation.");

  // 8. Unauthenticated user cannot read protected manager records.
  await assertFails(getDocs(collection(strangerDb, "pps_manager")));
  console.log("PASS: Unauthenticated user denied manager records.");

  // 9. Unauthenticated user cannot read donation records.
  await assertFails(getDoc(doc(strangerDb, "donation_ledger/donation1")));
  console.log("PASS: Unauthenticated user denied donation record.");

  // 10. Admin can approve a pending centre application.
  await assertSucceeds(
    updateDoc(doc(adminDb, "centre_submissions/application1"), {
      status: "approved",
      approval_status: "approved",
      approved_centre_id: "centre2",
      reviewed_by: "admin1",
      reviewed_by_name: "Test Admin",
      reviewed_at: serverTimestamp(),
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can approve a centre application.");

  // 11. Assigned manager cannot dispatch an unverified donation.
  await assertFails(
    updateDoc(doc(managerDb, "donation_ledger/donation1"), {
      fulfillment_status: "dispatched",
      dispatched_at: serverTimestamp(),
      dispatched_by: "manager1",
      dispatched_by_name: "Test Manager"
    })
  );
  console.log("PASS: Manager cannot dispatch an unverified donation.");

  // 12. Assigned manager can edit basic centre information.
  await assertSucceeds(
    updateDoc(doc(managerDb, "evacuation_center/centre1"), {
      center_name: "Updated by Manager",
      district: "Kota Bharu",
      capacity: 150,
      contact: "0123456789",
      total_victim: 85,
      total_family: 24,
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Assigned manager can edit basic centre information.");

  // 12A. Another manager cannot edit this centre.
  await assertFails(
    updateDoc(doc(manager2Db, "evacuation_center/centre1"), {
      center_name: "Unauthorized Manager Edit",
      district: "Kota Bharu",
      capacity: 100,
      contact: "0123456789",
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Another manager cannot edit an unassigned centre.");

  // 12B. Manager cannot change centre operational status.
  await assertFails(
    updateDoc(doc(managerDb, "evacuation_center/centre1"), {
      status: "inactive",
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Manager cannot change operational status.");

  // 12D. Manager cannot reassign the centre.
  await assertFails(
    updateDoc(doc(managerDb, "evacuation_center/centre1"), {
      manager_id: "manager2",
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Manager cannot reassign a centre.");

  // 12E. Manager cannot set a decimal capacity.
  await assertFails(
    updateDoc(doc(managerDb, "evacuation_center/centre1"), {
      capacity: 10.5,
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Manager cannot set decimal capacity.");

  // 12F. Manager cannot enter negative victim numbers.
  await assertFails(
    updateDoc(doc(managerDb, "evacuation_center/centre1"), {
      total_victim: -1,
      updated_at: serverTimestamp()
    })
  );

  // 12G. Manager cannot enter more victims than centre capacity.
  await assertFails(
    updateDoc(doc(managerDb, "evacuation_center/centre1"), {
      total_victim: 200,
      updated_at: serverTimestamp()
    })
  );

  // 13. Admin cannot verify a pending donation.
  await assertFails(
    updateDoc(doc(adminDb, "donation_ledger/donation2"), {
      verification_status: "verified",
      verified_at: serverTimestamp(),
      verified_by: "admin1",
      verified_by_name: "Test Admin"
    })
  );
  console.log("PASS: Admin cannot verify a pending donation.");

  // 14. Assigned manager can verify a pending donation
  // and create its donor notification atomically.
  const verificationBatch = writeBatch(managerDb);

  verificationBatch.update(
    doc(managerDb, "donation_ledger/donation3"),
    {
      verification_status: "verified",
      verified_at: serverTimestamp(),
      verified_by: "manager1",
      verified_by_name: "Test Manager"
    }
  );

  verificationBatch.set(
    doc(managerDb, "donor_notifications/verification_donation3"),
    {
      donor_uid: "donor3",
      donation_id: "donation3",
      center_id: "centre1",
      type: "donation_verified",
      title: "Donation Verified",
      message: "Rice donation has been verified by Test Manager.",
      item_name: "Rice",
      manager_uid: "manager1",
      manager_name: "Test Manager",
      created_at: serverTimestamp(),
      is_read: false
    }
  );

  await assertSucceeds(verificationBatch.commit());

  console.log(
    "PASS: Manager can verify a donation and notify its donor atomically."
  );

  // 14A. Manager can verify a donation without an existing verification_status
  // and create its donor notification atomically.
  const verificationBatchWithoutStatus = writeBatch(managerDb);

  verificationBatchWithoutStatus.update(doc(managerDb, "donation_ledger/donation2"), {
    verification_status: "verified",
    verified_at: serverTimestamp(),
    verified_by: "manager1",
    verified_by_name: "Test Manager"
  });

  verificationBatchWithoutStatus.set(
    doc(managerDb, "donor_notifications/verification_donation2"),
    {
      donor_uid: "donor2",
      donation_id: "donation2",
      center_id: "centre1",
      type: "donation_verified",
      title: "Donation Verified",
      message: "Rice donation has been verified by Test Manager.",
      item_name: "Rice",
      manager_uid: "manager1",
      manager_name: "Test Manager",
      created_at: serverTimestamp(),
      is_read: false
    }
  );

  await assertSucceeds(verificationBatchWithoutStatus.commit());

  console.log(
    "PASS: Manager can verify a donation without an existing verification_status and create its notification."
  );


  // 15. Assigned manager can dispatch and confirm goods received,
  // creating donor notifications atomically.

  // 15A. Dispatch notification.
  const dispatchBatch = writeBatch(managerDb);

  dispatchBatch.update(doc(managerDb, "donation_ledger/donation3"), {
    fulfillment_status: "dispatched",
    dispatched_at: serverTimestamp(),
    dispatched_by: "manager1",
    dispatched_by_name: "Test Manager"
  });

  dispatchBatch.set(
    doc(managerDb, "donor_notifications/dispatched_donation3"),
    {
      donor_uid: "donor3",
      donation_id: "donation3",
      center_id: "centre1",
      type: "donation_dispatched",
      title: "Donation Dispatched",
      message: "Rice donation has been dispatched by Test Manager.",
      item_name: "Rice",
      manager_uid: "manager1",
      manager_name: "Test Manager",
      created_at: serverTimestamp(),
      is_read: false
    }
  );

  await assertSucceeds(dispatchBatch.commit());
  console.log("PASS: Manager can dispatch donation and notify donor atomically.");

  // 15B. Received notification.
  const receivedBatch = writeBatch(managerDb);

  receivedBatch.update(doc(managerDb, "donation_ledger/donation3"), {
    fulfillment_status: "received",
    received_at: serverTimestamp(),
    received_by: "manager1",
    received_by_name: "Test Manager"
  });

  receivedBatch.set(
    doc(managerDb, "donor_notifications/received_donation3"),
    {
      donor_uid: "donor3",
      donation_id: "donation3",
      center_id: "centre1",
      type: "donation_received",
      title: "Goods Received",
      message: "Rice donation has been received at the evacuation centre.",
      item_name: "Rice",
      manager_uid: "manager1",
      manager_name: "Test Manager",
      created_at: serverTimestamp(),
      is_read: false
    }
  );

  await assertSucceeds(receivedBatch.commit());
  console.log("PASS: Manager can confirm goods received and notify donor atomically.");


  // 15C. Unassigned manager cannot dispatch or notify a donor.
  const unauthorizedBatch = writeBatch(manager2Db);

  unauthorizedBatch.update(
    doc(manager2Db, "donation_ledger/donation2"),
    {
      fulfillment_status: "dispatched",
      dispatched_at: serverTimestamp(),
      dispatched_by: "manager2",
      dispatched_by_name: "Second Test Manager"
    }
  );

  unauthorizedBatch.set(
    doc(manager2Db, "donor_notifications/dispatched_donation2"),
    {
      donor_uid: "donor2",
      donation_id: "donation2",
      center_id: "centre1",
      type: "donation_dispatched",
      title: "Donation Dispatched",
      message: "Donation has been dispatched.",
      item_name: "Rice",
      manager_uid: "manager2",
      manager_name: "Second Test Manager",
      created_at: serverTimestamp(),
      is_read: false
    }
  );

  await assertFails(unauthorizedBatch.commit());
  console.log("PASS: Unassigned manager cannot dispatch or notify donor.");


  // 16. Admin can create an evacuation centre.
  await assertSucceeds(
    setDoc(doc(adminDb, "evacuation_center/centre2"), {
      center_name: "Second Test Centre",
      address: "Test Address",
      district: "Kota Bharu",
      contact: "0123456789",
      email: "test@example.com",
      capacity: 100,
      total_victim: 0,
      total_family: 0,
      manager_id: "manager2",
      approval_status: "approved",
      status: "active",
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can create an evacuation centre.");


  // 16A. Admin can create an evacuation centre without a capacity value.
  await assertSucceeds(
    setDoc(doc(adminDb, "evacuation_center/centre3"), {
      center_name: "Centre Without Capacity",
      address: "Test Address",
      district: "Kota Bharu",
      contact: "0123456789",
      email: "test@example.com",
      total_victim: 0,
      total_family: 0,
      manager_id: "manager2",
      approval_status: "approved",
      status: "active",
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can create a centre without capacity.");

  // 16B. Admin cannot create a centre with capacity of 0.
  await assertFails(
    setDoc(doc(adminDb, "evacuation_center/centre4"), {
      center_name: "Invalid Capacity Centre",
      address: "Test Address",
      district: "Kota Bharu",
      capacity: 0,
      manager_id: "manager2",
      approval_status: "approved",
      status: "active",
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin cannot create a centre with zero capacity.");

  // 16C. Admin cannot create a centre with a decimal capacity.
  await assertFails(
    setDoc(doc(adminDb, "evacuation_center/centre5"), {
      center_name: "Decimal Capacity Centre",
      address: "Test Address",
      district: "Kota Bharu",
      capacity: 10.5,
      manager_id: "manager2",
      approval_status: "approved",
      status: "active",
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin cannot create a centre with decimal capacity.");

  // 16D. Admin can create a pending centre without capacity.
  await assertSucceeds(
    setDoc(doc(adminDb, "evacuation_center/centre6"), {
      center_name: "Pending Centre Without Capacity",
      address: "Test Address",
      district: "Kota Bharu",
      manager_id: "manager2",
      approval_status: "pending",
      status: "inactive",
      total_victim: 0,
      total_family: 0,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can create a pending centre without capacity.");

  // 16E. Admin cannot create a pending centre as operationally active.
  await assertFails(
    setDoc(doc(adminDb, "evacuation_center/centre7"), {
      center_name: "Invalid Active Pending Centre",
      address: "Test Address",
      district: "Kota Bharu",
      manager_id: "manager2",
      approval_status: "pending",
      status: "active",
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Pending centre cannot be created as active.");


  // 17. Admin can edit a centre and assign its manager.
  await assertSucceeds(
    updateDoc(doc(adminDb, "evacuation_center/centre1"), {
      center_name: "Updated Test Centre",
      manager_id: "manager2",
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can edit a centre and assign a manager.");

  // 17A. Admin cannot activate a pending evacuation centre.
  await assertFails(
    updateDoc(doc(adminDb, "evacuation_center/centre6"), {
      status: "active",
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin cannot activate a pending centre.");

  // 18. Admin can update a manager's permitted profile fields,
  // including assigned centre IDs.
  await assertSucceeds(
    updateDoc(doc(adminDb, "pps_manager/manager2"), {
      name: "Updated Test Manager",
      phone: "0123456789",
      status: "active",
      centre_ids: ["centre1"],
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can update manager profile and centre assignments.");

  // 18A. Admin can remove a manager's centre assignment.
  await assertSucceeds(
    updateDoc(doc(adminDb, "pps_manager/manager2"), {
      centre_ids: [],
      updated_at: serverTimestamp()
    })
  );
  console.log("PASS: Admin can remove manager centre assignments.");

  // 18B. Manager cannot change their own centre assignment.
  await assertFails(
    updateDoc(doc(managerDb, "pps_manager/manager1"), {
      centre_ids: ["centre2"]
    })
  );
  console.log("PASS: Manager cannot change their own centre assignment.");

  // 19. Manager cannot change their own role or verification status.
  await assertFails(
    updateDoc(doc(managerDb, "pps_manager/manager1"), {
      role: "admin",
      is_verified: true
    })
  );
  console.log("PASS: Manager cannot elevate their own permissions.");

  // 20. Donor can create their own profile.
  await assertSucceeds(
    setDoc(doc(donorDb, "donor_profiles/donor1"), {
      displayName: "Test Donor",
      photoURL: "",
      updatedAt: serverTimestamp()
    })
  );
  console.log("PASS: Donor can create their own profile.");

  // 21. Donor can update their own profile.
  await assertSucceeds(
    updateDoc(doc(donorDb, "donor_profiles/donor1"), {
      displayName: "Updated Donor",
      updatedAt: serverTimestamp()
    })
  );
  console.log("PASS: Donor can update their own profile.");

  // 22. Donor cannot update another donor's profile.
  await assertFails(
    updateDoc(doc(donorDb, "donor_profiles/donor2"), {
      displayName: "Unauthorized Update"
    })
  );
  console.log("PASS: Donor cannot update another donor's profile.");

  // 23. Donor can read their own notification.
  await assertSucceeds(
    getDoc(doc(donorDb, "donor_notifications/notification1"))
  );
  console.log("PASS: Donor can read their own notification.");

  // 24. Donor cannot read another donor's notification.
  await assertFails(
    getDoc(doc(donorDb, "donor_notifications/notification2"))
  );
  console.log("PASS: Donor cannot read another donor's notification.");

  // 25. Donor can mark their own notification as read.
  await assertSucceeds(
    updateDoc(doc(donorDb, "donor_notifications/notification1"), {
      is_read: true
    })
  );
  console.log("PASS: Donor can mark their own notification as read.");

  // 26. Donor cannot delete their notification.
  await assertFails(
    deleteDoc(doc(donorDb, "donor_notifications/notification1"))
  );
  console.log("PASS: Donor cannot delete their notification.");

  // 26A. Admin cannot create a verification notification.
  await assertFails(
    setDoc(
      doc(adminDb, "donor_notifications/verification_donation2"),
      {
        donor_uid: "donor2",
        donation_id: "donation2",
        center_id: "centre1",
        type: "donation_verified",
        title: "Donation Verified",
        message: "Donation verified by admin.",
        item_name: "Rice",
        manager_uid: "admin1",
        manager_name: "Test Admin",
        created_at: serverTimestamp(),
        is_read: false
      }
    )
  );
  console.log("PASS: Admin cannot create a verification notification.");

  // 26B. Manager cannot create a notification without verification.
  await assertFails(
    setDoc(
      doc(managerDb, "donor_notifications/verification_donation1"),
      {
        donor_uid: "donor1",
        donation_id: "donation1",
        center_id: "centre1",
        type: "donation_verified",
        title: "Donation Verified",
        message: "Donation verified by manager.",
        item_name: "Rice",
        manager_uid: "manager1",
        manager_name: "Test Manager",
        created_at: serverTimestamp(),
        is_read: false
      }
    )
  );
  console.log("PASS: Manager cannot create a notification without verification.");

  // 26C. Manager cannot create a notification for a different donor.
  const wrongDonorBatch = writeBatch(managerDb);

  wrongDonorBatch.update(
    doc(managerDb, "donation_ledger/donation1"),
    {
      verification_status: "verified",
      verified_at: serverTimestamp(),
      verified_by: "manager1",
      verified_by_name: "Test Manager"
    }
  );

  wrongDonorBatch.set(
    doc(managerDb, "donor_notifications/verification_donation1"),
    {
      donor_uid: "donor2",
      donation_id: "donation1",
      center_id: "centre1",
      type: "donation_verified",
      title: "Donation Verified",
      message: "Donation verified by manager.",
      item_name: "Rice",
      manager_uid: "manager1",
      manager_name: "Test Manager",
      created_at: serverTimestamp(),
      is_read: false
    }
  );

  await assertFails(wrongDonorBatch.commit());
  console.log("PASS: Manager cannot notify a different donor.");

  // 26D. Manager cannot create a duplicate notification after verification.
  await assertFails(
    setDoc(
      doc(managerDb, "donor_notifications/verification_donation3"),
      {
        donor_uid: "donor3",
        donation_id: "donation3",
        center_id: "centre1",
        type: "donation_verified",
        title: "Donation Verified",
        message: "Duplicate notification.",
        item_name: "Rice",
        manager_uid: "manager1",
        manager_name: "Test Manager",
        created_at: serverTimestamp(),
        is_read: false
      }
    )
  );
  console.log("PASS: Manager cannot create a duplicate verification notification.");

  // 26E. The correct donor can read the verification notification.
  await assertSucceeds(
    getDoc(
      doc(donor3Db, "donor_notifications/verification_donation3")
    )
  );
  console.log("PASS: Donor can read their verification notification.");

  // 27. Manager can create a request for their assigned centre.
  await assertSucceeds(
    setDoc(doc(manager2Db, "supply_request/request2"), {
      center_id: "centre1",
      item_name: "Drinking Water",
      category: "Water",
      quantity_needed: 50,
      quantity_funded: 0,
      request_status: "pending",
      unit: "cartons",
      unit_price: 3.50,
      description: "Drinking water supplies",
      created_by: "manager2",
      created_at: serverTimestamp()
    })
  );
  console.log("PASS: Manager can create a request for assigned centre.");

  // 28. Manager cannot create a request for another centre.
  await assertFails(
    setDoc(doc(managerDb, "supply_request/request3"), {
      center_id: "centre2",
      item_name: "Blankets",
      category: "Non-food",
      quantity_needed: 30,
      quantity_funded: 0,
      request_status: "pending",
      created_by: "manager1",
      created_at: serverTimestamp()
    })
  );
  console.log("PASS: Manager cannot create a request for another centre.");

  // 29. Manager can edit their own centre's request.
  await assertSucceeds(
    updateDoc(doc(manager2Db, "supply_request/request1"), {
      item_name: "Rice and Food Supplies",
      quantity_needed: 120,
      unit_price: 28.00
    })
  );
  console.log("PASS: Manager can edit their own centre's request.");

  // 30. Another manager cannot edit the request.
  await assertFails(
    updateDoc(doc(managerDb, "supply_request/request1"), {
      item_name: "Unauthorized Edit"
    })
  );
  console.log("PASS: Another manager cannot edit the request.");

  // 31. Manager cannot change funding fields.
  await assertFails(
    updateDoc(doc(manager2Db, "supply_request/request1"), {
      quantity_funded: 50
    })
  );
  console.log("PASS: Manager cannot change funding fields.");

  // 32. Donor cannot edit request details.
  await assertFails(
    updateDoc(doc(donorDb, "supply_request/request1"), {
      item_name: "Unauthorized Donor Edit"
    })
  );
  console.log("PASS: Donor cannot edit request details.");

  // 33. Donor can complete a valid atomic funding transaction.
  const batch = writeBatch(donorDb);

  batch.set(doc(donorDb, "donation_ledger/donation4"), {
    center_id: "centre1",
    request_id: "request1",
    amount_simulated: 20,
    quantity_donated: 5,
    donor_name: "Test Donor",
    donor_uid: "donor1",
    is_anonymous: false,
    public_donor_name: "Test Donor",
    fulfillment_status: "funded",
    payment_method: "FPX Banking",
    timestamp: serverTimestamp()
  });

  batch.update(doc(donorDb, "supply_request/request1"), {
    quantity_funded: 5,
    request_status: "partially funded",
    last_donation_id: "donation4"
  });

  await assertSucceeds(batch.commit());

  console.log("PASS: Donor can complete a valid atomic funding transaction.");

  // 34. Donation cannot be created without a matching request update.
  const invalidBatch1 = writeBatch(donorDb);

  invalidBatch1.set(doc(donorDb, "donation_ledger/donation5"), {
    center_id: "centre1",
    request_id: "request1",
    amount_simulated: 20,
    quantity_donated: 5,
    donor_name: "Test Donor",
    donor_uid: "donor1",
    is_anonymous: false,
    public_donor_name: "Test Donor",
    fulfillment_status: "funded",
    timestamp: serverTimestamp()
  });

  await assertFails(invalidBatch1.commit());

  console.log("PASS: Donation rejected without matching request update.");

  // 35. Donation with an incorrect donor_uid is rejected.
  const invalidBatch2 = writeBatch(donorDb);

  invalidBatch2.set(doc(donorDb, "donation_ledger/donation6"), {
    center_id: "centre1",
    request_id: "request1",
    amount_simulated: 20,
    quantity_donated: 5,
    donor_name: "Test Donor",
    donor_uid: "donor2",
    is_anonymous: false,
    public_donor_name: "Test Donor",
    fulfillment_status: "funded",
    timestamp: serverTimestamp()
  });

  invalidBatch2.update(doc(donorDb, "supply_request/request1"), {
    quantity_funded: 10,
    request_status: "partially funded",
    last_donation_id: "donation6"
  });

  await assertFails(invalidBatch2.commit());

  console.log("PASS: Donation with incorrect donor_uid is rejected.");

  // 36. Funding update without a matching donation record is rejected.
  const invalidBatch3 = writeBatch(donorDb);

  invalidBatch3.update(doc(donorDb, "supply_request/request1"), {
    quantity_funded: 15,
    request_status: "partially funded",
    last_donation_id: "nonexistent_donation"
  });

  await assertFails(invalidBatch3.commit());

  console.log("PASS: Funding update without matching donation is rejected.");

  // 37. Donation exceeding the required quantity is rejected.
  const invalidBatch4 = writeBatch(donorDb);

  invalidBatch4.set(doc(donorDb, "donation_ledger/donation7"), {
    center_id: "centre1",
    request_id: "request1",
    amount_simulated: 384,
    quantity_donated: 96,
    donor_name: "Test Donor",
    donor_uid: "donor1",
    is_anonymous: false,
    public_donor_name: "Test Donor",
    fulfillment_status: "funded",
    timestamp: serverTimestamp()
  });

  invalidBatch4.update(doc(donorDb, "supply_request/request1"), {
    quantity_funded: 101,
    request_status: "fulfilled",
    last_donation_id: "donation7"
  });

  await assertFails(invalidBatch4.commit());

  console.log("PASS: Donation exceeding required quantity is rejected.");

  // 38. Donation with an invalid fulfillment status is rejected.
  const invalidBatch5 = writeBatch(donorDb);

  invalidBatch5.set(doc(donorDb, "donation_ledger/donation8"), {
    center_id: "centre1",
    request_id: "request1",
    amount_simulated: 20,
    quantity_donated: 5,
    donor_name: "Test Donor",
    donor_uid: "donor1",
    is_anonymous: false,
    public_donor_name: "Test Donor",
    fulfillment_status: "received",
    timestamp: serverTimestamp()
  });

  await assertFails(invalidBatch5.commit());

  console.log("PASS: Donation with invalid fulfillment status is rejected.");

  // 39. Donor cannot add verification fields when creating a donation.
  const invalidBatch6 = writeBatch(donorDb);

  invalidBatch6.set(doc(donorDb, "donation_ledger/donation9"), {
    center_id: "centre1",
    request_id: "request1",
    amount_simulated: 20,
    quantity_donated: 5,
    donor_name: "Test Donor",
    donor_uid: "donor1",
    is_anonymous: false,
    public_donor_name: "Test Donor",
    fulfillment_status: "funded",
    payment_method: "FPX Banking",
    timestamp: serverTimestamp(),
    verification_status: "verified"
  });

  invalidBatch6.update(doc(donorDb, "supply_request/request1"), {
    quantity_funded: 10,
    request_status: "partially funded",
    last_donation_id: "donation9"
  });

  await assertFails(invalidBatch6.commit());

  console.log("PASS: Donor cannot self-verify a donation.");

  // 40. Active Admin can create a PPS Manager profile.
  const newManagerProfile = {
    created_by: "admin1",
    created_by_name: "Test Admin",
    centre_ids: ["centre1"],
    email: "new.manager@test.com",
    is_verified: true,
    name: "New Test Manager",
    phone: "0123456789",
    role: "pps_manager",
    staff_id: "DANA-TEST-003",
    state: "Kelantan",
    status: "active",
    created_at: serverTimestamp(),
    updated_at: serverTimestamp()
  };

  await assertSucceeds(
    setDoc(
      doc(adminDb, "pps_manager/new-manager-test"),
      newManagerProfile
    )
  );

  console.log("PASS: Active Admin can create a PPS Manager profile.");

  // 41. Manager cannot create another PPS Manager profile.
  await assertFails(
    setDoc(
      doc(managerDb, "pps_manager/unauthorized-manager"),
      {
        ...newManagerProfile,
        staff_id: "DANA-TEST-004"
      }
    )
  );

  console.log("PASS: Manager cannot create another manager profile.");

  // 42. Donor cannot create a PPS Manager profile.
  await assertFails(
    setDoc(
      doc(donorDb, "pps_manager/unauthorized-donor"),
      {
        ...newManagerProfile,
        staff_id: "DANA-TEST-005"
      }
    )
  );

  console.log("PASS: Donor cannot create a manager profile.");

  // 43. Unauthenticated user cannot create a PPS Manager profile.
  await assertFails(
    setDoc(
      doc(strangerDb, "pps_manager/unauthorized-stranger"),
      {
        ...newManagerProfile,
        staff_id: "DANA-TEST-006"
      }
    )
  );

  console.log("PASS: Unauthenticated user cannot create a manager profile.");

  console.log("\nALL FIRESTORE SECURITY TESTS PASSED.");
} finally {
  await env.cleanup();
}
