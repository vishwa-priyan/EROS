import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

async function run() {
    console.log("Connecting to the database...");
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '1234',
        database: process.env.DB_NAME || 'eros_db'
    });
    
    console.log("Connected successfully. Running migration v3...");

    try {
        await connection.query("ALTER TABLE emergencies ADD COLUMN dispatch_status VARCHAR(255) DEFAULT 'Searching for Driver'");
        console.log("[SUCCESS] Added dispatch_status to emergencies table");
    } catch (err) {
        if (err.code === 'ER_DUP_COLUMNNAME') {
            console.log("[SKIPPED] Column dispatch_status already exists");
        } else {
            console.error("[ERROR] Failed to add dispatch_status:", err.message);
        }
    }

    await connection.end();
    console.log("Migration complete.");
}

run().catch(console.error);
