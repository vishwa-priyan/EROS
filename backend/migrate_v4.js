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
    
    console.log("Connected successfully. Running migration v4...");

    const columnsToAdd = [
        { name: 'ventilator_count', query: "ALTER TABLE hospital_inventory ADD COLUMN ventilator_count INT DEFAULT 0" },
        { name: 'active_patients', query: "ALTER TABLE hospital_inventory ADD COLUMN active_patients INT DEFAULT 0" },
        { name: 'avg_response_time', query: "ALTER TABLE hospital_inventory ADD COLUMN avg_response_time INT DEFAULT 0" },
        { name: 'hospital_type', query: "ALTER TABLE hospital_inventory ADD COLUMN hospital_type VARCHAR(100) DEFAULT 'Government'" },
        { name: 'operating_status', query: "ALTER TABLE hospital_inventory ADD COLUMN operating_status VARCHAR(50) DEFAULT 'Active'" },
        { name: 'total_icu_beds', query: "ALTER TABLE hospital_inventory ADD COLUMN total_icu_beds INT DEFAULT 0" }
    ];

    for (const col of columnsToAdd) {
        try {
            await connection.query(col.query);
            console.log(`[SUCCESS] Added ${col.name} to hospital_inventory table`);
        } catch (err) {
            if (err.code === 'ER_DUP_COLUMNNAME') {
                console.log(`[SKIPPED] Column ${col.name} already exists`);
            } else {
                console.error(`[ERROR] Failed to add ${col.name}:`, err.message);
            }
        }
    }

    await connection.end();
    console.log("Migration complete.");
}

run().catch(console.error);
