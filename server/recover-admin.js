const bcrypt = require("bcryptjs");
const crypto = require("crypto");
require("dotenv").config();
const db = require("./db");

async function recoverAdmin() {
    const email = String(process.argv[2] || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("Usage: node recover-admin.js <account-email>");
    }

    const temporaryPassword = `${crypto.randomBytes(18).toString("base64url")}aA1!`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [users] = await connection.query(
            "SELECT user_id, full_name FROM users WHERE email = ? FOR UPDATE",
            [email]
        );
        if (users.length !== 1) {
            throw new Error(users.length ? "More than one account matched that email." : "No account found for that email.");
        }

        await connection.query(
            "UPDATE users SET role = 'Administrator', password = ? WHERE user_id = ?",
            [passwordHash, users[0].user_id]
        );
        await connection.commit();
        console.log(`Administrator access restored for ${users[0].full_name} (${email}).`);
        console.log(`Temporary password: ${temporaryPassword}`);
        console.log("Sign in and change the password after recovery.");
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
        await db.end();
    }
}

recoverAdmin().catch((error) => {
    console.error(`Admin recovery failed: ${error.message}`);
    process.exitCode = 1;
});
