import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import { addDoc, collection, doc, getDoc, onSnapshot, query, serverTimestamp, updateDoc, where } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// Prevent logged-out users from viewing cached PPS Manager pages.
window.addEventListener("pageshow", async (event) => {
  if (!event.persisted) return;

  try {
    await auth.authStateReady();

    if (!auth.currentUser) {
      window.location.replace("login.html");
      return;
    }

    window.location.reload();
  } catch (error) {
    console.error("Authentication restoration check failed:", error);
    window.location.replace("login.html");
  }
});

const $ = id => document.getElementById(id);
let currentUser = null, managerProfile = null, centres = [], applications = [];
let stopCentres = null, stopApplications = null;
const pageMessage = $("centrePageMessage");

function esc(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c])); }
function message(msg, error = false) { pageMessage.textContent = msg; pageMessage.classList.toggle("error", error); pageMessage.hidden = false; }
function connection(label, live = false) { $("connectionLabel").textContent = label; if (live) { $("connectionLabel").style.background = "#e4f8ec"; $("connectionLabel").style.color = "#13834b"; } }
function statusClass(s) { s = String(s || "active").toLowerCase(); return s === "full" ? "full" : (["closed", "inactive"].includes(s) ? "closed" : ""); }
function dateText(v) { if (!v) return "Date not available"; const d = v.toDate ? v.toDate() : new Date(v); return isNaN(d.getTime()) ? "Date not available" : d.toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" }); }

function renderSummary() {
  $("totalCentres").textContent = centres.length;
  $("activeCentres").textContent = centres.filter(c => String(c.status || "active").toLowerCase() === "active").length;
  $("totalCentreVictims").textContent = centres.reduce((n, c) => n + (Number(c.total_victim) || 0), 0);
  $("totalCentreFamilies").textContent = centres.reduce((n, c) => n + (Number(c.total_family) || 0), 0);
}
function renderCentres() {
  $("centreCardGrid").innerHTML = centres.map(c => `
 <article class="centre-management-card">
 <div class="centre-card-top"><div class="centre-card-icon">⌂</div><span class="centre-card-status ${statusClass(c.status)}">${esc(c.status || "Active")}</span></div>
 <h3>${esc(c.center_name || "Unnamed Evacuation Centre")}</h3><p class="centre-card-address">${esc(c.district || "District not provided")}</p>
 <div class="centre-card-statistics"><div><strong>${Number(c.total_victim) || 0}</strong><span>Victims</span></div><div><strong>${Number(c.total_family) || 0}</strong><span>Families</span></div></div>
 <div class="centre-card-actions">
<button type="button" data-view="${esc(c.id)}">Details</button>
<button type="button" data-edit="${esc(c.id)}">Edit</button><a class="primary" href="pps-manager-requests.html?centreId=${encodeURIComponent(c.id)}">Requests</a><a href="pps-manager-donations.html?centreId=${encodeURIComponent(c.id)}">Donations</a><a href="pps-manager-fulfilment.html?centreId=${encodeURIComponent(c.id)}">Fulfilment</a></div>
 </article>`).join("");
  $("centreEmptyState").hidden = centres.length > 0; renderSummary();
}

function renderApplications() {
  $("submissionList").innerHTML = applications.map(a => {
    const s = String(a.status || "pending").toLowerCase();
    const cls = ["pending", "approved", "rejected"].includes(s)
      ? s
      : "pending";

    const rejectionInfo = s === "rejected" && a.rejection_reason
      ? `
                <small class="submission-rejection-reason">
                    <strong>Reason:</strong> ${esc(a.rejection_reason)}
                </small>
            `
      : "";

    return `
            <div class="submission-row">
                <div>
                    <strong>${esc(a.centre_name || "Centre application")}</strong>
                    <small>
                        ${esc(a.district || "District not provided")}
                        · Submitted ${esc(dateText(a.created_at))}
                    </small>
                    ${rejectionInfo}
                </div>

                <span class="submission-status ${cls}">
                    ${esc(s.charAt(0).toUpperCase() + s.slice(1))}
                </span>
            </div>
        `;
  }).join("");

  $("submissionEmptyState").hidden = applications.length > 0;
}

function showDetails(id) {
  const c = centres.find(x => x.id === id); if (!c) return;
  $("centreDetailsTitle").textContent = c.center_name || "Centre Details";
  const rows = [["Centre Name", c.center_name], ["District", c.district], ["Status", c.status || "Active"], ["Total Victims", Number(c.total_victim) || 0], ["Total Families", Number(c.total_family) || 0], ["Centre ID", c.id]];
  $("centreDetailsContent").innerHTML = rows.map(([k, v]) => `<div class="centre-detail-row"><span>${esc(k)}</span><strong>${esc(v || "Not provided")}</strong></div>`).join("") + `<div class="centre-message">Use the centre shortcuts on its card to open the related operational pages.</div>`;
  $("centreDetailsModal").hidden = false;
}

function openEditCentre(id) {
  const c = centres.find(x => x.id === id);

  if (!c || !currentUser || c.manager_id !== currentUser.uid) {
    message("You can only edit a centre assigned to your account.", true);
    return;
  }

  $("editCentreId").value = c.id;
  $("editCentreName").value = c.center_name || "";
  $("editCentreDistrict").value = c.district || "";
  $("editCentreCapacity").value = c.capacity ?? c.total_capacity ?? 1;
  $("editCentreVictims").value = c.total_victim ?? 0;
  $("editCentreFamilies").value = c.total_family ?? 0;
  $("editCentreContact").value = c.contact || "";

  $("editCentreModal").hidden = false;
}

function closeForm() { $("centreModal").hidden = true; $("centreSubmissionForm").reset(); $("centreVictimsInput").value = 0; $("centreFamiliesInput").value = 0; $("centreCapacityInput").value = 1; }

function listen(uid) {
  if (stopCentres) stopCentres(); if (stopApplications) stopApplications();
  const cq = query(collection(db, "evacuation_center"), where("manager_id", "==", uid));
  stopCentres = onSnapshot(cq, snap => {
    centres = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.center_name || "").localeCompare(String(b.center_name || "")));
    renderCentres(); connection("LIVE DATA", true);
  }, err => { console.error(err); message("Could not load assigned centres. Check evacuation_center read access and manager_id assignment.", true); connection("CONNECTION ERROR"); });
  const aq = query(collection(db, "centre_submissions"), where("manager_id", "==", uid));
  stopApplications = onSnapshot(aq, snap => {
    applications = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0)); renderApplications();
  }, err => { console.error(err); message("Centres loaded, but applications could not be loaded. Check centre_submissions rules.", true); });
}

