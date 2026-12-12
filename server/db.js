const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config();

const required = ["DB_HOST", "DB_USER", "DB_NAME"];
const missing = required.filter((key) => !process.env[key]);

if (missing.length) {
    throw new Error(`Missing database configuration: ${missing.join(", ")}`);
}

const config = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "",
    port: Number(process.env.DB_PORT || 3306)
};
let pool;

async function initialize() {
    const connection = await mysql.createConnection(config);
    try {
        await connection.query(
            "CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
            [process.env.DB_NAME]
        );
    } finally {
        await connection.end();
    }

    pool = mysql.createPool({
        ...config,
        database: process.env.DB_NAME,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        dateStrings: true
    });

    // Reuse the checked-in schema so missing tables are recreated on every startup.
    const statements = fs.readFileSync(path.join(__dirname, "database.sql"), "utf8")
        .split(";")
        .map((statement) => statement.trim())
        .filter((statement) => statement && !/^CREATE DATABASE\b/i.test(statement) && !/^USE\b/i.test(statement));

    for (const statement of statements) {
        await pool.query(statement);
    }

    // Add profile photos to existing workspaces without replacing user records.
    const [avatarColumns] = await pool.query(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar_data'",
        [process.env.DB_NAME]
    );
    if (!avatarColumns.length) {
        await pool.query("ALTER TABLE users ADD COLUMN avatar_data MEDIUMTEXT NULL AFTER role");
    }
}

module.exports = {
    initialize,
    query(...args) {
        return pool.query(...args);
    },
    getConnection(...args) {
        return pool.getConnection(...args);
    }
};
