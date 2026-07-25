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
    
    console.log("Connected successfully. Running migrations...");

    // Helper to safely execute a query and log success or skip warnings
    const safeQuery = async (label, sql) => {
        try {
            await connection.query(sql);
            console.log(`[SUCCESS] ${label}`);
        } catch (err) {
            if (err.code === 'ER_DUP_COLUMNNAME' || err.message.includes('Multiple primary key') || err.message.includes('already exists')) {
                console.log(`[SKIPPED] ${label} (already applied)`);
            } else {
                console.error(`[ERROR] ${label}:`, err.message);
            }
        }
    };

    // 1. Users Table Columns
    await safeQuery("Add phone_number to users", 
        "ALTER TABLE users ADD COLUMN phone_number VARCHAR(50) NULL;"
    );

    // 2. Driver Status Table Columns
    await safeQuery("Add vehicle_number to driver_status", 
        "ALTER TABLE driver_status ADD COLUMN vehicle_number VARCHAR(50) NULL;"
    );
    await safeQuery("Add license_details to driver_status", 
        "ALTER TABLE driver_status ADD COLUMN license_details VARCHAR(255) NULL;"
    );

    // 3. Hospital Inventory Table Columns
    await safeQuery("Add address to hospital_inventory", 
        "ALTER TABLE hospital_inventory ADD COLUMN address VARCHAR(255) NULL;"
    );
    await safeQuery("Add contact_info to hospital_inventory", 
        "ALTER TABLE hospital_inventory ADD COLUMN contact_info VARCHAR(255) NULL;"
    );
    await safeQuery("Add emergency_contact to hospital_inventory", 
        "ALTER TABLE hospital_inventory ADD COLUMN emergency_contact VARCHAR(50) NULL;"
    );
    await safeQuery("Add icu_beds to hospital_inventory", 
        "ALTER TABLE hospital_inventory ADD COLUMN icu_beds INT DEFAULT 0;"
    );
    await safeQuery("Add emergency_ward_beds to hospital_inventory", 
        "ALTER TABLE hospital_inventory ADD COLUMN emergency_ward_beds INT DEFAULT 0;"
    );
    await safeQuery("Add is_accepting to hospital_inventory", 
        "ALTER TABLE hospital_inventory ADD COLUMN is_accepting TINYINT DEFAULT 1;"
    );

    // 4. Emergencies Table Columns and Enum Status Change
    await safeQuery("Add description to emergencies", 
        "ALTER TABLE emergencies ADD COLUMN description TEXT NULL;"
    );
    await safeQuery("Add phone_number to emergencies", 
        "ALTER TABLE emergencies ADD COLUMN phone_number VARCHAR(50) NULL;"
    );
    await safeQuery("Add emergency_image to emergencies", 
        "ALTER TABLE emergencies ADD COLUMN emergency_image LONGTEXT NULL;"
    );
    await safeQuery("Modify status enum on emergencies", 
        "ALTER TABLE emergencies MODIFY COLUMN status ENUM('pending', 'assigned', 'accepted', 'en_route', 'reached_scene', 'picked_up', 'reached_hospital', 'completed', 'admitted', 'resolved') DEFAULT 'pending';"
    );

    console.log("Migrations complete.");
    await connection.end();
}

run().catch(console.error);
