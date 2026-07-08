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

// Basic API Routes
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// Auth Routes
app.post('/api/auth/signup', async (req, res) => {
    try {
        const { name, email, password } = req.body;
        const hashedPassword = await bcrypt.hash(password, 10);
        const [result] = await pool.query(
            'INSERT INTO users (name, role, email, password) VALUES (?, ?, ?, ?)',
            [name, 'user', email, hashedPassword]
        );
        res.json({ success: true, message: 'User registered successfully' });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ error: 'Email already exists' });
        }
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        const user = users[0];
        
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: '24h' });
        res.json({ success: true, token, user: { id: user.id, name: user.name, role: user.role, email: user.email } });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Admin Routes
app.post('/api/admin/drivers', authenticateToken, async (req, res) => {
    if (req.user.role !== 'admin') return res.sendStatus(403);
    try {
        const { name, email, password, lat, lng } = req.body;
        const hashedPassword = await bcrypt.hash(password, 10);
        const [result] = await pool.query(
            'INSERT INTO users (name, role, email, password) VALUES (?, ?, ?, ?)',
            [name, 'driver', email, hashedPassword]
        );
        const driverId = result.insertId;
        await pool.query(
            'INSERT INTO driver_status (driver_id, status, lat, lng) VALUES (?, ?, ?, ?)',
            [driverId, 'available', lat, lng]
        );
        res.json({ success: true, message: 'Driver added successfully', driverId });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/admin/hospitals', authenticateToken, async (req, res) => {
    if (req.user.role !== 'admin') return res.sendStatus(403);
    try {
        const { name, email, password, lat, lng, total_beds } = req.body;
        const hashedPassword = await bcrypt.hash(password, 10);
        const [result] = await pool.query(
            'INSERT INTO users (name, role, email, password) VALUES (?, ?, ?, ?)',
            [name, 'hospital', email, hashedPassword]
        );
        const hospitalId = result.insertId;
        await pool.query(
            'INSERT INTO hospital_inventory (hospital_id, total_beds, available_beds, lat, lng) VALUES (?, ?, ?, ?, ?)',
            [hospitalId, total_beds, total_beds, lat, lng]
        );
        res.json({ success: true, message: 'Hospital added successfully', hospitalId });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Calculate distance (simple euclidean for demo, or haversine)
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

// 1. User Requests Emergency
app.post('/api/emergencies', authenticateToken, async (req, res) => {
    try {
        const { type, lat, lng, image_data, image_url } = req.body;
        const user_id = req.user.id;
        
        // Find nearest available driver
        const [drivers] = await pool.query('SELECT * FROM driver_status WHERE status = "available"');
        let nearestDriver = null;
        let minDriverDist = Infinity;
        drivers.forEach(d => {
            const dist = getDistance(lat, lng, d.lat, d.lng);
            if (dist < minDriverDist) {
                minDriverDist = dist;
                nearestDriver = d;
            }
        });

        // Find nearest hospitals with beds
        const [hospitals] = await pool.query('SELECT * FROM hospital_inventory WHERE available_beds > 0');
        let nearestHospitals = hospitals.map(h => ({
            ...h,
            distance: getDistance(lat, lng, h.lat, h.lng)
        })).sort((a, b) => a.distance - b.distance).slice(0, 3);

        const driver_id = nearestDriver ? nearestDriver.driver_id : null;
        const hospital_id = nearestHospitals.length > 0 ? nearestHospitals[0].hospital_id : null;
        const hospital_lat = nearestHospitals.length > 0 ? nearestHospitals[0].lat : null;
        const hospital_lng = nearestHospitals.length > 0 ? nearestHospitals[0].lng : null;

        const imageToStore = image_url || image_data || null;
        const [result] = await pool.query(
            'INSERT INTO emergencies (user_id, type, lat, lng, status, driver_id, hospital_id, emergency_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [user_id, type, lat, lng, driver_id ? 'assigned' : 'pending', driver_id, hospital_id, imageToStore]
        );
        const emergencyId = result.insertId;
        
        if (driver_id) {
            // Notify the assigned driver
            io.emit(`driver_${driver_id}_new_emergency`, { id: emergencyId, user_id, type, lat, lng, status: 'assigned', hospital_lat, hospital_lng });
            // Update driver status to on_duty
            await pool.query('UPDATE driver_status SET status = "on_duty" WHERE driver_id = ?', [driver_id]);
        }
        
        // Notify nearest hospitals
        nearestHospitals.forEach(h => {
            io.emit(`hospital_${h.hospital_id}_intake_request`, {
                id: emergencyId, user_id, type, lat, lng, driver_id, expected_arrival_mins: Math.round(h.distance * 2)
            });
        });

        // Notify admin
        io.emit('admin_emergency_update');
        
        res.json({ success: true, emergencyId, driver_id, hospital_id, nearestHospitals });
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

// 1b. User Past Trips
app.get('/api/user/trips', authenticateToken, async (req, res) => {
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

// 2. Driver Updates Status
app.post('/api/driver/status', authenticateToken, async (req, res) => {
    try {
        const { status, lat, lng } = req.body;
        const driver_id = req.user.id;
        await pool.query(
            'UPDATE driver_status SET status = ?, lat = ?, lng = ? WHERE driver_id = ?',
            [status, lat, lng, driver_id]
        );
        io.emit('driver_status_changed', { driver_id, status, lat, lng });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Driver Active Emergency
app.get('/api/driver/active-emergency', authenticateToken, async (req, res) => {
    try {
        const driver_id = req.user.id;
        const [rows] = await pool.query(`
            SELECT e.*, h.lat as hospital_lat, h.lng as hospital_lng 
            FROM emergencies e 
            LEFT JOIN hospital_inventory h ON e.hospital_id = h.hospital_id
            WHERE e.driver_id = ? AND e.status IN ('assigned', 'picked_up') 
            ORDER BY e.created_at DESC LIMIT 1`, 
            [driver_id]
        );
        res.json(rows[0] || null);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Update Emergency Status
app.post('/api/driver/emergency/:id/status', authenticateToken, async (req, res) => {
    try {
        const driver_id = req.user.id;
        const { id } = req.params;
        const { status } = req.body;
        await pool.query('UPDATE emergencies SET status = ? WHERE id = ? AND driver_id = ?', [status, id, driver_id]);
        
        if (status === 'dropped_off') {
            await pool.query('UPDATE driver_status SET status = "available" WHERE driver_id = ?', [driver_id]);
        }
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// 3. Driver Past Trips
app.get('/api/driver/trips', authenticateToken, async (req, res) => {
    try {
        const driver_id = req.user.id;
        const [rows] = await pool.query('SELECT * FROM emergencies WHERE driver_id = ? ORDER BY created_at DESC', [driver_id]);
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// 4. Hospital Inventory
app.get('/api/hospital/inventory', authenticateToken, async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const [rows] = await pool.query('SELECT * FROM hospital_inventory WHERE hospital_id = ?', [hospital_id]);
        res.json(rows[0] || { total_beds: 0, available_beds: 0 });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/hospital/beds', authenticateToken, async (req, res) => {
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

app.post('/api/hospital/total-beds', authenticateToken, async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { total_beds } = req.body;
        await pool.query('UPDATE hospital_inventory SET total_beds = ? WHERE hospital_id = ?', [total_beds, hospital_id]);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/hospital/history', authenticateToken, async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const [rows] = await pool.query(`
            SELECT e.*, u.name as user_name 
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

app.post('/api/hospital/admit/:emergencyId', authenticateToken, async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { emergencyId } = req.params;
        
        // Update emergency status and assign THIS hospital as the final destination
        await pool.query('UPDATE emergencies SET status = "admitted", hospital_id = ? WHERE id = ?', [hospital_id, emergencyId]);
        
        // Update beds
        await pool.query('UPDATE hospital_inventory SET available_beds = available_beds - 1 WHERE hospital_id = ? AND available_beds > 0', [hospital_id]);
        
        // Notify the assigned driver about the hospital assignment/change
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
        
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/hospital/discharge/:emergencyId', authenticateToken, async (req, res) => {
    try {
        const hospital_id = req.user.id;
        const { emergencyId } = req.params;
        
        // Mark emergency as resolved
        await pool.query('UPDATE emergencies SET status = "resolved", resolved_at = CURRENT_TIMESTAMP WHERE id = ? AND hospital_id = ?', [emergencyId, hospital_id]);
        
        // Increase available beds
        await pool.query('UPDATE hospital_inventory SET available_beds = available_beds + 1 WHERE hospital_id = ? AND available_beds < total_beds', [hospital_id]);
        
        // Notify admin and updates
        io.emit('hospital_inventory_update', { hospital_id });
        io.emit('admin_emergency_update');
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// 5. Admin Dashboard Data
app.get('/api/admin/stats', authenticateToken, async (req, res) => {
    if (req.user.role !== 'admin') return res.sendStatus(403);
    try {
        const [emergencies] = await pool.query('SELECT COUNT(*) as total FROM emergencies');
        const [drivers] = await pool.query('SELECT COUNT(*) as active FROM driver_status WHERE status = "available" OR status = "on_duty"');
        const [hospitals] = await pool.query('SELECT SUM(available_beds) as beds FROM hospital_inventory');
        res.json({
            total_emergencies: emergencies[0].total,
            active_drivers: drivers[0].active,
            available_beds: hospitals[0].beds
        });
    } catch (error) {
         res.status(500).json({ error: 'Server error' });
    }
});

// Users list for admin
app.get('/api/admin/users', authenticateToken, async (req, res) => {
    if (req.user.role !== 'admin') return res.sendStatus(403);
    try {
        const [users] = await pool.query('SELECT id, name, role, email, created_at FROM users');
        res.json(users);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Socket Connection
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    
    socket.on('driver_location_update', (data) => {
        io.emit(`tracking_driver_${data.driver_id}`, data);
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
