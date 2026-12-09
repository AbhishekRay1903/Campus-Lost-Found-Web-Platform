import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

const connectionUrl = process.env.MYSQL_URL || process.env.DATABASE_URL;
let config;
const sslEnabled = String(process.env.MYSQL_SSL || "true").toLowerCase() !== "false";
const verifyServerCert = String(process.env.MYSQL_SSL_VERIFY || "false").toLowerCase() === "true";
const sslConfig = sslEnabled ? { rejectUnauthorized: verifyServerCert } : undefined;

if (connectionUrl) {
  const parsed = new URL(connectionUrl);
  config = {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace("/", ""),
    ssl: sslConfig,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    multipleStatements: true
  };
} else {
  config = {
    host: process.env.MYSQLHOST,
    port: Number(process.env.MYSQLPORT || 3306),
    user: process.env.MYSQLUSER,
    password: process.env.MYSQLPASSWORD,
    database: process.env.MYSQLDATABASE,
    ssl: sslConfig,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    multipleStatements: true
  };
}

const pool = mysql.createPool(config);

export default pool;
