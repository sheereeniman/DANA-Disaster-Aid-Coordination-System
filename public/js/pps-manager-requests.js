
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
let currentUser = null, managerProfile = null, centres = [], requests = [];
let centreListeners = [], stopCentres = null, selectedCentreFromUrl = "";
let submitting = false;

function showMessage(text, error = false) {
  const el = $("requestPageMessage");
  el.textContent = text;
  el.hidden = false;
  el.className = error ? "request-error" : "request-success";
}

function setConnection(text, live = false) {
  const el = $("connectionLabel");
  el.textContent = text;
  if (live) {
    el.style.background = "#e4f8ec";
    el.style.color = "#13834b";
  }
}

function centreName(id) {
  return centres.find(c => c.id === id)?.center_name || "Unknown centre";
}

function statusFor(r) {
  const funded = Number(r.quantity_funded) || 0;
  const needed = Number(r.quantity_needed) || 0;

  if (needed > 0 && funded >= needed) return "Fulfilled";
  if (funded > 0) return "Partially Funded";
  return "Pending";
}

function statusClass(s) {
  return s.toLowerCase().replaceAll(" ", "-");
}

function formatRM(value) {
  return Number(value || 0).toLocaleString("en-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2
  });
}

function updateEstimatedCost() {
  const quantity = Number($("requestQuantity").value) || 0;
  const price = Number($("requestUnitPrice").value) || 0;

  $("requestEstimatedCost").textContent =
    formatRM(quantity * price);
}

$("requestUnitPrice").required = true;

function updateCostPreview() {
  const quantity = Number($("requestQuantity").value) || 0;
  const unitPrice = Number($("requestUnitPrice").value) || 0;

  $("requestCostPreview").textContent =
    `Estimated Total Cost: ${formatRM(quantity * unitPrice)}`;
}

function currentFilteredRequests() {
  const term = $("requestSearch").value.trim().toLowerCase();
  const centre = $("requestCentreFilter").value || "all";
  const status = $("requestStatusFilter").value || "all";

  return requests.filter(r => {
    const s = statusFor(r).toLowerCase();

    return (centre === "all" || r.center_id === centre)
      && (status === "all" || s === status)
      && (`${r.item_name || ""} ${r.category || ""} ${centreName(r.center_id)}`.toLowerCase().includes(term));
  });
}

function updateStats() {
  const visible = currentFilteredRequests();

  $("totalRequests").textContent = visible.length;
  $("pendingRequests").textContent = visible.filter(r => statusFor(r) !== "Fulfilled").length;
  $("fulfilledRequests").textContent = visible.filter(r => statusFor(r) === "Fulfilled").length;
}

function render() {
  const filtered = currentFilteredRequests();
  const body = $("requestTableBody");

  body.replaceChildren();

  filtered.forEach(r => {
    const needed = Number(r.quantity_needed) || 0;
    const funded = Number(r.quantity_funded) || 0;
    const pct = needed > 0 ? Math.min(100, Math.round(funded / needed * 100)) : 0;
    const status = statusFor(r);

    const tr = document.createElement("tr");

    const hasUnitPrice =
      Number.isFinite(Number(r.unit_price)) &&
      r.unit_price !== null &&
      r.unit_price !== undefined &&
      r.unit_price !== "";

    const unitPrice = hasUnitPrice ? Number(r.unit_price) : null;
    const estimatedCost = hasUnitPrice ? needed * unitPrice : null;

    const cells = [
      r.item_name || "Unnamed item",
      centreName(r.center_id),
      `${needed}${r.unit ? " " + r.unit : ""}`,
      hasUnitPrice ? formatRM(unitPrice) : "—",
      hasUnitPrice ? formatRM(estimatedCost) : "—",
      `${funded}${r.unit ? " " + r.unit : ""}`
    ];

    cells.forEach(value => {
      const td = document.createElement("td");
      td.textContent = value;
      tr.appendChild(td);
    });

    const progress = document.createElement("td");

    progress.innerHTML = `
      <div class="request-progress">
        <div class="request-progress-fill" style="width:${pct}%"></div>
      </div>
      <small style="display:block;margin-top:6px">${pct}%</small>
    `;

    tr.appendChild(progress);

    const statusTd = document.createElement("td");
    const badge = document.createElement("span");

    badge.className = `request-status ${statusClass(status)}`;
    badge.textContent = status;

    statusTd.appendChild(badge);
    tr.appendChild(statusTd);

    const action = document.createElement("td");
    const edit = document.createElement("button");

    edit.type = "button";
    edit.className = "request-action-button";
    edit.textContent = "Edit";

    edit.addEventListener("click", () => openEdit(r.id));

    action.appendChild(edit);
    tr.appendChild(action);

    body.appendChild(tr);
  });

  $("requestEmptyState").hidden = filtered.length !== 0;

  $("requestRecordCount").textContent =
    `Showing ${filtered.length} of ${requests.length} requests`;

  updateStats();
}

