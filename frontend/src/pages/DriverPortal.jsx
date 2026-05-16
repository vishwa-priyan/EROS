import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { Power, MapPin, CheckCircle, Navigation } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

const DriverPortal = () => {
  const [driverStatus, setDriverStatus] = useState('offline'); // offline, available, on_duty
  const [activeDispatch, setActiveDispatch] = useState(null);
  const [pastTrips, setPastTrips] = useState([]);
  const [location, setLocation] = useState({ lat: 40.7128, lng: -74.006 });
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const token = localStorage.getItem('token');

  // Fetch past trips
  const fetchTrips = async () => {
    try {
      const res = await axios.get(`${API}/api/driver/trips`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPastTrips(res.data);
    } catch (err) {
      console.error('Failed to fetch trips:', err);
    }
  };

  // Fetch active emergency
  const fetchActiveEmergency = async () => {
    try {
      const res = await axios.get(`${API}/api/driver/active-emergency`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data) {
        setActiveDispatch(res.data);
        setDriverStatus('on_duty');
      }
    } catch (err) {
      console.error('Failed to fetch active emergency:', err);
    }
  };

  useEffect(() => {
    // Get real location
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => console.log('Using default location')
      );
    }

    socket.connect();
    fetchTrips();
    fetchActiveEmergency();

    // Listen for new emergency assignments
    const handler = (data) => {
      setActiveDispatch(data);
      setDriverStatus('on_duty');
    };
    socket.on(`driver_${user.id}_new_emergency`, handler);

    // Listen for hospital updates (when a hospital admits the patient)
    const hospitalHandler = (data) => {
      setActiveDispatch(prev => prev ? { ...prev, ...data } : null);
    };
    socket.on(`driver_${user.id}_hospital_update`, hospitalHandler);

    return () => {
      socket.off(`driver_${user.id}_new_emergency`, handler);
      socket.off(`driver_${user.id}_hospital_update`, hospitalHandler);
      socket.disconnect();
    };
  }, []);

  const updateStatus = async (newStatus) => {
    try {
      await axios.post(`${API}/api/driver/status`, {
        status: newStatus,
        lat: location.lat,
        lng: location.lng,
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDriverStatus(newStatus);
    } catch (err) {
      console.error('Failed to update status:', err);
    }
  };

  const handleToggleStatus = () => {
    if (driverStatus === 'offline') {
      updateStatus('available');
    } else if (driverStatus === 'available') {
      updateStatus('offline');
    }
  };

  const handleUpdateEmergencyStatus = async (status) => {
    try {
      await axios.post(`${API}/api/driver/emergency/${activeDispatch.id}/status`, { status }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (status === 'dropped_off') {
        setActiveDispatch(null);
        await updateStatus('available');
        fetchTrips();
      } else {
        setActiveDispatch({ ...activeDispatch, status });
      }
    } catch (err) {
      console.error('Failed to update emergency status:', err);
    }
  };

  const refreshLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => console.log('Failed to fetch location')
      );
    }
  };

  // Send location updates periodically
  useEffect(() => {
    if (driverStatus === 'on_duty' || driverStatus === 'available') {
      const interval = setInterval(() => {
        socket.emit('driver_location_update', {
          driver_id: user.id,
          lat: location.lat,
          lng: location.lng,
        });
      }, 5000);
      return () => clearInterval(interval);
    }
  }, [driverStatus, location]);

  return (
    <div className="animate-fade-in grid-2">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* Status Card */}
        <div className="glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>Driver Dashboard</h2>
            <span className={`badge badge-${driverStatus === 'available' ? 'success' : driverStatus === 'on_duty' ? 'warning' : 'danger'}`}>
              {driverStatus.replace('_', ' ').toUpperCase()}
            </span>
          </div>
          <p style={{ margin: '10px 0', fontSize: '0.9rem' }}>
            Welcome, <strong>{user.name}</strong> — ID #{user.id}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '5px' }}>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
              <MapPin size={14} style={{ verticalAlign: 'middle' }} /> {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
            </p>
            <button className="btn btn-outline" style={{ padding: '2px 8px', fontSize: '0.7rem' }} onClick={refreshLocation}>
              Update GPS
            </button>
          </div>
          
          <div style={{ marginTop: '24px', display: 'flex', gap: '15px' }}>
            <button 
              className={`btn ${driverStatus !== 'offline' ? 'btn-outline' : 'btn-primary'}`} 
              onClick={handleToggleStatus}
              disabled={driverStatus === 'on_duty'}
              style={{ flex: 1, padding: '15px' }}
            >
              <Power size={20} />
              {driverStatus === 'offline' ? 'Go Online' : 'Go Offline'}
            </button>
          </div>
        </div>

        {/* Active Dispatch */}
        {activeDispatch ? (
          <div className="glass-panel" style={{ border: '1px solid var(--warning)', position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', top: 0, left: 0, width: '4px', height: '100%', background: 'var(--warning)' }}></div>
            <h3 style={{ color: 'var(--warning)' }}>🚨 {activeDispatch.status === 'assigned' ? 'New Emergency Assigned!' : 'Emergency in Progress'}</h3>
            <div style={{ marginTop: '15px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <p><strong>Emergency ID:</strong> #{activeDispatch.id}</p>
              <p><strong>Type:</strong> {activeDispatch.type}</p>
              <p><strong>Patient Location:</strong> {activeDispatch.lat ? Number(activeDispatch.lat).toFixed(4) : 'N/A'}, {activeDispatch.lng ? Number(activeDispatch.lng).toFixed(4) : 'N/A'}</p>
              {activeDispatch.hospital_lat && (
                <p><strong>Hospital Location:</strong> {Number(activeDispatch.hospital_lat).toFixed(4)}, {Number(activeDispatch.hospital_lng).toFixed(4)}</p>
              )}
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
              {activeDispatch.status === 'assigned' ? (
                <button className="btn btn-primary" style={{ flex: 1, background: 'var(--success)' }} onClick={() => handleUpdateEmergencyStatus('picked_up')}>
                  <CheckCircle size={20} /> Pick Up Patient
                </button>
              ) : (
                <button className="btn btn-primary" style={{ flex: 1, background: 'var(--success)' }} onClick={() => handleUpdateEmergencyStatus('dropped_off')}>
                  <CheckCircle size={20} /> Drop at Hospital
                </button>
              )}
              <button className="btn btn-outline" style={{ flex: 1 }}>
                <Navigation size={20} /> Navigate
              </button>
            </div>
          </div>
        ) : (
          <div className="glass-panel" style={{ opacity: 0.6, textAlign: 'center', padding: '40px 20px' }}>
            {driverStatus === 'available' ? (
              <>
                <div className="spinner" style={{ margin: '0 auto 15px auto' }}></div>
                <p>Online & waiting for dispatch...</p>
              </>
            ) : (
              <p>Go online to start receiving emergency dispatches.</p>
            )}
          </div>
        )}
      </div>

      {/* History */}
      <div className="glass-panel">
        <h2>Past Trips</h2>
        <div style={{ marginTop: '20px', display: 'flex', flexDirection: 'column', gap: '15px', maxHeight: '500px', overflowY: 'auto' }}>
          {pastTrips.length === 0 && (
            <p style={{ textAlign: 'center', padding: '30px', color: 'var(--text-secondary)' }}>No past trips yet.</p>
          )}
          {pastTrips.map((trip, i) => (
            <div key={i} style={{ background: 'rgba(255,255,255,0.05)', padding: '15px', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>Emergency #{trip.id}</strong> — {trip.type}
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {new Date(trip.created_at).toLocaleString()}
                </div>
              </div>
              <span className={`badge badge-${trip.status === 'resolved' ? 'success' : trip.status === 'assigned' ? 'warning' : 'info'}`}>
                {trip.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DriverPortal;
