import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import pool from './db.js';
import fs from 'fs';
import path from 'path';

dotenv.config();

// Reset all resolved times to created_at to ensure response time starts at zero
try {
    await pool.query('UPDATE emergencies SET resolved_at = created_at WHERE resolved_at IS NOT NULL');
    console.log('Database emergency response times reset to 0.');
} catch (err) {
    console.error('Failed to reset timings on boot:', err);
}

try {
    await pool.query("ALTER TABLE emergencies ADD COLUMN dispatch_status VARCHAR(255) DEFAULT 'Searching for Driver'");
    console.log('Database schema checked: dispatch_status column verified.');
} catch (err) {
    if (err.code !== 'ER_DUP_COLUMNNAME') {
        console.error('Failed to check database schema for dispatch_status:', err);
    }
}

const dbColumns = [
    { name: 'ventilator_count', q: "ALTER TABLE hospital_inventory ADD COLUMN ventilator_count INT DEFAULT 0" },
    { name: 'active_patients', q: "ALTER TABLE hospital_inventory ADD COLUMN active_patients INT DEFAULT 0" },
    { name: 'avg_response_time', q: "ALTER TABLE hospital_inventory ADD COLUMN avg_response_time INT DEFAULT 0" },
    { name: 'hospital_type', q: "ALTER TABLE hospital_inventory ADD COLUMN hospital_type VARCHAR(100) DEFAULT 'Government'" },
    { name: 'operating_status', q: "ALTER TABLE hospital_inventory ADD COLUMN operating_status VARCHAR(50) DEFAULT 'Active'" },
    { name: 'total_icu_beds', q: "ALTER TABLE hospital_inventory ADD COLUMN total_icu_beds INT DEFAULT 0" }
];

for (const col of dbColumns) {
    try {
        await pool.query(col.q);
        console.log(`Database schema checked: ${col.name} column verified.`);
    } catch (err) {
        if (err.code !== 'ER_DUP_COLUMNNAME' && err.code !== 'ER_DUP_FIELDNAME') {
            console.error(`Failed to check database schema for ${col.name}:`, err);
        }
    }
}

const app = express();
app.use(cors());
app.use(express.json());
// serve uploaded images
const uploadsDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir));

const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretjwtkey123';

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.sendStatus(401);
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

// Role-based route protection middleware
const requireRole = (role) => (req, res, next) => {
    if (req.user.role !== role) {
        return res.status(403).json({ error: `Forbidden: Requires ${role} role` });
    }
    next();
};

// Basic API Routes
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.get('/api/public/stats', async (req, res) => {
    try {
        const [emergencies] = await pool.query('SELECT COUNT(*) as total FROM emergencies');
        const [resolved] = await pool.query('SELECT COUNT(*) as total FROM emergencies WHERE status IN ("resolved", "completed")');
        const [avgResTime] = await pool.query('SELECT AVG(TIMESTAMPDIFF(SECOND, created_at, resolved_at)) as avg_time FROM emergencies WHERE resolved_at IS NOT NULL');
        
        const [totalDrivers] = await pool.query('SELECT COUNT(*) as total FROM users WHERE role = "driver"');
        const [totalHospitals] = await pool.query('SELECT COUNT(*) as total FROM users WHERE role = "hospital"');

        res.json({
            total_emergencies: emergencies[0].total,
            completed_cases: resolved[0].total,
            average_response_time: Math.round(avgResTime[0].avg_time || 0),
            total_ambulances: totalDrivers[0].total,
            hospitals_connected: totalHospitals[0].total
        });
    } catch (error) {
         console.error(error);
         res.status(500).json({ error: 'Server error' });
    }
});

// Auth Routes
app.post('/api/auth/signup', async (req, res) => {
    try {
        const { role, name, email, password, phone_number, vehicle_number, license_details, address, contact_info, emergency_contact, total_beds, icu_beds, lat, lng } = req.body;
        
        if (role !== 'user') {
            return res.status(403).json({ error: 'Self-registration is restricted. Driver and Hospital accounts must be created by a System Administrator.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Insert into users
        const [result] = await pool.query(
            'INSERT INTO users (name, role, email, password, phone_number) VALUES (?, ?, ?, ?, ?)',
            [name, role, email, hashedPassword, phone_number || null]
        );
        const userId = result.insertId;

        if (role === 'driver') {
            await pool.query(
                'INSERT INTO driver_status (driver_id, status, lat, lng, vehicle_number, license_details) VALUES (?, "offline", ?, ?, ?, ?)',
                [userId, lat || 13.0827, lng || 80.2707, vehicle_number || null, license_details || null]
            );
        } else if (role === 'hospital') {
            const totalBedsNum = parseInt(total_beds, 10) || 0;
            const icuBedsNum = parseInt(icu_beds, 10) || 0;
            await pool.query(
                'INSERT INTO hospital_inventory (hospital_id, total_beds, available_beds, icu_beds, emergency_ward_beds, is_accepting, address, contact_info, emergency_contact, lat, lng) VALUES (?, ?, ?, ?, 0, 1, ?, ?, ?, ?, ?)',
                [userId, totalBedsNum, totalBedsNum, icuBedsNum, address || null, contact_info || null, emergency_contact || null, lat || 13.0850, lng || 80.2730]
            );
        }

        res.json({ success: true, message: `${role.charAt(0).toUpperCase() + role.slice(1)} registered successfully` });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ error: 'Email already exists' });
        }
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password, portalRole } = req.body;
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        const user = users[0];
        
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        if (portalRole && user.role !== portalRole) {
            return res.status(403).json({ error: `Access denied. You do not have permission to access the ${portalRole.toUpperCase()} Portal.` });
        }
        
        const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: '24h' });
        res.json({ success: true, token, user: { id: user.id, name: user.name, role: user.role, email: user.email } });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Admin Routes (Manually registers Responders if needed)
