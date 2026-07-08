import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { MapPin, AlertTriangle, Clock, Navigation, CheckCircle2, History } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

const UserPortal = () => {
  const [emergencyType, setEmergencyType] = useState('Medical');
  const [status, setStatus] = useState('idle'); // idle, requesting, assigned, resolved
  const [driverInfo, setDriverInfo] = useState(null);
  const [nearestHospitals, setNearestHospitals] = useState([]);
  const [location, setLocation] = useState({ lat: 40.7128, lng: -74.006 });
  const [emergencyId, setEmergencyId] = useState(null);
  const [driverLocation, setDriverLocation] = useState(null);
  const [emergencyImage, setEmergencyImage] = useState(null);
  const [emergencyImagePreview, setEmergencyImagePreview] = useState(null);
  const [pastTrips, setPastTrips] = useState([]);
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const token = localStorage.getItem('token');

  const fetchTrips = async () => {
    try {
      const res = await axios.get(`${API}/api/user/trips`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPastTrips(res.data);
    } catch (err) {
      console.error('Failed to fetch user trips:', err);
    }
  };

  useEffect(() => {
    // Attempt to get real location
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => console.log('Using default location')
      );
    }

    socket.connect();
    fetchTrips();

    return () => {
      socket.disconnect();
    };
  }, []);

  // Listen for driver tracking once assigned
  useEffect(() => {
    if (driverInfo?.driver_id) {
      const handler = (data) => {
        setDriverLocation(data);
      };
      socket.on(`tracking_driver_${driverInfo.driver_id}`, handler);
      return () => socket.off(`tracking_driver_${driverInfo.driver_id}`, handler);
    }
  }, [driverInfo]);

  const handleRequest = async (e) => {
    e.preventDefault();
    setStatus('requesting');

    try {
      const res = await axios.post(`${API}/api/emergencies`, {
        type: emergencyType,
        lat: location.lat,
        lng: location.lng,
        image_data: emergencyImage
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      const data = res.data;
      setEmergencyId(data.emergencyId);
      setNearestHospitals(data.nearestHospitals || []);
      
      if (data.driver_id) {
        setStatus('assigned');
        setDriverInfo({ driver_id: data.driver_id });
      } else {
        setStatus('assigned');
        setDriverInfo(null);
      }
      fetchTrips(); // Refresh history
    } catch (err) {
      console.error(err);
      setStatus('idle');
      alert('Failed to request emergency. Please try again.');
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div className="grid-2">
        <div className="glass-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
            <AlertTriangle color="#ef4444" size={32} />
            <h2>Request Emergency</h2>
          </div>
          
          {status === 'idle' && (
            <form onSubmit={handleRequest}>
              <div className="input-group">
                <label>Emergency Type</label>
                <select 
                  className="input-field" 
                  value={emergencyType} 
                  onChange={(e) => setEmergencyType(e.target.value)}
                >
                  <option value="Medical">Medical (Cardiac, Trauma, etc.)</option>
                  <option value="Fire">Fire / Rescue</option>
                  <option value="Police">Police / Security</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              
              <div className="input-group">
                <label>Your Location</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input type="text" className="input-field" value={`${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}`} readOnly />
                  <button type="button" className="btn btn-outline" style={{ padding: '0 15px' }} title="Refresh Location"
                    onClick={() => {
                      if (navigator.geolocation) {
                        navigator.geolocation.getCurrentPosition(
                          (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude })
                        );
                      }
                    }}>
                    <MapPin size={20} />
                  </button>
                </div>
              </div>

              <div className="input-group">
                <label>Upload Emergency Image</label>
                <input
                  type="file"
                  accept="image/*"
                  className="input-field"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = async () => {
                      const dataUrl = reader.result;
                      // preview immediately
                      setEmergencyImagePreview(dataUrl);
                      try {
                        const res = await axios.post(`${API}/api/uploads/temp-image`, { image_data: dataUrl }, {
                          headers: { Authorization: `Bearer ${token}` }
                        });
                        setEmergencyImage(res.data.url);
                      } catch (err) {
                        console.error('Image upload failed', err);
                        alert('Image upload failed. Please try again.');
                        setEmergencyImage(null);
                        setEmergencyImagePreview(null);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
                {emergencyImagePreview && (
                  <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <img src={emergencyImagePreview} alt="Emergency preview" style={{ width: '100%', maxHeight: '220px', objectFit: 'cover', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)' }} />
                    <button type="button" className="btn btn-outline" style={{ width: 'fit-content' }} onClick={() => { setEmergencyImage(null); setEmergencyImagePreview(null); }}>
                      Remove Image
                    </button>
                  </div>
                )}
              </div>
              
              <button type="submit" className="btn btn-primary sos-btn" style={{ width: '100%', marginTop: '20px', padding: '16px', fontSize: '1.2rem' }}>
                SEND SOS
              </button>
            </form>
          )}

          {status === 'requesting' && (
            <div style={{ textAlign: 'center', padding: '40px 0' }}>
              <div className="spinner"></div>
              <h3 style={{ marginTop: '20px' }}>Dispatching nearest unit...</h3>
              <p>Please stay calm. Help is on the way.</p>
            </div>
          )}

          {status === 'assigned' && (
            <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid var(--success)', padding: '20px', borderRadius: '12px' }}>
              <h3 style={{ color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={24} />
                <span className="badge badge-success">Emergency Active</span>
              </h3>
              
              {driverInfo ? (
                <p style={{ marginTop: '10px' }}>
                  Driver <strong>#{driverInfo.driver_id}</strong> has been assigned to your emergency.
                </p>
              ) : (
                <p style={{ marginTop: '10px', color: 'var(--warning)' }}>
                  No drivers available at the moment. Hospitals have been notified.
                </p>
              )}
              
              {nearestHospitals.length > 0 && (
                <div style={{ marginTop: '15px' }}>
                  <p style={{ fontWeight: '600', color: 'var(--text-primary)', marginBottom: '8px' }}>Nearest hospitals notified:</p>
                  {nearestHospitals.map((h, i) => (
                    <div key={i} style={{ padding: '8px 12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', marginBottom: '6px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>Hospital #{h.hospital_id}</span>
                      <span style={{ color: 'var(--info)' }}>{h.distance.toFixed(1)} km</span>
                    </div>
                  ))}
                </div>
              )}
              
              <button onClick={() => setStatus('idle')} className="btn btn-outline" style={{ width: '100%', marginTop: '20px' }}>
                Close
              </button>
            </div>
          )}
        </div>

        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Navigation color="#3b82f6" />
            Live Tracking
          </h2>
          <div className="map-placeholder" style={{ flex: 1, minHeight: '300px' }}>
            {status === 'assigned' ? (
               <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                 <div className="pulse-dot"></div>
                 <span style={{ marginTop: '15px', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                   {driverLocation ? `Driver at ${driverLocation.lat?.toFixed(4)}, ${driverLocation.lng?.toFixed(4)}` : 'Tracking Active - Waiting for driver location'}
                 </span>
               </div>
            ) : (
              <p style={{ color: 'var(--text-secondary)' }}>Map will appear here when an emergency is active.</p>
            )}
          </div>
        </div>
      </div>

      {/* History Section */}
      <div className="glass-panel">
        <h2 style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <History size={24} /> My Past Requests
        </h2>
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Emergency ID</th>
                <th>Type</th>
                <th>Driver</th>
                <th>Hospital</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {pastTrips.map((trip, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: '600' }}>#{trip.id}</td>
                  <td>{trip.type}</td>
                  <td>{trip.driver_name || 'N/A'}</td>
                  <td>{trip.hospital_name || 'N/A'}</td>
                  <td>
                    <span className={`badge badge-${trip.status === 'resolved' ? 'success' : trip.status === 'assigned' ? 'warning' : 'info'}`}>
                      {trip.status}
                    </span>
                  </td>
                  <td style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    {new Date(trip.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}
              {pastTrips.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No past requests found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default UserPortal;
