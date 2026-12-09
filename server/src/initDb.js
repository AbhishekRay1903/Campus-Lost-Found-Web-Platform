import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import pool from "./db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function initializeDatabase() {
  const schemaPath = path.join(__dirname, "..", "sql", "schema.sql");
  const sql = await fs.readFile(schemaPath, "utf8");
  const statements = sql
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    try {
      await pool.query(statement);
    } catch (error) {
      // Ignore "duplicate key name" when indexes already exist from previous runs.
      if (error?.code !== "ER_DUP_KEYNAME") {
        throw error;
      }
    }
  }

  async function ensureColumn(tableName, columnName, ddl) {
    const [columns] = await pool.query(
      `SELECT COLUMN_NAME
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = ?
         AND COLUMN_NAME = ?
       LIMIT 1`,
      [tableName, columnName]
    );

    if (!columns.length) {
      await pool.query(`ALTER TABLE ${tableName} ADD COLUMN ${ddl}`);
    }
  }

  // Backward-compatible migrations.
  await ensureColumn("users", "password_hash", "password_hash VARCHAR(255) NULL");
  await ensureColumn("reports", "approval_status", "approval_status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending'");
  await ensureColumn("reports", "reviewed_by_admin", "reviewed_by_admin VARCHAR(120)");
  await ensureColumn("reports", "reviewed_at", "reviewed_at TIMESTAMP NULL");
  await ensureColumn("reports", "review_notes", "review_notes TEXT");
}