app.post('/api/admin/drivers', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const { name, email, password, lat, lng, vehicle_number, license_details } = req.body;
        const hashedPassword = await bcrypt.hash(password, 10);
        const [result] = await pool.query(
            'INSERT INTO users (name, role, email, password) VALUES (?, ?, ?, ?)',
            [name, 'driver', email, hashedPassword]
        );
        const driverId = result.insertId;
        await pool.query(
            'INSERT INTO driver_status (driver_id, status, lat, lng, vehicle_number, license_details) VALUES (?, "available", ?, ?, ?, ?)',
            [driverId, lat, lng, vehicle_number || null, license_details || null]
        );
        res.json({ success: true, message: 'Driver added successfully', driverId });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/admin/hospitals', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const { name, email, password, lat, lng, total_beds, icu_beds, total_icu_beds, address, contact_info, emergency_contact } = req.body;
        const latitude = parseFloat(lat);
        const longitude = parseFloat(lng);

        if (isNaN(latitude) || latitude < -90 || latitude > 90) {
            return res.status(400).json({ error: 'Invalid latitude. Must be a number between -90 and 90.' });
        }
        if (isNaN(longitude) || longitude < -180 || longitude > 180) {
            return res.status(400).json({ error: 'Invalid longitude. Must be a number between -180 and 180.' });
        }

        const totalBedsInt = parseInt(total_beds) || 0;
        const icuBedsInt = parseInt(icu_beds) || 0;
        const totalIcuBedsInt = parseInt(total_icu_beds) || icuBedsInt;

        if (totalBedsInt < 0) {
            return res.status(400).json({ error: 'Total bed capacity must be a non-negative integer.' });
        }
        if (totalIcuBedsInt < 0) {
            return res.status(400).json({ error: 'Total ICU bed capacity must be a non-negative integer.' });
        }
        if (icuBedsInt < 0) {
            return res.status(400).json({ error: 'Available ICU beds must be a non-negative integer.' });
        }
        if (icuBedsInt > totalIcuBedsInt) {
            return res.status(400).json({ error: 'Available ICU beds cannot exceed total ICU bed capacity.' });
        }
        if (icuBedsInt > totalBedsInt) {
            return res.status(400).json({ error: 'Available ICU beds cannot exceed total available beds.' });
        }

        // Check duplicate name
        const [duplicateName] = await pool.query(
            'SELECT id FROM users WHERE name = ? AND role = "hospital"',
            [name]
        );
        if (duplicateName.length > 0) {
            return res.status(400).json({ error: 'Another hospital is already registered with this name.' });
        }

        // Check duplicate coordinates
        const [duplicateCoords] = await pool.query(
            'SELECT hospital_id FROM hospital_inventory WHERE lat = ? AND lng = ?',
            [latitude, longitude]
        );
        if (duplicateCoords.length > 0) {
            return res.status(400).json({ error: 'Another hospital already exists at these exact GPS coordinates.' });
        }

        // Check duplicate email
        const [duplicateEmail] = await pool.query(
            'SELECT id FROM users WHERE email = ?',
            [email]
        );
        if (duplicateEmail.length > 0) {
            return res.status(400).json({ error: 'Email address is already in use.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Transaction to ensure atomic create
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.query(
                'INSERT INTO users (name, role, email, password) VALUES (?, ?, ?, ?)',
                [name, 'hospital', email, hashedPassword]
            );
            const hospitalId = result.insertId;
            await connection.query(
                'INSERT INTO hospital_inventory (hospital_id, total_beds, available_beds, icu_beds, total_icu_beds, is_accepting, address, contact_info, emergency_contact, lat, lng, ventilator_count, active_patients, avg_response_time, hospital_type, operating_status) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 0, 0, 0, "Government", "Active")',
                [hospitalId, totalBedsInt, totalBedsInt, icuBedsInt, totalIcuBedsInt, address || null, contact_info || null, emergency_contact || null, latitude, longitude]
            );
            await connection.commit();
            res.json({ success: true, message: 'Hospital added successfully', hospitalId });
        } catch (txError) {
            await connection.rollback();
            throw txError;
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Calculate distance (haversine)
function getDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;  
    const dLon = (lon2 - lon1) * Math.PI / 180; 
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
      Math.sin(dLon/2) * Math.sin(dLon/2)
      ; 
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
    return R * c; // Distance in km
}

// Active dispatches in-memory state
const activeDispatches = new Map();

// Automatic dispatch function for drivers
async function dispatchDriver(emergencyId) {
    try {
        const [emergencies] = await pool.query('SELECT * FROM emergencies WHERE id = ?', [emergencyId]);
        if (emergencies.length === 0) return;
        const emergency = emergencies[0];
        
        if (['accepted', 'en_route', 'reached_scene', 'picked_up', 'reached_hospital', 'completed', 'admitted', 'resolved'].includes(emergency.status)) {
            console.log(`[DISPATCH] Emergency ${emergencyId} is already in active status (${emergency.status}). Stopping driver search.`);
            return;
        }

        if (!activeDispatches.has(emergencyId)) {
            activeDispatches.set(emergencyId, {
                triedDrivers: [],
                triedHospitals: [],
                driversSorted: [],
                hospitalsSorted: [],
                timeoutId: null
            });
        }
        const state = activeDispatches.get(emergencyId);

        // Retrieve all available drivers (status = "available")
        const [drivers] = await pool.query('SELECT * FROM driver_status WHERE status = "available"');
        
        // Calculate distance and rank available drivers
        const rankedDrivers = drivers.map(d => ({
            driver_id: d.driver_id,
            distance: getDistance(emergency.lat, emergency.lng, d.lat, d.lng)
        })).sort((a, b) => a.distance - b.distance);

        // Find the nearest available driver that has not been tried yet
        const nextDriver = rankedDrivers.find(d => !state.triedDrivers.includes(d.driver_id));

        if (nextDriver) {
            const driverId = nextDriver.driver_id;
            state.triedDrivers.push(driverId);

            // Transactional update to driver status & emergency:
            // Ensure driver is still available
            const [updateResult] = await pool.query(
                'UPDATE driver_status SET status = "on_duty" WHERE driver_id = ? AND status = "available"',
                [driverId]
            );

            if (updateResult.affectedRows === 0) {
                console.log(`[DISPATCH] Driver ${driverId} became unavailable. Retrying...`);
                return dispatchDriver(emergencyId);
            }

            // Update emergency to assigned
            await pool.query(
                'UPDATE emergencies SET driver_id = ?, status = "assigned", dispatch_status = "Driver Assigned" WHERE id = ?',
                [driverId, emergencyId]
            );

            io.emit(`driver_${driverId}_new_emergency`, {
                id: emergency.id,
                user_id: emergency.user_id,
                type: emergency.type,
                description: emergency.description,
                phone_number: emergency.phone_number,
                lat: emergency.lat,
                lng: emergency.lng,
                status: 'assigned',
                dispatch_status: 'Driver Assigned',
                hospital_lat: null,
                hospital_lng: null,
                emergency_image: emergency.emergency_image
            });

            io.emit(`emergency_${emergencyId}_update`, {
                status: 'assigned',
                dispatch_status: 'Driver Assigned',
                driver_id: driverId
            });
            io.emit('admin_emergency_update');

            // Start 15-second timeout for driver response
            if (state.timeoutId) clearTimeout(state.timeoutId);
            state.timeoutId = setTimeout(async () => {
                console.log(`[TIMEOUT] Driver ${driverId} did not respond to emergency ${emergencyId} within 15s. Reassigning...`);
                
                await pool.query('UPDATE driver_status SET status = "available" WHERE driver_id = ? AND status = "on_duty"', [driverId]);
                await pool.query('UPDATE emergencies SET driver_id = NULL, status = "pending" WHERE id = ? AND driver_id = ?', [emergencyId, driverId]);
                
                dispatchDriver(emergencyId);
            }, 15000);

            console.log(`[DISPATCH] Assigned emergency ${emergencyId} to nearest driver ${driverId}`);
        } else {
            console.log(`[DISPATCH] No available drivers for emergency ${emergencyId}. Retrying search state.`);
            await pool.query(
                'UPDATE emergencies SET driver_id = NULL, status = "pending", dispatch_status = "Searching for Driver" WHERE id = ?',
                [emergencyId]
            );
            io.emit(`emergency_${emergencyId}_update`, {
                status: 'pending',
                dispatch_status: 'Searching for Driver',
                driver_id: null
            });
            io.emit('admin_emergency_update');
        }
    } catch (err) {
        console.error('[DISPATCH ERROR] Failed to dispatch driver:', err);
    }
}

// Automatic dispatch function for hospitals
async function dispatchHospital(emergencyId) {
    try {
        const [emergencies] = await pool.query('SELECT * FROM emergencies WHERE id = ?', [emergencyId]);
        if (emergencies.length === 0) return;
        const emergency = emergencies[0];

        if (['completed', 'resolved'].includes(emergency.status)) {
            console.log(`[DISPATCH] Emergency ${emergencyId} is already completed/resolved. Stopping hospital search.`);
            return;
        }

        if (!activeDispatches.has(emergencyId)) {
            activeDispatches.set(emergencyId, {
                triedDrivers: [],
                triedHospitals: [],
                driversSorted: [],
                hospitalsSorted: [],
                timeoutId: null
            });
        }
        const state = activeDispatches.get(emergencyId);

        // Retrieve all registered hospitals that are accepting patients with available beds
        const [hospitals] = await pool.query('SELECT * FROM hospital_inventory WHERE available_beds > 0 AND is_accepting = 1');

        // Rank hospitals by Suitability Score (highest score first)
        const rankedHospitals = hospitals.map(h => {
            const distance = getDistance(emergency.lat, emergency.lng, h.lat, h.lng);
            
            // Recommendation Score: Distance, Beds Availability, ICU availability, Ventilators, Load & Response Penalty
            const distScore = 100 / (distance + 1);
            const bedsScore = (h.available_beds / (h.total_beds || 1)) * 50;
            const icuScore = (h.icu_beds / (h.total_icu_beds || h.icu_beds || 1)) * 50;
            const ventScore = (h.ventilator_count || 0) * 5;
            const loadPenalty = ((h.active_patients || 0) / (h.total_beds || 1)) * 30;
            const timePenalty = (h.avg_response_time || 0) * 0.5;
            
            const score = distScore + bedsScore + icuScore + ventScore - loadPenalty - timePenalty;
            
            return {
                hospital_id: h.hospital_id,
                lat: h.lat,
                lng: h.lng,
                distance: distance,
                score: Math.round(score * 100) / 100
            };
        }).sort((a, b) => b.score - a.score);

        // Select the next nearest hospital that hasn't been tried yet
        const nextHospital = rankedHospitals.find(h => !state.triedHospitals.includes(h.hospital_id));

        if (nextHospital) {
            const hospitalId = nextHospital.hospital_id;
            state.triedHospitals.push(hospitalId);

            const dispatchStatusText = state.triedHospitals.length > 1 
                ? 'Hospital Rejected → Trying Next Hospital' 
                : 'Contacting Nearest Hospital';

            // Update emergency in DB
            await pool.query(
                'UPDATE emergencies SET hospital_id = ?, dispatch_status = ? WHERE id = ?',
                [hospitalId, dispatchStatusText, emergencyId]
            );

            // Notify the specific hospital
            io.emit(`hospital_${hospitalId}_intake_request`, {
                id: emergency.id,
                user_id: emergency.user_id,
                type: emergency.type,
                description: emergency.description,
                phone_number: emergency.phone_number,
                lat: emergency.lat,
                lng: emergency.lng,
                driver_id: emergency.driver_id,
                expected_arrival_mins: Math.round(nextHospital.distance * 2),
                emergency_image: emergency.emergency_image,
                status: emergency.status,
                dispatch_status: dispatchStatusText
            });

            // Update client UI
            io.emit(`emergency_${emergencyId}_update`, {
                hospital_id: hospitalId,
                dispatch_status: dispatchStatusText
            });
            io.emit('admin_emergency_update');

            // Start 15-second timeout for hospital response
            if (state.timeoutId) clearTimeout(state.timeoutId);
            state.timeoutId = setTimeout(async () => {
                console.log(`[TIMEOUT] Hospital ${hospitalId} did not respond to emergency ${emergencyId} within 15s. Contacting next nearest...`);
                await pool.query('UPDATE emergencies SET hospital_id = NULL WHERE id = ? AND hospital_id = ?', [emergencyId, hospitalId]);
                dispatchHospital(emergencyId);
            }, 15000);

            console.log(`[DISPATCH] Contacting hospital ${hospitalId} for emergency ${emergencyId}`);
        } else {
            console.log(`[DISPATCH] No more available hospitals for emergency ${emergencyId}`);
            await pool.query(
                'UPDATE emergencies SET hospital_id = NULL, dispatch_status = "No Hospitals Available" WHERE id = ?',
                [emergencyId]
            );
            io.emit(`emergency_${emergencyId}_update`, {
                hospital_id: null,
                dispatch_status: 'No Hospitals Available'
            });
            io.emit('admin_emergency_update');
        }
    } catch (err) {
        console.error('[DISPATCH ERROR] Failed to dispatch hospital:', err);
    }
}

// 1. User Requests Emergency
app.post('/api/emergencies', authenticateToken, requireRole('user'), async (req, res) => {
    try {
        const { type, description, phone_number, lat, lng, image_data, image_url } = req.body;
        const user_id = req.user.id;
        
        const imageToStore = image_url || image_data || null;
        const [result] = await pool.query(
            'INSERT INTO emergencies (user_id, type, description, phone_number, lat, lng, status, dispatch_status, driver_id, hospital_id, emergency_image) VALUES (?, ?, ?, ?, ?, ?, "pending", "Searching for Driver", NULL, NULL, ?)',
            [user_id, type, description || null, phone_number || null, lat, lng, imageToStore]
        );
        const emergencyId = result.insertId;

        // Start cascading dispatch search
        dispatchDriver(emergencyId);

        res.json({ 
            success: true, 
            emergencyId, 
            status: 'pending', 
            dispatch_status: 'Searching for Driver', 
            driver_id: null, 
            hospital_id: null 
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Temp image upload endpoint (accepts base64 data URL and writes file to /uploads)
app.post('/api/uploads/temp-image', authenticateToken, async (req, res) => {
    try {
        const { image_data } = req.body;
        if (!image_data) return res.status(400).json({ error: 'No image_data provided' });

        // image_data expected as data:<mime>;base64,<data>
        const matches = image_data.match(/^data:(.+);base64,(.+)$/);
        if (!matches) return res.status(400).json({ error: 'Invalid image_data format' });
        const mime = matches[1];
        const b64 = matches[2];
        const ext = mime.split('/')[1] || 'jpg';
        const filename = `${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
        const filePath = path.join(uploadsDir, filename);
        fs.writeFileSync(filePath, Buffer.from(b64, 'base64'));

        const url = `${req.protocol}://${req.get('host')}/uploads/${filename}`;
        res.json({ success: true, url });
    } catch (err) {
        console.error('Upload failed', err);
        res.status(500).json({ error: 'Upload failed' });
    }
});

// User Past Trips
app.get('/api/user/trips', authenticateToken, requireRole('user'), async (req, res) => {
    try {
        const user_id = req.user.id;
        const [rows] = await pool.query(`
            SELECT e.*, u.name as driver_name, h.name as hospital_name 
            FROM emergencies e 
            LEFT JOIN users u ON e.driver_id = u.id 
            LEFT JOIN users h ON e.hospital_id = h.id 
            WHERE e.user_id = ? 
            ORDER BY e.created_at DESC`, 
            [user_id]
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Driver Updates Availability Status
app.post('/api/driver/status', authenticateToken, requireRole('driver'), async (req, res) => {
    try {
        const { status, lat, lng } = req.body;
        const driver_id = req.user.id;
        
        await pool.query(
            'UPDATE driver_status SET status = ?, lat = ?, lng = ? WHERE driver_id = ?',
            [status, lat, lng, driver_id]
        );
        
        io.emit('driver_status_changed', { driver_id, status, lat, lng });

        // Auto-assign oldest pending emergency to driver going available
        if (status === 'available') {
            const [pending] = await pool.query(
                'SELECT * FROM emergencies WHERE status = "pending" AND driver_id IS NULL ORDER BY created_at ASC LIMIT 1'
            );
            if (pending.length > 0) {
                dispatchDriver(pending[0].id);
            }
        }

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Driver Active Emergency
app.get('/api/driver/active-emergency', authenticateToken, requireRole('driver'), async (req, res) => {
    try {
        const driver_id = req.user.id;
        const [rows] = await pool.query(`
            SELECT e.*, h.lat as hospital_lat, h.lng as hospital_lng, h.address as hospital_address, h.emergency_contact as hospital_phone, uh.name as hospital_name, u.name as user_name, u.phone_number as user_phone
            FROM emergencies e 
            LEFT JOIN hospital_inventory h ON e.hospital_id = h.hospital_id
            LEFT JOIN users uh ON e.hospital_id = uh.id
            LEFT JOIN users u ON e.user_id = u.id
            WHERE e.driver_id = ? AND e.status IN ('assigned', 'accepted', 'en_route', 'reached_scene', 'picked_up', 'reached_hospital') 
            ORDER BY e.created_at DESC LIMIT 1`, 
            [driver_id]
        );
        res.json(rows[0] || null);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Driver Accepts Emergency
app.post('/api/driver/emergency/:id/accept', authenticateToken, requireRole('driver'), async (req, res) => {
    try {
        const driver_id = req.user.id;
        const { id } = req.params;
        const emergencyId = parseInt(id);

        const state = activeDispatches.get(emergencyId);
        if (state && state.timeoutId) {
            clearTimeout(state.timeoutId);
            state.timeoutId = null;
        }

        await pool.query('UPDATE emergencies SET status = "accepted" WHERE id = ? AND driver_id = ?', [emergencyId, driver_id]);
        await pool.query('UPDATE driver_status SET status = "on_duty" WHERE driver_id = ?', [driver_id]);
        
        io.emit('admin_emergency_update');
        io.emit(`emergency_${emergencyId}_update`, { status: 'accepted' });

        // Trigger automatic hospital selection workflow
        dispatchHospital(emergencyId);

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Driver Rejects Emergency
app.post('/api/driver/emergency/:id/reject', authenticateToken, requireRole('driver'), async (req, res) => {
    try {
        const driver_id = req.user.id;
        const { id } = req.params;
        const emergencyId = parseInt(id);

        const state = activeDispatches.get(emergencyId);
        if (state && state.timeoutId) {
            clearTimeout(state.timeoutId);
            state.timeoutId = null;
        }

        await pool.query('UPDATE emergencies SET driver_id = NULL, status = "pending" WHERE id = ? AND driver_id = ?', [emergencyId, driver_id]);
        await pool.query('UPDATE driver_status SET status = "available" WHERE driver_id = ?', [driver_id]);
        
        io.emit('admin_emergency_update');
        io.emit(`emergency_${emergencyId}_update`, { status: 'pending', rejectedBy: driver_id });

        // Immediately try next nearest available driver
        dispatchDriver(emergencyId);

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Driver Workflow Updates
app.post('/api/driver/emergency/:id/status', authenticateToken, requireRole('driver'), async (req, res) => {
    try {
        const driver_id = req.user.id;
        const { id } = req.params;
        const { status } = req.body;
        const emergencyId = parseInt(id);
        
        await pool.query('UPDATE emergencies SET status = ? WHERE id = ? AND driver_id = ?', [status, emergencyId, driver_id]);
        
        if (status === 'completed') {
            await pool.query('UPDATE driver_status SET status = "available" WHERE driver_id = ?', [driver_id]);
            await pool.query('UPDATE emergencies SET resolved_at = CURRENT_TIMESTAMP WHERE id = ?', [emergencyId]);
            
            // Clean up dispatch state
            const state = activeDispatches.get(emergencyId);
            if (state) {
                if (state.timeoutId) clearTimeout(state.timeoutId);
                activeDispatches.delete(emergencyId);
            }
        }
        
        io.emit('admin_emergency_update');
        io.emit(`emergency_${emergencyId}_update`, { status });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Driver Past Trips
app.get('/api/driver/trips', authenticateToken, requireRole('driver'), async (req, res) => {
    try {
        const driver_id = req.user.id;
        const [rows] = await pool.query('SELECT * FROM emergencies WHERE driver_id = ? ORDER BY created_at DESC', [driver_id]);
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Hospital Inventory & Details
app.get('/api/hospital/inventory', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const [rows] = await pool.query('SELECT * FROM hospital_inventory WHERE hospital_id = ?', [hospital_id]);
        res.json(rows[0] || { total_beds: 0, available_beds: 0, icu_beds: 0, emergency_ward_beds: 0, is_accepting: 1 });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Hospital Update Beds / Location (backward compatible)
app.post('/api/hospital/beds', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { available_beds, lat, lng } = req.body;
        
        let query = 'UPDATE hospital_inventory SET available_beds = ?';
        let params = [available_beds];
        if (lat && lng) {
            query += ', lat = ?, lng = ?';
            params.push(lat, lng);
        }
        query += ' WHERE hospital_id = ?';
        params.push(hospital_id);
        
        await pool.query(query, params);
        io.emit('hospital_inventory_update', { hospital_id, available_beds, lat, lng });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Hospital Update Capacity details (General resource editor)
app.post('/api/hospital/inventory', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { total_beds, available_beds, icu_beds, emergency_ward_beds, is_accepting, address, contact_info, emergency_contact, lat, lng } = req.body;
        
        let query = `UPDATE hospital_inventory SET 
            total_beds = COALESCE(?, total_beds), 
            available_beds = COALESCE(?, available_beds), 
            icu_beds = COALESCE(?, icu_beds),
            emergency_ward_beds = COALESCE(?, emergency_ward_beds),
            is_accepting = COALESCE(?, is_accepting),
            address = COALESCE(?, address),
            contact_info = COALESCE(?, contact_info),
            emergency_contact = COALESCE(?, emergency_contact)`;
        
        let params = [total_beds, available_beds, icu_beds, emergency_ward_beds, is_accepting, address, contact_info, emergency_contact];
        if (lat && lng) {
            query += ', lat = ?, lng = ?';
            params.push(lat, lng);
        }
        query += ' WHERE hospital_id = ?';
        params.push(hospital_id);
        
        await pool.query(query, params);
        io.emit('hospital_inventory_update', { hospital_id, total_beds, available_beds, icu_beds, emergency_ward_beds, is_accepting });
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/hospital/total-beds', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { total_beds } = req.body;
        await pool.query('UPDATE hospital_inventory SET total_beds = ? WHERE hospital_id = ?', [total_beds, hospital_id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Hospital Intake History
app.get('/api/hospital/history', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const [rows] = await pool.query(`
            SELECT e.*, u.name as user_name, u.phone_number as user_phone
            FROM emergencies e 
            JOIN users u ON e.user_id = u.id 
            WHERE e.hospital_id = ? 
            ORDER BY e.created_at DESC`, 
            [hospital_id]
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Hospital Accepts Emergency Offer
app.post('/api/hospital/emergency/:id/accept', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { id } = req.params;
        const emergencyId = parseInt(id);

        const state = activeDispatches.get(emergencyId);
        if (state && state.timeoutId) {
            clearTimeout(state.timeoutId);
            state.timeoutId = null;
        }

        await pool.query(
            'UPDATE emergencies SET hospital_id = ?, dispatch_status = "Hospital Accepted" WHERE id = ?',
            [hospital_id, emergencyId]
        );
        await pool.query(
            'UPDATE emergencies SET dispatch_status = "Emergency Assigned Successfully" WHERE id = ?',
            [emergencyId]
        );

        const [hosp] = await pool.query('SELECT lat, lng FROM hospital_inventory WHERE hospital_id = ?', [hospital_id]);
        const [emergencies] = await pool.query('SELECT driver_id FROM emergencies WHERE id = ?', [emergencyId]);

        if (emergencies[0]?.driver_id) {
            io.emit(`driver_${emergencies[0].driver_id}_hospital_update`, {
                hospital_id,
                hospital_lat: hosp[0]?.lat || null,
                hospital_lng: hosp[0]?.lng || null
            });
        }

        io.emit(`emergency_${emergencyId}_update`, {
            hospital_id,
            status: 'accepted',
            dispatch_status: 'Emergency Assigned Successfully',
            hospital_lat: hosp[0]?.lat || null,
            hospital_lng: hosp[0]?.lng || null
        });
        io.emit('admin_emergency_update');

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Hospital Rejects Emergency Offer
app.post('/api/hospital/emergency/:id/reject', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { id } = req.params;
        const emergencyId = parseInt(id);

        const state = activeDispatches.get(emergencyId);
        if (state && state.timeoutId) {
            clearTimeout(state.timeoutId);
            state.timeoutId = null;
        }

        await pool.query(
            'UPDATE emergencies SET hospital_id = NULL WHERE id = ? AND hospital_id = ?',
            [emergencyId, hospital_id]
        );

        dispatchHospital(emergencyId);

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Hospital Admit / Discharge
app.post('/api/hospital/admit/:emergencyId', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { emergencyId } = req.params;

        const state = activeDispatches.get(parseInt(emergencyId));
        if (state) {
            if (state.timeoutId) clearTimeout(state.timeoutId);
            activeDispatches.delete(parseInt(emergencyId));
        }

        await pool.query('UPDATE emergencies SET status = "admitted", hospital_id = ? WHERE id = ?', [hospital_id, emergencyId]);
        await pool.query('UPDATE hospital_inventory SET available_beds = available_beds - 1 WHERE hospital_id = ? AND available_beds > 0', [hospital_id]);
        
        const [emergencies] = await pool.query('SELECT driver_id FROM emergencies WHERE id = ?', [emergencyId]);
        const [hospitals] = await pool.query('SELECT lat, lng FROM hospital_inventory WHERE hospital_id = ?', [hospital_id]);
        
        if (emergencies[0]?.driver_id) {
            io.emit(`driver_${emergencies[0].driver_id}_hospital_update`, {
                hospital_id,
                hospital_lat: hospitals[0].lat,
                hospital_lng: hospitals[0].lng
            });
        }
        
        io.emit('hospital_inventory_update', { hospital_id });
        io.emit('admin_emergency_update');
        io.emit(`emergency_${emergencyId}_update`, { status: 'admitted' });
        
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/hospital/discharge/:emergencyId', authenticateToken, requireRole('hospital'), async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { emergencyId } = req.params;

        const state = activeDispatches.get(parseInt(emergencyId));
        if (state) {
            if (state.timeoutId) clearTimeout(state.timeoutId);
            activeDispatches.delete(parseInt(emergencyId));
        }

        await pool.query('UPDATE emergencies SET status = "resolved", resolved_at = CURRENT_TIMESTAMP WHERE id = ? AND hospital_id = ?', [emergencyId, hospital_id]);
        await pool.query('UPDATE hospital_inventory SET available_beds = available_beds + 1 WHERE hospital_id = ? AND available_beds < total_beds', [hospital_id]);
        
        io.emit('hospital_inventory_update', { hospital_id });
        io.emit('admin_emergency_update');
        io.emit(`emergency_${emergencyId}_update`, { status: 'resolved' });
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Admin Dashboard stats and monitoring
app.get('/api/admin/stats', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const [emergencies] = await pool.query('SELECT COUNT(*) as total FROM emergencies');
        const [resolved] = await pool.query('SELECT COUNT(*) as total FROM emergencies WHERE status IN ("resolved", "completed")');
        const [avgResTime] = await pool.query('SELECT AVG(TIMESTAMPDIFF(SECOND, created_at, resolved_at)) as avg_time FROM emergencies WHERE resolved_at IS NOT NULL');
        
        const [driverStats] = await pool.query(`
            SELECT 
                SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) as online_drivers,
                SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END) as offline_drivers,
                SUM(CASE WHEN status = 'on_duty' THEN 1 ELSE 0 END) as active_drivers
            FROM driver_status
        `);
        
        const [hospStats] = await pool.query(`
            SELECT 
                SUM(total_beds) as total_beds, 
                SUM(available_beds) as available_beds,
                SUM(icu_beds) as total_icu
            FROM hospital_inventory
        `);
        
        const [driverPerf] = await pool.query(`
            SELECT u.name, COUNT(e.id) as completed_trips 
            FROM emergencies e 
            JOIN users u ON e.driver_id = u.id 
            WHERE e.status IN ('completed', 'resolved', 'admitted')
            GROUP BY e.driver_id
        `);

        res.json({
            total_emergencies: emergencies[0].total,
            completed_cases: resolved[0].total,
            average_response_time: Math.round(avgResTime[0].avg_time || 0),
            drivers: driverStats[0] || { online_drivers: 0, offline_drivers: 0, active_drivers: 0 },
            hospitals: hospStats[0] || { total_beds: 0, available_beds: 0, total_icu: 0 },
            driver_performance: driverPerf
        });
    } catch (error) {
         console.error(error);
         res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/admin/users', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const [users] = await pool.query('SELECT id, name, role, email, phone_number, created_at FROM users');
        res.json(users);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/admin/hospitals', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const [hospitals] = await pool.query(`
            SELECT u.id, u.name, u.email, u.phone_number, u.created_at,
                   h.total_beds, h.available_beds, h.icu_beds, h.total_icu_beds, h.emergency_ward_beds,
                   h.is_accepting, h.address, h.contact_info, h.emergency_contact,
                   h.lat, h.lng, h.ventilator_count, h.active_patients,
                   h.avg_response_time, h.hospital_type, h.operating_status
            FROM users u
            JOIN hospital_inventory h ON u.id = h.hospital_id
            WHERE u.role = 'hospital'
        `);
        res.json(hospitals);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/admin/drivers', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const [drivers] = await pool.query(`
            SELECT u.id, u.name, u.email, u.phone_number, u.created_at,
                   d.status, d.lat, d.lng, d.vehicle_number, d.license_details
            FROM users u
            JOIN driver_status d ON u.id = d.driver_id
            WHERE u.role = 'driver'
        `);
        res.json(drivers);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.put('/api/admin/drivers/:id', authenticateToken, requireRole('admin'), async (req, res) => {
    const { id } = req.params;
    const { name, email, phone_number, vehicle_number, license_details, status, lat, lng } = req.body;
    try {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            await connection.query(
                'UPDATE users SET name = ?, email = ?, phone_number = ? WHERE id = ?',
                [name, email, phone_number || null, id]
            );

            await connection.query(
                `UPDATE driver_status SET 
                    status = ?, vehicle_number = ?, license_details = ?,
                    lat = ?, lng = ?
                 WHERE driver_id = ?`,
                [
                    status || 'offline', vehicle_number || null, license_details || null,
                    parseFloat(lat) || 13.0827, parseFloat(lng) || 80.2707,
                    id
                ]
            );

            await connection.commit();
            io.emit('driver_status_changed', { driver_id: parseInt(id) });
            io.emit('admin_emergency_update');
            res.json({ success: true, message: 'Driver details updated successfully.' });
        } catch (txError) {
            await connection.rollback();
            console.error(txError);
            res.status(500).json({ error: 'Failed to update driver' });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.put('/api/admin/hospitals/:id', authenticateToken, requireRole('admin'), async (req, res) => {
    const { id } = req.params;
    const {
        name, email, phone_number,
        total_beds, available_beds, icu_beds, total_icu_beds, is_accepting,
        address, contact_info, emergency_contact,
        lat, lng, ventilator_count, active_patients,
        avg_response_time, hospital_type, operating_status
    } = req.body;

    try {
        const latitude = parseFloat(lat);
        const longitude = parseFloat(lng);

        // 1. Validations:
        if (isNaN(latitude) || latitude < -90 || latitude > 90) {
            return res.status(400).json({ error: 'Invalid latitude. Must be a number between -90 and 90.' });
        }
        if (isNaN(longitude) || longitude < -180 || longitude > 180) {
            return res.status(400).json({ error: 'Invalid longitude. Must be a number between -180 and 180.' });
        }

        const totalBedsInt = parseInt(total_beds);
        const availableBedsInt = parseInt(available_beds);
        const icuBedsInt = parseInt(icu_beds);
        const totalIcuBedsInt = parseInt(total_icu_beds);
        const ventilatorCountInt = parseInt(ventilator_count);
        const activePatientsInt = parseInt(active_patients);
        const avgResponseTimeInt = parseInt(avg_response_time);

        if (isNaN(totalBedsInt) || totalBedsInt < 0) {
            return res.status(400).json({ error: 'Total bed capacity must be a non-negative integer.' });
        }
        if (isNaN(availableBedsInt) || availableBedsInt < 0) {
            return res.status(400).json({ error: 'Available beds must be a non-negative integer.' });
        }
        if (availableBedsInt > totalBedsInt) {
            return res.status(400).json({ error: 'Available beds cannot exceed total bed capacity.' });
        }
        if (isNaN(totalIcuBedsInt) || totalIcuBedsInt < 0) {
            return res.status(400).json({ error: 'Total ICU bed capacity must be a non-negative integer.' });
        }
        if (isNaN(icuBedsInt) || icuBedsInt < 0) {
            return res.status(400).json({ error: 'Available ICU beds must be a non-negative integer.' });
        }
        if (icuBedsInt > totalIcuBedsInt) {
            return res.status(400).json({ error: 'Available ICU beds cannot exceed total ICU bed capacity.' });
        }
        if (isNaN(ventilatorCountInt) || ventilatorCountInt < 0) {
            return res.status(400).json({ error: 'Ventilator count must be a non-negative integer.' });
        }
        if (isNaN(activePatientsInt) || activePatientsInt < 0) {
            return res.status(400).json({ error: 'Active patients count must be a non-negative integer.' });
        }
        if (isNaN(avgResponseTimeInt) || avgResponseTimeInt < 0) {
            return res.status(400).json({ error: 'Average response time must be a non-negative integer.' });
        }

        // Check duplicate name
        const [duplicateName] = await pool.query(
            'SELECT id FROM users WHERE name = ? AND id != ? AND role = "hospital"',
            [name, id]
        );
        if (duplicateName.length > 0) {
            return res.status(400).json({ error: 'Another hospital is already registered with this name.' });
        }

        // Check duplicate coordinates
        const [duplicateCoords] = await pool.query(
            'SELECT hospital_id FROM hospital_inventory WHERE lat = ? AND lng = ? AND hospital_id != ?',
            [latitude, longitude, id]
        );
        if (duplicateCoords.length > 0) {
            return res.status(400).json({ error: 'Another hospital already exists at these exact GPS coordinates.' });
        }

        // Check duplicate email
        const [duplicateEmail] = await pool.query(
            'SELECT id FROM users WHERE email = ? AND id != ?',
            [email, id]
        );
        if (duplicateEmail.length > 0) {
            return res.status(400).json({ error: 'Email address is already in use by another account.' });
        }

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            await connection.query(
                'UPDATE users SET name = ?, email = ?, phone_number = ? WHERE id = ?',
                [name, email, phone_number || null, id]
            );

            await connection.query(
                `UPDATE hospital_inventory SET 
                    total_beds = ?, available_beds = ?, icu_beds = ?, total_icu_beds = ?,
                    is_accepting = ?, address = ?, contact_info = ?, emergency_contact = ?,
                    lat = ?, lng = ?, ventilator_count = ?, active_patients = ?,
                    avg_response_time = ?, hospital_type = ?, operating_status = ?
                 WHERE hospital_id = ?`,
                [
                    totalBedsInt, availableBedsInt, icuBedsInt, totalIcuBedsInt,
                    is_accepting !== undefined ? is_accepting : 1, address || null, contact_info || null, emergency_contact || null,
                    latitude, longitude, ventilatorCountInt, activePatientsInt,
                    avgResponseTimeInt, hospital_type || 'Government', operating_status || 'Active',
                    id
                ]
            );

            await connection.commit();
            
            io.emit('hospital_inventory_update', { hospital_id: parseInt(id) });
            io.emit('admin_emergency_update');
            
            res.json({ success: true, message: 'Hospital details and resources updated successfully.' });
        } catch (txError) {
            await connection.rollback();
            console.error(txError);
            res.status(500).json({ error: 'Failed to update hospital due to a database transaction error.' });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/admin/reset', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        await pool.query('SET FOREIGN_KEY_CHECKS = 0');
        await pool.query('TRUNCATE TABLE emergencies');
        await pool.query('SET FOREIGN_KEY_CHECKS = 1');
        
        io.emit('admin_emergency_update');
        io.emit('hospital_inventory_update');
        io.emit('driver_status_changed');
        
        res.json({ success: true, message: 'All emergency records reset successfully.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Socket Connection
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    
    socket.on('driver_location_update', (data) => {
        io.emit(`tracking_driver_${data.driver_id}`, data);
    });

    socket.on('driver_route_update', (data) => {
        io.emit(`emergency_${data.emergency_id}_route_info`, data);
        io.emit('driver_route_update_broadcast', data);
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
