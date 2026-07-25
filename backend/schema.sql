CREATE DATABASE IF NOT EXISTS eros_db;
USE eros_db;

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    role ENUM('user', 'driver', 'hospital', 'admin') NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    phone_number VARCHAR(50) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS emergencies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    type VARCHAR(255) NOT NULL,
    description TEXT NULL,
    phone_number VARCHAR(50) NULL,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    status ENUM('pending', 'assigned', 'accepted', 'en_route', 'reached_scene', 'picked_up', 'reached_hospital', 'completed', 'admitted', 'resolved') DEFAULT 'pending',
    dispatch_status VARCHAR(255) DEFAULT 'Searching for Driver',
    driver_id INT,
    hospital_id INT,
    emergency_image LONGTEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (driver_id) REFERENCES users(id),
    FOREIGN KEY (hospital_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS driver_status (
    driver_id INT PRIMARY KEY,
    status ENUM('available', 'on_duty', 'offline') DEFAULT 'offline',
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    vehicle_number VARCHAR(50) NULL,
    license_details VARCHAR(255) NULL,
    last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (driver_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS hospital_inventory (
    hospital_id INT PRIMARY KEY,
    total_beds INT DEFAULT 0,
    available_beds INT DEFAULT 0,
    icu_beds INT DEFAULT 0,
    total_icu_beds INT DEFAULT 0,
    emergency_ward_beds INT DEFAULT 0,
    is_accepting TINYINT DEFAULT 1,
    address VARCHAR(255) NULL,
    contact_info VARCHAR(255) NULL,
    emergency_contact VARCHAR(50) NULL,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    ventilator_count INT DEFAULT 0,
    active_patients INT DEFAULT 0,
    avg_response_time INT DEFAULT 0,
    hospital_type VARCHAR(100) DEFAULT 'Government',
    operating_status VARCHAR(50) DEFAULT 'Active',
    FOREIGN KEY (hospital_id) REFERENCES users(id)
);

-- Insert dummy data for testing
INSERT IGNORE INTO users (id, name, role, email, password, phone_number) VALUES 
(1, 'John Doe', 'user', 'user@eros.com', 'password123', '9876543210'),
(2, 'Ambulance 101', 'driver', 'driver@eros.com', 'password123', '9876543211'),
(3, 'City Hospital', 'hospital', 'hospital@eros.com', 'password123', '9876543212'),
(4, 'Super Admin', 'admin', 'admin@eros.com', 'password123', '9876543213');

INSERT IGNORE INTO driver_status (driver_id, status, lat, lng, vehicle_number, license_details) VALUES 
(2, 'available', 13.0827, 80.2707, 'AMB-101-TN', 'LIC-TN-99212');

INSERT IGNORE INTO hospital_inventory (hospital_id, total_beds, available_beds, icu_beds, emergency_ward_beds, is_accepting, address, contact_info, emergency_contact, lat, lng) VALUES 
(3, 100, 45, 15, 20, 1, '123 Health Ave, Chennai, TN', 'General: 044-555-0199', 'ER Hotline: 044-555-9111', 13.0850, 80.2730);