$("centreSubmissionForm").addEventListener("submit", async e => {
  e.preventDefault(); if (!currentUser || !managerProfile) return;
  const victims = Number($("centreVictimsInput").value), families = Number($("centreFamiliesInput").value);
  const capacity = Number($("centreCapacityInput").value);
  if (!Number.isInteger(victims) || victims < 0 || !Number.isInteger(families) || families < 0) { message("Victim and family estimates must be whole numbers of zero or more.", true); return; }
  if (!Number.isInteger(capacity) || capacity < 1) { message("Proposed centre capacity must be a whole number greater than zero.", true); return; }
  const btn = $("submitCentreButton"); btn.disabled = true; btn.textContent = "Submitting...";
  try {
    await addDoc(collection(db, "centre_submissions"), {
      centre_name: $("centreNameInput").value.trim(), address: $("centreAddressInput").value.trim(), district: $("centreDistrictInput").value.trim(),
      contact_number: $("centreContactInput").value.trim(), email: $("centreEmailInput").value.trim(),
      proposed_total_victim: victims, proposed_total_family: families, proposed_capacity: capacity, manager_id: currentUser.uid,
      manager_name: managerProfile.name || currentUser.email || "PPS Manager", manager_email: currentUser.email || "",
      created_by: currentUser.uid, status: "pending", created_at: serverTimestamp()
    });
    closeForm(); message("Centre application submitted. It will remain pending until Admin approval.");
  } catch (err) { console.error(err); message("Unable to submit application: " + err.message, true); }
  finally { btn.disabled = false; btn.textContent = "Submit for Approval"; }
});

