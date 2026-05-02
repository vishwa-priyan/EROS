# EROS (Emergency Response Optimization System)

EROS is a comprehensive web-based platform designed to manage and optimize emergency responses in real-time. It connects End Users, Ambulance Drivers, Hospitals, and System Administrators through role-based portals.

## Technology Stack
- **Frontend**: React.js, Vite, React Router, Lucide React (Icons), Vanilla CSS (Premium Glassmorphism Design).
- **Backend**: Node.js, Express.js
- **Database**: MySQL
- **Real-time Engine**: Socket.IO

## Project Structure

- `/backend`: Contains the Express server, MySQL connection setup, Socket.IO handlers, and the database schema.
- `/frontend`: Contains the Vite-based React application with 4 distinct portals.

## Features

1. **End User Portal (`/user`)**: Request an emergency, choose emergency type, auto-detect location, and view live tracking of the assigned ambulance.
2. **Driver Portal (`/driver`)**: Receive new dispatch requests, toggle availability status (Available, On Duty, Offline), and view past trip history.
3. **Hospital Portal (`/hospital`)**: Real-time intake dashboard for incoming emergencies and live management of available beds vs total capacity.
4. **Admin Dashboard (`/admin`)**: Central control panel showing real-time statistics, live map oversight, system alerts, and real-time backend logs.

## Setup Instructions

### 1. Database Setup
1. Make sure you have MySQL running.
2. Open your MySQL client and run the SQL code found in `backend/schema.sql` to create the database (`eros_db`), tables, and insert dummy data.

### 2. Backend Setup
1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```
2. Create a `.env` file based on your MySQL configuration:
   ```env
   DB_HOST=localhost
   DB_USER=root
   DB_PASSWORD=your_password
   DB_NAME=eros_db
   PORT=5000
   ```
3. Install dependencies and start the server:
   ```bash
   npm install
   npm run dev
   ```

### 3. Frontend Setup
1. Navigate to the `frontend` directory:
   ```bash
   cd frontend
   ```
2. Install dependencies and start the Vite dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Open the application in your browser (usually `http://localhost:5173/`). You will land on the EROS Portal Selection page.

## Real-Time Architecture (Socket.IO)
- **`driver_location_update`**: Real-time GPS stream from driver to user.
- **`driver_status_changed`**: Driver online/offline status broadcast to admin.
- **`hospital_inventory_update`**: Real-time updates when a hospital bed becomes available/occupied.
- **`admin_emergency_update`**: Centralized broadcasting of new system events for logs.
