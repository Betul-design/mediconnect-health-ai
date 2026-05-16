const API_URL = window.location.protocol === "file:" ? "http://localhost:3000/api" : "/api";
let authMode = "login";
let currentUser = JSON.parse(localStorage.getItem("currentUser")) || null;
let posts = [];
let users = [];
let logs = [];
let notifications = JSON.parse(localStorage.getItem("notifications")) || [];
let selectedMeetingPostId = null;

function $(id) {
  return document.getElementById(id);
}

async function api(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function setAuthMode(mode) {
  authMode = mode;
  $("loginTab").classList.toggle("active", mode === "login");
  $("registerTab").classList.toggle("active", mode === "register");
  $("registerFields").hidden = mode === "login";
  $("authButton").textContent = mode === "login" ? "Login" : "Register";
  showError("");
}

function validateEduEmail(email) {
  return /^[^\s@]+@[^\s@]+\.edu(\.tr)?$/i.test(email);
}

function showError(message) {
  const error = $("errorMsg");
  error.textContent = message;
  error.style.display = message ? "block" : "none";
}

async function handleAuth() {
  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value.trim();
  const role = $("role").value;
  const fullName = $("fullName").value.trim();
  const institution = $("institution").value.trim();

  if (!validateEduEmail(email)) {
    showError("Please enter a valid institutional .edu email address.");
    return;
  }
  if (!password) {
    showError("Password is required.");
    return;
  }

  try {
    const endpoint = authMode === "login" ? "/auth/login" : "/auth/register";
    currentUser = await api(endpoint, {
      method: "POST",
      body: JSON.stringify({ email, password, role, fullName, institution })
    });
    localStorage.setItem("currentUser", JSON.stringify(currentUser));
    addNotification(`Welcome, ${currentUser.fullName || currentUser.email}.`);
    await startApp();
  } catch (err) {
    showError(err.message);
  }
}

function logout() {
  localStorage.removeItem("currentUser");
  currentUser = null;
  $("dashboard").hidden = true;
  $("auth").hidden = false;
  $("logoutBtn").hidden = true;
  $("profileBtn").hidden = true;
  $("adminBtn").hidden = true;
  showError("");
}

async function startApp() {
  if (!currentUser) return;
  $("auth").hidden = true;
  $("dashboard").hidden = false;
  $("logoutBtn").hidden = false;
  $("profileBtn").hidden = false;
  $("adminBtn").hidden = currentUser.role !== "Admin";
  $("welcomeText").textContent = `${currentUser.role} • ${currentUser.email}`;
  fillProfileForm();
  await loadAllData();
}

async function loadAllData() {
  await loadPosts();
  await loadAdminData();
  renderNotifications();
}

async function loadPosts() {
  posts = await api("/posts");
  renderPosts();
}

function getPostFormData(status) {
  return {
    title: $("title").value.trim(),
    domain: $("domain").value.trim(),
    expertise: $("expertise").value.trim(),
    stage: $("stage").value,
    confidentiality: $("confidentiality").value,
    city: $("city").value.trim(),
    description: $("description").value.trim(),
    status,
    ownerEmail: currentUser.email,
    ownerRole: currentUser.role
  };
}

async function savePost(status) {
  const post = getPostFormData(status);
  if (!post.title || !post.domain || !post.expertise || !post.city || !post.description) {
    alert("Please fill all required post fields.");
    return;
  }

  const editingId = $("editingPostId").value;
  try {
    if (editingId) {
      await api(`/posts/${editingId}`, { method: "PUT", body: JSON.stringify(post) });
      addNotification("Post updated successfully.");
    } else {
      await api("/posts", { method: "POST", body: JSON.stringify(post) });
      addNotification(status === "Active" ? "Post published successfully." : "Post saved as draft.");
    }
    resetPostForm();
    await loadAllData();
  } catch (err) {
    alert(err.message);
  }
}

function resetPostForm() {
  ["editingPostId", "title", "domain", "expertise", "city", "description"].forEach(id => $(id).value = "");
  $("stage").value = "Idea";
  $("confidentiality").value = "Public";
  $("postFormTitle").textContent = "Create New Post";
}

function getStatusClass(status) {
  return {
    Draft: "status-draft",
    Active: "status-active",
    "Meeting Scheduled": "status-meeting",
    "Partner Found": "status-partner",
    Expired: "status-expired"
  }[status] || "neutral";
}

function filteredPosts() {
  const city = $("cityFilter").value.toLowerCase();
  const domain = $("domainFilter").value.toLowerCase();
  const expertise = $("expertiseFilter").value.toLowerCase();
  const status = $("statusFilter").value;

  return posts.filter(post => {
    const cityMatch = post.city.toLowerCase().includes(city);
    const domainMatch = post.domain.toLowerCase().includes(domain);
    const expertiseMatch = post.expertise.toLowerCase().includes(expertise);
    const statusMatch = status === "All" || post.status === status;
    return cityMatch && domainMatch && expertiseMatch && statusMatch;
  });
}

function renderPosts() {
  const list = $("postList");
  const results = filteredPosts();
  $("postCount").textContent = `${results.length} post${results.length === 1 ? "" : "s"}`;
  list.innerHTML = "";

  if (results.length === 0) {
    list.innerHTML = `<p class="subtitle">No matching posts found.</p>`;
    return;
  }

  results.forEach(post => {
    const isOwner = currentUser && post.ownerEmail === currentUser.email;
    const isAdmin = currentUser && currentUser.role === "Admin";
    const div = document.createElement("article");
    div.className = "card post";
    div.innerHTML = `
      <div class="post-header">
        <div>
          <h3>${escapeHtml(post.title)}</h3>
          <span class="badge ${getStatusClass(post.status)}">${post.status}</span>
          <span class="badge neutral">${post.confidentiality}</span>
        </div>
        <small>${escapeHtml(post.ownerRole || "User")} • ${escapeHtml(post.ownerEmail || "")}</small>
      </div>
      <div class="post-meta">
        <div class="meta-item"><b>Domain</b><br>${escapeHtml(post.domain)}</div>
        <div class="meta-item"><b>City</b><br>${escapeHtml(post.city)}</div>
        <div class="meta-item"><b>Expertise</b><br>${escapeHtml(post.expertise)}</div>
      </div>
      <p><b>Project Stage:</b> ${escapeHtml(post.stage || "-")}</p>
      <p class="description">${escapeHtml(post.description || "")}</p>
      <div class="actions">
        ${isOwner && post.status === "Draft" ? `<button onclick="publishPost('${post.id}')">Publish</button>` : ""}
        ${isOwner ? `<button class="btn-secondary" onclick="editPost('${post.id}')">Edit</button>` : ""}
        ${post.status === "Active" && !isOwner ? `<button onclick="openMeetingModal('${post.id}')">Request Meeting</button>` : ""}
        ${isOwner && ["Active", "Meeting Scheduled"].includes(post.status) ? `<button class="btn-secondary" onclick="markPartnerFound('${post.id}')">Mark Partner Found</button>` : ""}
        ${(isOwner || isAdmin) ? `<button class="btn-danger" onclick="deletePost('${post.id}')">Delete</button>` : ""}
      </div>
    `;
    list.appendChild(div);
  });
}

async function publishPost(id) {
  await updateStatus(id, "Active", "Post published.");
}

async function markPartnerFound(id) {
  if (confirm("Mark this post as Partner Found and close it to new requests?")) {
    await updateStatus(id, "Partner Found", "Post marked as Partner Found.");
  }
}

async function updateStatus(id, status, message) {
  try {
    await api(`/posts/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
    addNotification(message);
    await loadAllData();
  } catch (err) {
    alert(err.message);
  }
}

function editPost(id) {
  const post = posts.find(p => p.id === id);
  if (!post) return;
  $("editingPostId").value = post.id;
  $("title").value = post.title;
  $("domain").value = post.domain;
  $("expertise").value = post.expertise;
  $("stage").value = post.stage || "Idea";
  $("confidentiality").value = post.confidentiality || "Public";
  $("city").value = post.city;
  $("description").value = post.description || "";
  $("postFormTitle").textContent = "Edit Post";
  showSection("createPostSection");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function deletePost(id) {
  if (!confirm("Are you sure you want to delete this post?")) return;
  try {
    await api(`/posts/${id}`, { method: "DELETE", body: JSON.stringify({ userEmail: currentUser.email, role: currentUser.role }) });
    addNotification("Post deleted.");
    await loadAllData();
  } catch (err) {
    alert(err.message);
  }
}

function openMeetingModal(postId) {
  selectedMeetingPostId = postId;
  const post = posts.find(p => p.id === postId);
  const isConfidential = post && post.confidentiality === "Confidential";
  $("ndaText").hidden = !isConfidential;
  $("ndaLabel").hidden = !isConfidential;
  $("ndaAccepted").checked = false;
  $("meetingMessage").value = "";
  $("meetingTime").value = "";
  $("meetingModal").hidden = false;
}

function closeMeetingModal() {
  $("meetingModal").hidden = true;
  selectedMeetingPostId = null;
}

async function sendMeetingRequest() {
  const post = posts.find(p => p.id === selectedMeetingPostId);
  if (!post) return;
  if (post.confidentiality === "Confidential" && !$("ndaAccepted").checked) {
    alert("Please accept the NDA terms first.");
    return;
  }
  const message = $("meetingMessage").value.trim();
  const proposedTime = $("meetingTime").value;
  if (!message || !proposedTime) {
    alert("Please enter a message and proposed time slot.");
    return;
  }
  try {
    await api("/meetings", {
      method: "POST",
      body: JSON.stringify({ postId: selectedMeetingPostId, requesterEmail: currentUser.email, message, proposedTime })
    });
    await updateStatus(selectedMeetingPostId, "Meeting Scheduled", "Meeting request sent and post marked as Meeting Scheduled.");
    closeMeetingModal();
  } catch (err) {
    alert(err.message);
  }
}

function showSection(sectionId) {
  const createPostSection = document.getElementById("createPostSection");
  const postsSection = document.getElementById("postsSection");
  const notificationsSection = document.getElementById("notificationsSection");
  const profileSection = document.getElementById("profileSection");
  const adminSection = document.getElementById("adminSection");

  createPostSection.hidden = false;
  postsSection.hidden = false;
  notificationsSection.hidden = false;

  profileSection.hidden = true;
  adminSection.hidden = true;

  if (sectionId === "profileSection") {
    profileSection.hidden = false;
  }

  if (sectionId === "adminSection") {
    adminSection.hidden = false;
  }

  window.scrollTo({
    top: document.getElementById(sectionId).offsetTop - 20,
    behavior: "smooth"
  });
}
function fillProfileForm() {
  $("profileEmail").textContent = currentUser.email;
  $("profileRole").textContent = currentUser.role;
  $("profileName").value = currentUser.fullName || "";
  $("profileInstitution").value = currentUser.institution || "";
  $("profileExpertise").value = currentUser.expertise || "";
  $("profileCity").value = currentUser.city || "";
}

async function saveProfile() {
  currentUser = await api(`/users/${encodeURIComponent(currentUser.email)}`, {
    method: "PUT",
    body: JSON.stringify({
      fullName: $("profileName").value.trim(),
      institution: $("profileInstitution").value.trim(),
      expertise: $("profileExpertise").value.trim(),
      city: $("profileCity").value.trim()
    })
  });
  localStorage.setItem("currentUser", JSON.stringify(currentUser));
  addNotification("Profile updated.");
  await loadAdminData();
}

function exportMyData() {
  const myPosts = posts.filter(p => p.ownerEmail === currentUser.email);
  downloadFile("my-health-ai-data.json", JSON.stringify({ profile: currentUser, posts: myPosts }, null, 2), "application/json");
}

async function deleteAccount() {
  if (!confirm("This will delete your account from this prototype. Continue?")) return;
  await api(`/users/${encodeURIComponent(currentUser.email)}`, { method: "DELETE" });
  logout();
}

async function loadAdminData() {
  if (!currentUser || currentUser.role !== "Admin") return;
  users = await api("/admin/users");
  logs = await api("/admin/logs");
  $("adminUsers").innerHTML = users.map(u => `<p><b>${escapeHtml(u.fullName || u.email)}</b><br>${escapeHtml(u.email)} • ${escapeHtml(u.role)}</p>`).join("") || "<p>No users.</p>";
  $("adminLogs").innerHTML = logs.slice(-12).reverse().map(log => `<p><b>${escapeHtml(log.action)}</b><br>${new Date(log.timestamp).toLocaleString()} • ${escapeHtml(log.userEmail || "system")}</p>`).join("") || "<p>No logs.</p>";
}

function exportLogs() {
  const rows = [["timestamp", "userEmail", "action", "resource"]].concat(logs.map(l => [l.timestamp, l.userEmail, l.action, l.resource || ""]));
  const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n");
  downloadFile("activity-logs.csv", csv, "text/csv");
}

function addNotification(message) {
  notifications.unshift({ message, time: new Date().toISOString() });
  notifications = notifications.slice(0, 15);
  localStorage.setItem("notifications", JSON.stringify(notifications));
  renderNotifications();
}

function renderNotifications() {
  const list = $("notificationList");
  if (!list) return;
  list.innerHTML = notifications.map(n => `<li>${escapeHtml(n.message)} <small>(${new Date(n.time).toLocaleString()})</small></li>`).join("") || "<li>No notifications yet.</li>";
}

function clearNotifications() {
  notifications = [];
  localStorage.removeItem("notifications");
  renderNotifications();
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>'"]/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[char]));
}

window.addEventListener("load", () => {
  if (currentUser) startApp();
});
