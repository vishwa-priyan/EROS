import fs from 'fs';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
dotenv.config();

async function run() {
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '1234',
        multipleStatements: true
    });
    
    try {
        const sql = fs.readFileSync('schema.sql', 'utf8');
        // split dummy data insertion
        const statements = sql.split(';');
        for (let i = 0; i < statements.length; i++) {
            const stmt = statements[i].trim();
            if (stmt.length > 0 && !stmt.includes('INSERT IGNORE INTO users')) {
                await connection.query(stmt);
            }
        }
        
        // Insert dummy users with hashed passwords
        const hash = await bcrypt.hash('password123', 10);
        await connection.query(`INSERT IGNORE INTO users (id, name, role, email, password) VALUES 
        (1, 'John Doe', 'user', 'user@eros.com', ?),
        (2, 'Ambulance 101', 'driver', 'driver@eros.com', ?),
        (3, 'City Hospital', 'hospital', 'hospital@eros.com', ?),
        (4, 'Super Admin', 'admin', 'admin@eros.com', ?)`, [hash, hash, hash, hash]);
        
        console.log("Schema applied successfully with hashed passwords.");
    } catch (e) {
        console.error("Error applying schema:", e);
    } finally {
        await connection.end();
    }
}
run();