function updateCentreBanner() {
  const selected = $("requestCentreFilter").value || "all";

  const summary = $("managerCentreSummary");
  const detail = $("managerCentreDetail");

  const selectedCentre = centres.find(c => c.id === selected);

  if (summary) {
    summary.textContent =
      `${centres.length} assigned centre${centres.length === 1 ? "" : "s"}`;
  }

  if (detail) {
    detail.textContent = selectedCentre
      ? selectedCentre.center_name || "Unnamed Centre"
      : "All Assigned Centres";
  }
}

function populateCentreFilter() {
  const select = $("requestCentreFilter");
  const previous = select.value || "all";

  select.replaceChildren(new Option("All Assigned Centres", "all"));

  centres.forEach(c => {
    select.add(new Option(c.center_name || "Unnamed centre", c.id));
  });

  const urlId = new URLSearchParams(location.search).get("centreId");
  const desired = urlId && centres.some(c => c.id === urlId) ? urlId : previous;

  select.value = centres.some(c => c.id === desired) ? desired : "all";

  updateCentreBanner();
}

function populateFormCentres(selected = "") {
  const select = $("requestCentre");

  select.replaceChildren(new Option("Select evacuation centre", ""));

  centres.forEach(c => {
    select.add(new Option(c.center_name || "Unnamed centre", c.id));
  });

  if (selected && centres.some(c => c.id === selected)) {
    select.value = selected;
  } else if (centres.length === 1) {
    select.value = centres[0].id;
  }
}

function openAdd() {
  if (!centres.length) {
    showMessage("You need at least one approved centre assigned to your account before creating a request.", true);
    return;
  }

  $("requestForm").reset();

  $("requestId").value = "";

  // Price is mandatory for every new request.
  $("requestUnitPrice").required = true;
  $("priceRequiredMark").hidden = false;
  updateCostPreview();

  const chosen = $("requestCentreFilter").value;

  populateFormCentres(
    chosen !== "all" ? chosen : (selectedCentreFromUrl || "")
  );

  $("requestModalTitle").textContent = "Add Supply Request";
  $("requestModal").hidden = false;
}

function openEdit(id) {
  const r = requests.find(x => x.id === id);
  if (!r) return;

  $("requestForm").reset();
  $("requestId").value = r.id;

  populateFormCentres(r.center_id);

  $("requestCentre").value = r.center_id;
  $("requestItemName").value = r.item_name || "";
  $("requestCategory").value = r.category || "Other";
  $("requestQuantity").value = Number(r.quantity_needed) || 1;

  const hasPrice =
    r.unit_price !== undefined &&
    r.unit_price !== null &&
    r.unit_price !== "";

  $("requestUnitPrice").value = hasPrice
    ? Number(r.unit_price).toFixed(2)
    : "";

  $("requestUnitPrice").required = hasPrice;
  $("priceRequiredMark").hidden = !hasPrice;

  $("requestUnit").value = r.unit || "";
  $("requestDescription").value = r.description || "";

  updateEstimatedCost();
  updateCostPreview();

  $("requestModalTitle").textContent = "Edit Supply Request";
  $("requestModal").hidden = false;
}

function closeModal() {
  $("requestModal").hidden = true;
}


async function saveRequest(event) {
  event.preventDefault();

  if (submitting) return;

  const id = $("requestId").value;
  const centreId = $("requestCentre").value;
  const item = $("requestItemName").value.trim();
  const category = $("requestCategory").value;
  const needed = Number($("requestQuantity").value);
  const unit = $("requestUnit").value;
  const priceInput = $("requestUnitPrice").value.trim();
  const description = $("requestDescription").value.trim();

  const existing = requests.find(r => r.id === id);

  const hasPriceInput = priceInput !== "";
  const unitPrice = hasPriceInput ? Number(priceInput) : null;

  const existingHasPrice = existing &&
    existing.unit_price !== undefined &&
    existing.unit_price !== null &&
    existing.unit_price !== "";

  if (!centres.some(c => c.id === centreId)) {
    showMessage("Select a centre assigned to your account.", true);
    return;
  }

  if (
    !item ||
    !category ||
    !Number.isInteger(needed) ||
    needed < 1
  ) {
    showMessage(
      "Enter a valid item, category and whole-number quantity greater than zero.",
      true
    );
    return;
  }

  if (!hasPriceInput) {
    showMessage("Price per unit is required.", true);
    return;
  }

  if (
    hasPriceInput &&
    (!Number.isFinite(unitPrice) || unitPrice <= 0)
  ) {
    showMessage("Price per unit must be greater than RM0.", true);
    return;
  }

  if (
    existing &&
    needed < (Number(existing.quantity_funded) || 0)
  ) {
    showMessage(
      "Quantity needed cannot be lower than the quantity already funded.",
      true
    );
    return;
  }

  const btn = $("saveRequestButton");

  submitting = true;
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    if (existing) {
      const updates = {
        item_name: item,
        category,
        quantity_needed: needed,
        unit,
        description
      };

      updates.unit_price = Math.round(unitPrice * 100) / 100;

      await updateDoc(doc(db, "supply_request", id), updates);

      showMessage("Supply request updated successfully.");

    } else {
      const roundedUnitPrice = Math.round(unitPrice * 100) / 100;

      await addDoc(collection(db, "supply_request"), {
        center_id: centreId,
        item_name: item,
        category,
        quantity_needed: needed,
        unit_price: roundedUnitPrice,
        quantity_funded: 0,
        request_status: "pending",
        unit,
        description,
        created_by: currentUser.uid,
        created_at: serverTimestamp()
      });

      showMessage("New supply request saved successfully.");
    }

    closeModal();

  } catch (err) {
    console.error("Supply request save failed:", err);
    showMessage(`Unable to save request: ${err.message}`, true);

  } finally {
    submitting = false;
    btn.disabled = false;
    btn.textContent = "Save Request";
  }
}


