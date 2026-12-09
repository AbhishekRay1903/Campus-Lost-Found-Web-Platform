import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "./db.js";
import { initializeDatabase } from "./initDb.js";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 5000);
const roles = ["Student", "Faculty", "Admin"];
const categories = ["Electronics", "Books", "ID Cards", "Accessories", "Others"];
const statuses = ["Lost", "Found", "Claimed"];
const jwtSecret = process.env.JWT_SECRET || "change-this-secret";

app.use(cors());
app.use(express.json());

function clean(value) {
  return String(value || "").trim();
}

function isValidDate(date) {
  return !Number.isNaN(new Date(date).getTime());
}

function signAdminToken(admin) {
  return jwt.sign(
    {
      userId: admin.user_id,
      email: admin.email,
      role: admin.role,
      name: admin.name
    },
    jwtSecret,
    { expiresIn: "8h" }
  );
}

function getTokenFromRequest(req) {
  const header = clean(req.headers.authorization);
  if (!header.startsWith("Bearer ")) return "";
  return header.slice(7);
}

function requireAdmin(req, res, next) {
  try {
    const token = getTokenFromRequest(req);
    if (!token) {
      return res.status(401).json({ message: "Missing admin token" });
    }

    const payload = jwt.verify(token, jwtSecret);
    if (payload.role !== "Admin") {
      return res.status(403).json({ message: "Admin access only" });
    }

    req.admin = payload;
    next();
  } catch (_error) {
    return res.status(401).json({ message: "Invalid or expired admin token" });
  }
}

async function getOrCreateUser({ name, role, department, email, contact }) {
  const safeEmail = clean(email).toLowerCase();
  if (!safeEmail) {
    throw new Error("Email is required");
  }

  const [existing] = await pool.query("SELECT user_id FROM users WHERE email = ? LIMIT 1", [safeEmail]);
  if (existing.length > 0) {
    const userId = existing[0].user_id;
    await pool.query(
      "UPDATE users SET name = ?, role = ?, department = ?, contact = ? WHERE user_id = ?",
      [clean(name), roles.includes(role) ? role : "Student", clean(department), clean(contact), userId]
    );
    return userId;
  }

  const [created] = await pool.query(
    "INSERT INTO users (name, role, department, email, contact) VALUES (?, ?, ?, ?, ?)",
    [clean(name), roles.includes(role) ? role : "Student", clean(department), safeEmail, clean(contact)]
  );
  return created.insertId;
}

async function ensureAdminUser() {
  const email = clean(process.env.ADMIN_EMAIL || "admin@campus.local").toLowerCase();
  const password = clean(process.env.ADMIN_PASSWORD || "admin123");
  const name = clean(process.env.ADMIN_NAME || "Campus Admin");

  if (!email || !password) {
    return;
  }

  const hash = await bcrypt.hash(password, 10);
  const [existing] = await pool.query("SELECT user_id FROM users WHERE email = ? LIMIT 1", [email]);

  if (existing.length) {
    await pool.query(
      "UPDATE users SET name = ?, role = 'Admin', password_hash = ? WHERE user_id = ?",
      [name, hash, existing[0].user_id]
    );
    return;
  }

  await pool.query(
    `INSERT INTO users (name, role, department, email, contact, password_hash)
     VALUES (?, 'Admin', ?, ?, ?, ?)`,
    [name, "Administration", email, "", hash]
  );
}

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, message: "API + DB connected" });
  } catch (error) {
    res.status(500).json({ ok: false, message: error.message });
  }
});

