import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

async function run() {
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '1234',
        database: 'eros_db'
    });
    
    try {
        await connection.query("ALTER TABLE emergencies MODIFY COLUMN status ENUM('pending', 'assigned', 'picked_up', 'dropped_off', 'admitted', 'resolved') DEFAULT 'pending'");
        console.log("Altered emergencies table to add admitted.");
    } catch (e) {
        console.error("Error:", e);
    } finally {
        await connection.end();
    }
}
run();