function startListeners(uid) {
  if (stopCentres) stopCentres();

  centreListeners.forEach(stop => stop());
  centreListeners = [];

  const centreQuery = query(
    collection(db, "evacuation_center"),
    where("manager_id", "==", uid)
  );

  stopCentres = onSnapshot(centreQuery, snapshot => {

    centres = snapshot.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    populateCentreFilter();

    if (!centres.length) {
      requests = [];
      render();
      setConnection("LIVE DATA", true);

      showMessage(
        "No approved centres are currently assigned to your account."
      );

      return;
    }

    centreListeners.forEach(stop => stop());
    centreListeners = [];

    let snapshotsByCentre = new Map();

    centres.forEach(c => {

      const q = query(
        collection(db, "supply_request"),
        where("center_id", "==", c.id)
      );

      const stop = onSnapshot(q, snap => {

        snapshotsByCentre.set(
          c.id,
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }))
        );

        requests = [...snapshotsByCentre.values()].flat();

        render();
        setConnection("LIVE DATA", true);

      }, err => {

        console.error(err);

        showMessage(
          `Unable to load requests for ${c.center_name}: ${err.message}`,
          true
        );

        setConnection("CONNECTION ERROR");
      });

      centreListeners.push(stop);
    });

  }, err => {

    console.error(err);

    showMessage(
      `Unable to load assigned centres: ${err.message}`,
      true
    );

    setConnection("CONNECTION ERROR");
  });
}

// Event listeners

$("addRequestButton").addEventListener("click", openAdd);
$("closeRequestModal").addEventListener("click", closeModal);
$("cancelRequestButton").addEventListener("click", closeModal);
$("requestQuantity").addEventListener("input", updateEstimatedCost);
$("requestUnitPrice").addEventListener("input", updateEstimatedCost);

$("requestModal").addEventListener("click", e => {
  if (e.target === $("requestModal")) closeModal();
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeModal();
});

$("requestForm").addEventListener("submit", saveRequest);

["requestQuantity", "requestUnitPrice"].forEach(id => {
  $(id).addEventListener("input", updateCostPreview);
});

["requestSearch", "requestCentreFilter", "requestStatusFilter"].forEach(id => {
  $(id).addEventListener(
    id === "requestSearch" ? "input" : "change",
    () => {
      if (id === "requestCentreFilter") updateCentreBanner();
      render();
    }
  );
});

$("managerLogout").addEventListener("click", async () => {
  try {
    if (stopCentres) stopCentres();

    centreListeners.forEach(stop => stop());

    await signOut(auth);

    window.location.replace("login.html");

  } catch (err) {
    showMessage(`Unable to log out: ${err.message}`, true);
  }
});

// Authentication

onAuthStateChanged(auth, async user => {

  if (!user) {
    window.location.replace("login.html"); return;
  }

  currentUser = user;

  try {

    const profileSnap = await getDoc(
      doc(db, "pps_manager", user.uid)
    );

    if (!profileSnap.exists()) {
      throw new Error("PPS Manager profile was not found.");
    }

    managerProfile = profileSnap.data();

    if (
      managerProfile.role !== "pps_manager" ||
      managerProfile.status !== "active" ||
      managerProfile.is_verified !== true
    ) {
      throw new Error(
        "This PPS Manager account is not active or verified."
      );
    }

    const name = managerProfile.name || user.email || "PPS Manager";

    $("managerName").textContent = name;
    $("managerAvatar").textContent = name.charAt(0).toUpperCase();
    $("managerTopAvatar").textContent = name.charAt(0).toUpperCase();

    selectedCentreFromUrl =
      new URLSearchParams(location.search).get("centreId") || "";

    startListeners(user.uid);

  } catch (err) {

    console.error(err);

    showMessage(
      err.message || "Unable to verify manager account.",
      true
    );

    setConnection("ACCESS ERROR");
  }
});
