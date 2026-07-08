CREATE DATABASE IF NOT EXISTS eros_db;
USE eros_db;

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    role ENUM('user', 'driver', 'hospital', 'admin') NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS emergencies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    type VARCHAR(255) NOT NULL,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    status ENUM('pending', 'assigned', 'picked_up', 'dropped_off', 'admitted', 'resolved') DEFAULT 'pending',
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
    last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (driver_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS hospital_inventory (
    hospital_id INT PRIMARY KEY,
    total_beds INT DEFAULT 0,
    available_beds INT DEFAULT 0,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    FOREIGN KEY (hospital_id) REFERENCES users(id)
);

-- Insert dummy data for testing
INSERT IGNORE INTO users (id, name, role, email, password) VALUES 
(1, 'John Doe', 'user', 'user@eros.com', 'password123'),
(2, 'Ambulance 101', 'driver', 'driver@eros.com', 'password123'),
(3, 'City Hospital', 'hospital', 'hospital@eros.com', 'password123'),
(4, 'Super Admin', 'admin', 'admin@eros.com', 'password123');

INSERT IGNORE INTO driver_status (driver_id, status, lat, lng) VALUES (2, 'available', 40.7128, -74.0060);
INSERT IGNORE INTO hospital_inventory (hospital_id, total_beds, available_beds, lat, lng) VALUES (3, 100, 45, 40.730610, -73.935242);