$("editCentreForm").addEventListener("submit", async e => {
  e.preventDefault();

  if (!currentUser) return;

  const id = $("editCentreId").value;
  const centre = centres.find(c => c.id === id);

  if (!centre || centre.manager_id !== currentUser.uid) {
    message("You are not authorised to edit this centre.", true);
    return;
  }

  const name = $("editCentreName").value.trim();
  const district = $("editCentreDistrict").value.trim();
  const capacity = Number($("editCentreCapacity").value);
  const victims = Number($("editCentreVictims").value);
  const families = Number($("editCentreFamilies").value);
  const contact = $("editCentreContact").value.trim();

  if (!name || !district) {
    message("Centre name and district are required.", true);
    return;
  }

  if (!Number.isInteger(capacity) || capacity < 1) {
    message("Capacity must be a whole number greater than zero.", true);
    return;
  }

  if (!Number.isInteger(victims) || victims < 0) {
    message("Total victims must be a whole number of zero or more.", true);
    return;
  }

  if (!Number.isInteger(families) || families < 0) {
    message("Total families must be a whole number of zero or more.", true);
    return;
  }

  if (victims > capacity) {
    message("Total victims cannot exceed maximum capacity.", true);
    return;
  }

  const btn = $("saveEditCentre");
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    await updateDoc(doc(db, "evacuation_center", id), {
      center_name: name,
      district: district,
      capacity: capacity,
      total_victim: victims,
      total_family: families,
      contact: contact,
      updated_at: serverTimestamp()
    });

    $("editCentreModal").hidden = true;
    message("Centre information updated successfully.");
  } catch (err) {
    console.error(err);
    message("Unable to update centre: " + err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Changes";
  }
});

$("addCentreButton").addEventListener("click", () => { $("centreSubmissionForm").reset(); $("centreVictimsInput").value = 0; $("centreFamiliesInput").value = 0; $("centreCapacityInput").value = 1; $("centreModal").hidden = false; });
$("closeCentreModal").addEventListener("click", closeForm); $("cancelCentreForm").addEventListener("click", closeForm);
$("closeCentreDetails").addEventListener("click", () => $("centreDetailsModal").hidden = true);
$("closeCentreDetailsButton").addEventListener("click", () => $("centreDetailsModal").hidden = true);
function closeEditCentre() {
  $("editCentreModal").hidden = true;
  $("editCentreForm").reset();
}

$("closeEditCentre").addEventListener("click", closeEditCentre);
$("cancelEditCentre").addEventListener("click", closeEditCentre);
$("centreCardGrid").addEventListener("click", e => {
  const editButton = e.target.closest("button[data-edit]");
  const viewButton = e.target.closest("button[data-view]");

  if (editButton) {
    openEditCentre(editButton.dataset.edit);
    return;
  }

  if (viewButton) {
    showDetails(viewButton.dataset.view);
  }
});
for (const id of ["centreModal", "centreDetailsModal", "editCentreModal"]) $(id).addEventListener("click", e => { if (e.target === $(id)) $(id).hidden = true; });
document.addEventListener("keydown", e => { if (e.key === "Escape") { $("centreModal").hidden = true; $("centreDetailsModal").hidden = true; $("editCentreModal").hidden = true; } });
$("managerLogout").addEventListener("click", async () => { try { if (stopCentres) stopCentres(); if (stopApplications) stopApplications(); await signOut(auth); window.location.replace("login.html"); } catch (e) { message("Unable to log out: " + e.message, true); } });

onAuthStateChanged(auth, async user => {
  if (!user) { window.location.replace("login.html"); return; } currentUser = user;
  try {
    const snap = await getDoc(doc(db, "pps_manager", user.uid)); if (!snap.exists()) throw new Error("PPS Manager profile was not found.");
    managerProfile = snap.data();
    if (managerProfile.role !== "pps_manager" || managerProfile.status !== "active" || managerProfile.is_verified !== true) throw new Error("This PPS Manager account is not active or verified.");
    const name = managerProfile.name || user.email || "PPS Manager"; $("managerName").textContent = name; $("managerAvatar").textContent = name.charAt(0).toUpperCase(); $("managerTopAvatar").textContent = name.charAt(0).toUpperCase();
    listen(user.uid);
  } catch (e) { console.error(e); message(e.message || "Unable to verify manager account.", true); connection("ACCESS ERROR"); }
});