app.post("/api/auth/admin-login", async (req, res) => {
  try {
    const email = clean(req.body.email).toLowerCase();
    const password = clean(req.body.password);

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const [admins] = await pool.query(
      "SELECT user_id, name, email, role, password_hash FROM users WHERE email = ? AND role = 'Admin' LIMIT 1",
      [email]
    );

    if (!admins.length || !admins[0].password_hash) {
      return res.status(401).json({ message: "Invalid admin credentials" });
    }

    const valid = await bcrypt.compare(password, admins[0].password_hash);
    if (!valid) {
      return res.status(401).json({ message: "Invalid admin credentials" });
    }

    const token = signAdminToken(admins[0]);
    res.json({
      message: "Admin login successful",
      token,
      admin: {
        name: admins[0].name,
        email: admins[0].email,
        role: admins[0].role
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get("/api/auth/admin-session", requireAdmin, async (req, res) => {
  res.json({
    ok: true,
    admin: {
      name: req.admin.name,
      email: req.admin.email,
      role: req.admin.role
    }
  });
});

app.post("/api/reports", async (req, res) => {
  try {
    const {
      reportType,
      itemName,
      category,
      description,
      itemDate,
      location,
      name,
      role,
      department,
      email,
      contact
    } = req.body;

    const safeReportType = clean(reportType);
    const safeName = clean(itemName);
    const safeLocation = clean(location);

    if (!["Lost", "Found"].includes(safeReportType)) {
      return res.status(400).json({ message: "Report type must be Lost or Found" });
    }
    if (!safeName || !safeLocation || !isValidDate(itemDate) || !categories.includes(category)) {
      return res.status(400).json({ message: "Please provide valid report details" });
    }

    const [duplicates] = await pool.query(
      `SELECT i.item_id
       FROM items i
       JOIN reports r ON r.item_id = i.item_id
       WHERE LOWER(i.item_name) = LOWER(?)
         AND i.category = ?
         AND LOWER(i.location) = LOWER(?)
         AND DATE(i.item_date) = DATE(?)
         AND i.status IN ('Lost', 'Found')
         AND r.approval_status IN ('Pending', 'Approved')
       LIMIT 1`,
      [safeName, category, safeLocation, itemDate]
    );

    if (duplicates.length > 0) {
      return res.status(409).json({ message: "This item seems already reported. Please verify once." });
    }

    const userId = await getOrCreateUser({ name, role, department, email, contact });

    const [itemResult] = await pool.query(
      "INSERT INTO items (item_name, category, description, item_date, location, status) VALUES (?, ?, ?, ?, ?, ?)",
      [safeName, category, clean(description), itemDate, safeLocation, safeReportType]
    );

    await pool.query(
      `INSERT INTO reports (item_id, report_type, reported_by_user_id, contact_details, approval_status)
       VALUES (?, ?, ?, ?, 'Pending')`,
      [itemResult.insertId, safeReportType, userId, clean(contact)]
    );

    res.status(201).json({
      message: "Report submitted successfully and sent for admin approval",
      itemId: itemResult.insertId
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get("/api/items", async (req, res) => {
  try {
    const q = clean(req.query.q);
    const category = clean(req.query.category);
    const status = clean(req.query.status);

    const filters = [];
    const params = [];

    if (q) {
      filters.push("(i.item_name LIKE ? OR i.description LIKE ? OR i.location LIKE ?)");
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (categories.includes(category)) {
      filters.push("i.category = ?");
      params.push(category);
    }
    if (statuses.includes(status)) {
      filters.push("i.status = ?");
      params.push(status);
    }

    const whereClause = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

    const [rows] = await pool.query(
      `SELECT i.item_id, i.item_name, i.category, i.description, i.item_date, i.location, i.status,
              r.report_id, r.report_type, r.approval_status, u.name AS reporter_name, u.email AS reporter_email
       FROM items i
       JOIN reports r ON r.item_id = i.item_id
       LEFT JOIN users u ON u.user_id = r.reported_by_user_id
       ${whereClause ? `${whereClause} AND` : "WHERE"} r.approval_status = 'Approved'
       ORDER BY i.created_at DESC`,
      params
    );

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get("/api/reports/pending", requireAdmin, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT r.report_id, r.report_type, r.report_date, r.approval_status, r.contact_details,
              i.item_id, i.item_name, i.category, i.description, i.item_date, i.location, i.status,
              u.name AS reporter_name, u.email AS reporter_email, u.role AS reporter_role, u.department AS reporter_department
       FROM reports r
       JOIN items i ON i.item_id = r.item_id
       LEFT JOIN users u ON u.user_id = r.reported_by_user_id
       WHERE r.approval_status = 'Pending'
       ORDER BY r.report_date DESC`
    );

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.patch("/api/reports/:reportId/review", requireAdmin, async (req, res) => {
  try {
    const reportId = Number(req.params.reportId);
    const approvalStatus = clean(req.body.approvalStatus);
    const reviewNotes = clean(req.body.reviewNotes);
    const reviewedByAdmin = clean(req.body.reviewedByAdmin || req.admin.name || "Admin");

    if (!reportId || !["Approved", "Rejected"].includes(approvalStatus)) {
      return res.status(400).json({ message: "Invalid report review data" });
    }

    const [reports] = await pool.query("SELECT item_id FROM reports WHERE report_id = ? LIMIT 1", [reportId]);
    if (!reports.length) {
      return res.status(404).json({ message: "Report not found" });
    }

    await pool.query(
      `UPDATE reports
       SET approval_status = ?, reviewed_by_admin = ?, review_notes = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE report_id = ?`,
      [approvalStatus, reviewedByAdmin, reviewNotes, reportId]
    );

    res.json({ message: `Report ${approvalStatus.toLowerCase()} successfully` });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.patch("/api/items/:itemId/status", requireAdmin, async (req, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const status = clean(req.body.status);

    if (!itemId || !statuses.includes(status)) {
      return res.status(400).json({ message: "Invalid item id or status" });
    }

    const [result] = await pool.query("UPDATE items SET status = ? WHERE item_id = ?", [status, itemId]);
    if (!result.affectedRows) {
      return res.status(404).json({ message: "Item not found" });
    }

    res.json({ message: "Item status updated" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post("/api/claims", async (req, res) => {
  try {
    const { itemId, name, department, email, contact, notes } = req.body;

    if (!itemId || !name || !email) {
      return res.status(400).json({ message: "Item, claimant name and email are required" });
    }

    const [items] = await pool.query(
      `SELECT i.status
       FROM items i
       JOIN reports r ON r.item_id = i.item_id
       WHERE i.item_id = ?
         AND r.approval_status = 'Approved'
       LIMIT 1`,
      [itemId]
    );
    if (!items.length) {
      return res.status(404).json({ message: "Item not found" });
    }
    if (items[0].status === "Claimed") {
      return res.status(400).json({ message: "This item is already claimed" });
    }

    const claimantId = await getOrCreateUser({
      name,
      role: "Student",
      department,
      email,
      contact
    });

    const [result] = await pool.query(
      `INSERT INTO claims (item_id, claimed_by_user_id, notes)
       VALUES (?, ?, ?)`,
      [itemId, claimantId, clean(notes)]
    );

    res.status(201).json({ message: "Claim request submitted", claimId: result.insertId });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get("/api/claims", requireAdmin, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.claim_id, c.item_id, c.claim_date, c.verification_status, c.approval_status, c.approved_by_admin, c.notes,
              i.item_name, i.category, i.status AS item_status,
              u.name AS claimant_name, u.email AS claimant_email, u.department AS claimant_department
       FROM claims c
       JOIN items i ON i.item_id = c.item_id
       JOIN users u ON u.user_id = c.claimed_by_user_id
       ORDER BY c.claim_date DESC`
    );

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.patch("/api/claims/:claimId", requireAdmin, async (req, res) => {
  try {
    const claimId = Number(req.params.claimId);
    const verificationStatus = clean(req.body.verificationStatus);
    const approvalStatus = clean(req.body.approvalStatus);
    const approvedByAdmin = clean(req.body.approvedByAdmin || req.admin.name || "Admin");

    const validVerification = ["Pending", "Verified", "Rejected"];
    const validApproval = ["Pending", "Approved", "Rejected"];

    if (!claimId || !validVerification.includes(verificationStatus) || !validApproval.includes(approvalStatus)) {
      return res.status(400).json({ message: "Invalid claim update data" });
    }

    const [claims] = await pool.query("SELECT item_id FROM claims WHERE claim_id = ? LIMIT 1", [claimId]);
    if (!claims.length) {
      return res.status(404).json({ message: "Claim not found" });
    }

    await pool.query(
      `UPDATE claims
       SET verification_status = ?, approval_status = ?, approved_by_admin = ?
       WHERE claim_id = ?`,
      [verificationStatus, approvalStatus, approvedByAdmin, claimId]
    );

    if (approvalStatus === "Approved") {
      await pool.query("UPDATE items SET status = 'Claimed' WHERE item_id = ?", [claims[0].item_id]);
    }
    if (approvalStatus === "Rejected") {
      await pool.query("UPDATE items SET status = 'Found' WHERE item_id = ? AND status <> 'Lost'", [claims[0].item_id]);
    }

    res.json({ message: "Claim updated successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

async function start() {
  try {
    await initializeDatabase();
    await ensureAdminUser();
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
}

start();
