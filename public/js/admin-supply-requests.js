import { db, $, authReady } from "./admin-common.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const REQUESTS = "supply_request";
const CENTRES = "evacuation_center";
let requests = [];
let centres = [];
let stopRequests = null;
let stopCentres = null;

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
})[c]);
const money = value => Number.isFinite(Number(value))
  ? "RM " + Number(value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : "—";
const centreName = id => centres.find(c => c.id === id)?.center_name || "Unknown Centre";
const dateLabel = value => {
  if (!value) return "Not recorded";
  const d = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  return Number.isNaN(d.getTime()) ? "Not recorded" : d.toLocaleString("en-MY");
};
const statusOf = r => String(r.request_status || "pending").toLowerCase();
const statusText = s => s.replace(/\b\w/g, c => c.toUpperCase());
const alert = (message, error = false) => {
  const box = $("supplyRequestsAlert");
  box.textContent = message;
  box.hidden = false;
  box.style.color = error ? "#9b3030" : "";
  box.style.background = error ? "#fff0f0" : "";
};

function updateStats() {
  $("totalRequests").textContent = requests.length;
  $("pendingRequests").textContent = requests.filter(r => statusOf(r) === "pending").length;
  $("partialRequests").textContent = requests.filter(r => statusOf(r) === "partially funded").length;
  $("fulfilledRequests").textContent = requests.filter(r => statusOf(r) === "fulfilled").length;
}

function populateCentreFilter() {
  const select = $("requestCentreFilter");
  const old = select.value;
  select.innerHTML = '<option value="all">All Evacuation Centres</option>';
  centres.forEach(c => {
    const option = document.createElement("option");
    option.value = c.id;
    option.textContent = c.center_name || "Unnamed Centre";
    select.appendChild(option);
  });
  if ([...select.options].some(o => o.value === old)) select.value = old;
}

function filteredRequests() {
  const term = $("requestSearch").value.trim().toLowerCase();
  const centre = $("requestCentreFilter").value;
  const status = $("requestStatusFilter").value;
  return [...requests].filter(r => {
    const name = centreName(r.center_id);
    const matchesTerm = !term || `${r.item_name || ""} ${r.category || ""} ${name}`.toLowerCase().includes(term);
    return matchesTerm && (centre === "all" || r.center_id === centre) && (status === "all" || statusOf(r) === status);
  }).sort((a, b) => {
    const t = x => x.created_at?.toMillis?.() || x.created_at?.seconds * 1000 || 0;
    return t(b) - t(a);
  });
}

function render() {
  updateStats();
  const body = $("supplyRequestsTableBody");
  const rows = filteredRequests();
  $("requestResultCount").textContent = `Showing ${rows.length} of ${requests.length} requests`;
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="9">No supply requests match your filters.</td></tr>';
    return;
  }
  body.innerHTML = rows.map(r => {
    const needed = Number(r.quantity_needed) || 0;
    const funded = Number(r.quantity_funded) || 0;
    const progress = needed > 0 ? Math.min(100, Math.round(funded / needed * 100)) : 0;
    const status = statusOf(r);
    const total = Number(r.unit_price) * needed;
    return `<tr>
      <td><strong>${esc(r.item_name || "Unnamed item")}</strong><br><small>${esc(r.category || "Uncategorised")}</small></td>
      <td>${esc(centreName(r.center_id))}</td>
      <td>${needed} ${esc(r.unit || "units")}</td>
      <td>${r.unit_price == null ? "—" : money(r.unit_price)}</td>
      <td>${r.unit_price == null ? "—" : money(total)}</td>
      <td>${funded} ${esc(r.unit || "units")}</td>
      <td><div class="admin-request-progress"><span style="width:${progress}%"></span></div><small>${progress}%</small></td>
      <td><span class="admin-request-status" style="background:${status === "fulfilled" ? "#e5f5eb" : status === "partially funded" ? "#e7f3fb" : "#fff3d9"};color:${status === "fulfilled" ? "#247443" : status === "partially funded" ? "#24628a" : "#9a6a13"}">${esc(statusText(status))}</span></td>
      <td><button class="admin-btn-secondary view-request-btn" type="button" data-id="${esc(r.id)}">View</button></td>
    </tr>`;
  }).join("");
  body.querySelectorAll(".view-request-btn").forEach(btn => btn.addEventListener("click", () => openDetails(btn.dataset.id)));
}

function openDetails(id) {
  const r = requests.find(item => item.id === id);
  if (!r) return;
  const needed = Number(r.quantity_needed) || 0;
  const funded = Number(r.quantity_funded) || 0;
  const cost = r.unit_price == null ? "Not recorded" : money(Number(r.unit_price) * needed);
  $("requestDetailsContent").innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;padding:12px 0">
      <p><strong>Supply Item</strong><br>${esc(r.item_name || "—")}</p>
      <p><strong>Category</strong><br>${esc(r.category || "—")}</p>
      <p><strong>Evacuation Centre</strong><br>${esc(centreName(r.center_id))}</p>
      <p><strong>Quantity Needed</strong><br>${needed} ${esc(r.unit || "units")}</p>
      <p><strong>Quantity Funded</strong><br>${funded} ${esc(r.unit || "units")}</p>
      <p><strong>Price Per Unit</strong><br>${r.unit_price == null ? "Not recorded" : money(r.unit_price)}</p>
      <p><strong>Estimated Total Cost</strong><br>${cost}</p>
      <p><strong>Request Status</strong><br>${esc(statusText(statusOf(r)))}</p>
      <p><strong>Submitted</strong><br>${esc(dateLabel(r.created_at))}</p>
      <p style="grid-column:1/-1"><strong>Description</strong><br>${esc(r.description || "No description provided.")}</p>
    </div>`;
  $("requestDetailsModal").hidden = false;
}
function closeDetails() { $("requestDetailsModal").hidden = true; }

$("requestSearch").addEventListener("input", render);
$("requestCentreFilter").addEventListener("change", render);
$("requestStatusFilter").addEventListener("change", render);
$("closeRequestModal").addEventListener("click", closeDetails);
$("closeRequestDetailsBtn").addEventListener("click", closeDetails);
$("requestDetailsModal").addEventListener("click", e => { if (e.target === $("requestDetailsModal")) closeDetails(); });

async function initialiseSupplyRequests() {
  try {
    const admin = await authReady;

    if (!admin) return;

    const sessionStatus = $("sessionStatus");

    if (sessionStatus) {
      sessionStatus.textContent = "Authenticated administrator";
    }

    stopCentres = onSnapshot(collection(db, CENTRES), snapshot => {
      centres = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      populateCentreFilter();
      render();

    }, error => {
      console.error("Supply request centre listener failed:", error);
      alert(
        "Unable to load evacuation centre names. " + error.message,
        true
      );
    });

    stopRequests = onSnapshot(collection(db, REQUESTS), snapshot => {
      requests = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      render();

    }, error => {
      console.error("Supply request listener failed:", error);
      alert(
        "Unable to load supply requests. Check Firestore read permissions. " + error.message,
        true
      );
    });

  } catch (error) {
    console.error("Supply Requests initialisation failed:", error);
    alert("Unable to initialise Supply Requests. " + error.message, true);
  }
}

initialiseSupplyRequests();

window.addEventListener("beforeunload", () => {
  if (stopRequests) stopRequests();
  if (stopCentres) stopCentres();
});
