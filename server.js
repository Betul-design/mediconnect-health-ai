const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

let users = [];
let posts = [];
let meetingRequests = [];
let activityLogs = [];

function createId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function log(userEmail, action, resource = "") {
  activityLogs.push({ id: createId("log"), userEmail, action, resource, timestamp: new Date().toISOString() });
}

function publicUser(user) {
  const { password, ...safeUser } = user;
  return safeUser;
}

function isEduEmail(email = "") {
  return /^[^\s@]+@[^\s@]+\.edu(\.tr)?$/i.test(email);
}

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.post("/api/auth/register", (req, res) => {
  const { email, password, role, fullName, institution } = req.body;
  if (!isEduEmail(email)) return res.status(400).json({ error: "Only institutional .edu email addresses are allowed." });
  if (!password) return res.status(400).json({ error: "Password is required." });
  if (users.some(user => user.email === email)) return res.status(409).json({ error: "This email is already registered. Please login." });

  const user = {
    id: createId("user"),
    email,
    password,
    role: role || "Engineer",
    fullName: fullName || email.split("@")[0],
    institution: institution || "",
    expertise: "",
    city: "",
    status: "Active",
    createdAt: new Date().toISOString()
  };
  users.push(user);
  log(email, "register", user.id);
  res.json(publicUser(user));
});

app.post("/api/auth/login", (req, res) => {
  const { email, password, role } = req.body;
  if (!isEduEmail(email)) return res.status(400).json({ error: "Only institutional .edu email addresses are allowed." });

  let user = users.find(item => item.email === email);
  if (!user) {
    user = {
      id: createId("user"),
      email,
      password,
      role: role || "Engineer",
      fullName: email.split("@")[0],
      institution: "",
      expertise: "",
      city: "",
      status: "Active",
      createdAt: new Date().toISOString()
    };
    users.push(user);
  } else if (user.password !== password) {
    return res.status(401).json({ error: "Invalid password." });
  }

  if (user.status === "Suspended") return res.status(403).json({ error: "This account is suspended." });
  log(email, "login", user.id);
  res.json(publicUser(user));
});

app.get("/api/posts", (req, res) => {
  res.json(posts);
});

app.post("/api/posts", (req, res) => {
  const required = ["title", "domain", "expertise", "city", "description", "ownerEmail"];
  if (required.some(field => !req.body[field])) return res.status(400).json({ error: "Missing required post fields." });

  const post = {
    id: createId("post"),
    title: req.body.title,
    domain: req.body.domain,
    expertise: req.body.expertise,
    stage: req.body.stage || "Idea",
    confidentiality: req.body.confidentiality || "Public",
    city: req.body.city,
    description: req.body.description,
    status: req.body.status || "Draft",
    ownerEmail: req.body.ownerEmail,
    ownerRole: req.body.ownerRole || "User",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  posts.push(post);
  log(post.ownerEmail, "post_create", post.id);
  res.status(201).json(post);
});

app.put("/api/posts/:id", (req, res) => {
  const post = posts.find(item => item.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found." });
  if (post.ownerEmail !== req.body.ownerEmail) return res.status(403).json({ error: "Only the post owner can edit this post." });

  Object.assign(post, {
    title: req.body.title,
    domain: req.body.domain,
    expertise: req.body.expertise,
    stage: req.body.stage,
    confidentiality: req.body.confidentiality,
    city: req.body.city,
    description: req.body.description,
    status: req.body.status || post.status,
    updatedAt: new Date().toISOString()
  });
  log(post.ownerEmail, "post_edit", post.id);
  res.json(post);
});

app.patch("/api/posts/:id/status", (req, res) => {
  const post = posts.find(item => item.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found." });
  const allowedStatuses = ["Draft", "Active", "Meeting Scheduled", "Partner Found", "Expired"];
  if (!allowedStatuses.includes(req.body.status)) return res.status(400).json({ error: "Invalid status." });
  post.status = req.body.status;
  post.updatedAt = new Date().toISOString();
  log(post.ownerEmail, `post_status_${req.body.status}`, post.id);
  res.json(post);
});

app.delete("/api/posts/:id", (req, res) => {
  const index = posts.findIndex(item => item.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: "Post not found." });
  const post = posts[index];
  if (post.ownerEmail !== req.body.userEmail && req.body.role !== "Admin") return res.status(403).json({ error: "Only the owner or admin can delete this post." });
  posts.splice(index, 1);
  log(req.body.userEmail, "post_delete", post.id);
  res.json({ success: true });
});

app.post("/api/meetings", (req, res) => {
  const { postId, requesterEmail, message, proposedTime } = req.body;
  const post = posts.find(item => item.id === postId);
  if (!post) return res.status(404).json({ error: "Post not found." });
  const meeting = {
    id: createId("meeting"),
    postId,
    requesterEmail,
    ownerEmail: post.ownerEmail,
    message,
    proposedTime,
    status: "Pending",
    createdAt: new Date().toISOString()
  };
  meetingRequests.push(meeting);
  log(requesterEmail, "meeting_request", meeting.id);
  res.status(201).json(meeting);
});

app.patch("/api/meetings/:id", (req, res) => {
  const meeting = meetingRequests.find(item => item.id === req.params.id);
  if (!meeting) return res.status(404).json({ error: "Meeting request not found." });
  if (!["Accepted", "Rejected"].includes(req.body.status)) return res.status(400).json({ error: "Invalid meeting status." });
  meeting.status = req.body.status;
  log(req.body.userEmail || meeting.ownerEmail, `meeting_${req.body.status.toLowerCase()}`, meeting.id);
  res.json(meeting);
});

app.put("/api/users/:email", (req, res) => {
  const user = users.find(item => item.email === req.params.email);
  if (!user) return res.status(404).json({ error: "User not found." });
  Object.assign(user, {
    fullName: req.body.fullName || user.fullName,
    institution: req.body.institution || "",
    expertise: req.body.expertise || "",
    city: req.body.city || ""
  });
  log(user.email, "profile_update", user.id);
  res.json(publicUser(user));
});

app.delete("/api/users/:email", (req, res) => {
  const index = users.findIndex(item => item.email === req.params.email);
  if (index === -1) return res.status(404).json({ error: "User not found." });
  const [user] = users.splice(index, 1);
  posts = posts.filter(post => post.ownerEmail !== user.email);
  meetingRequests = meetingRequests.filter(meeting => meeting.requesterEmail !== user.email && meeting.ownerEmail !== user.email);
  log(user.email, "account_delete", user.id);
  res.json({ success: true });
});

app.get("/api/admin/users", (req, res) => {
  res.json(users.map(publicUser));
});

app.get("/api/admin/logs", (req, res) => {
  res.json(activityLogs);
});

// Backward-compatible endpoints for the original prototype.
app.get("/posts", (req, res) => res.json(posts));
app.post("/posts", (req, res) => {
  const post = { id: createId("post"), ...req.body, status: "Draft", createdAt: new Date().toISOString() };
  posts.push(post);
  res.json(post);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
