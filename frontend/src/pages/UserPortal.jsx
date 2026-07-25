import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { MapPin, AlertTriangle, Clock, Navigation, CheckCircle2, History, Camera } from 'lucide-react';
import LiveMap from '../components/LiveMap';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

function calculateDistance(lat1, lon1, lat2, lon2) {
    if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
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

const UserPortal = () => {
  const [emergencyType, setEmergencyType] = useState('Medical');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('idle'); // idle, requesting, assigned, resolved
  const [driverInfo, setDriverInfo] = useState(null);
  const [nearestHospitals, setNearestHospitals] = useState([]);
  const [location, setLocation] = useState({ lat: 13.0827, lng: 80.2707 });
  const [locationInput, setLocationInput] = useState(`${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`);

  useEffect(() => {
    setLocationInput(`${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`);
  }, [location]);

  const [emergencyId, setEmergencyId] = useState(null);
  const [dispatchStatus, setDispatchStatus] = useState('Searching for Driver');
  const [driverLocation, setDriverLocation] = useState(null);
  const [emergencyImage, setEmergencyImage] = useState(null);
  const [emergencyImagePreview, setEmergencyImagePreview] = useState(null);
  const [pastTrips, setPastTrips] = useState([]);
  
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const token = localStorage.getItem('token');
  const [phoneNumber, setPhoneNumber] = useState(user.phone_number || '');

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const startCamera = async () => {
    try {
      setIsCameraActive(true);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error('Failed to access camera:', err);
      alert('Could not access your camera. Please ensure camera permissions are allowed.');
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const capturePhoto = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    
    // Set canvas dimensions to match video stream
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    
    const context = canvas.getContext('2d');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    const dataUrl = canvas.toDataURL('image/jpeg');
    setEmergencyImagePreview(dataUrl);
    stopCamera();
    
    // Upload image to server
    setIsUploadingImage(true);
    try {
      const res = await axios.post(`${API}/api/uploads/temp-image`, { image_data: dataUrl }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setEmergencyImage(res.data.url);
    } catch (err) {
      console.error('Image upload failed:', err);
      alert('Failed to upload the captured image. Please try retaking it.');
      setEmergencyImage(null);
      setEmergencyImagePreview(null);
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Clean up camera on component unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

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

  // Listen for emergency updates (e.g. accepted, completed, admitted)
  useEffect(() => {
    if (emergencyId) {
      const handler = (data) => {
        if (data.dispatch_status) {
          setDispatchStatus(data.dispatch_status);
        }
        if (data.hospital_id) {
          setNearestHospitals([{
            hospital_id: data.hospital_id,
            lat: data.hospital_lat,
            lng: data.hospital_lng,
            address: data.hospital_address || 'Assigned ER Destination',
            distance: data.hospital_lat ? calculateDistance(location.lat, location.lng, data.hospital_lat, data.hospital_lng) : 0
          }]);
        } else {
          setNearestHospitals([]);
        }
        if (data.status === 'completed' || data.status === 'resolved' || data.status === 'admitted') {
          setStatus('resolved');
        } else if (data.status === 'assigned' || data.status === 'accepted' || data.status === 'en_route' || data.status === 'reached_scene' || data.status === 'picked_up' || data.status === 'reached_hospital') {
          setStatus('assigned');
          if (data.driver_id) {
            setDriverInfo({ driver_id: data.driver_id });
          } else {
            setDriverInfo(null);
          }
        }
        fetchTrips(); // Refresh history table
      };
      socket.on(`emergency_${emergencyId}_update`, handler);
      return () => socket.off(`emergency_${emergencyId}_update`, handler);
    }
  }, [emergencyId, location]);

  const handleRequest = async (e) => {
    e.preventDefault();
    setStatus('requesting');

    const submitRequest = async (currentLoc) => {
      try {
        const res = await axios.post(`${API}/api/emergencies`, {
          type: emergencyType,
          description,
          phone_number: phoneNumber,
          lat: currentLoc.lat,
          lng: currentLoc.lng,
          image_data: emergencyImage
        }, {
          headers: { Authorization: `Bearer ${token}` }
        });

        const data = res.data;
        setEmergencyId(data.emergencyId);
        setNearestHospitals([]);
        setDispatchStatus(data.dispatch_status || 'Searching for Driver');
        
        if (data.driver_id) {
          setStatus('assigned');
          setDriverInfo({ driver_id: data.driver_id });
        } else {
          setStatus('requesting');
          setDriverInfo(null);
        }
        fetchTrips(); // Refresh history
      } catch (err) {
        console.error(err);
        setStatus('idle');
        alert('Failed to request emergency. Please try again.');
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const freshLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setLocation(freshLoc);
          submitRequest(freshLoc);
        },
        (error) => {
          console.warn('Failed to get fresh coordinates on request, using default/cached:', error);
          submitRequest(location);
        },
        { enableHighAccuracy: true, timeout: 5000 }
      );
    } else {
      submitRequest(location);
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
            <form onSubmit={handleRequest} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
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
                <label>Emergency Description</label>
                <textarea 
                  className="input-field" 
                  placeholder="Describe the situation (e.g. car crash with two victims, unconscious adult)..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  style={{ minHeight: '80px', resize: 'vertical' }}
                  required
                />
              </div>

              <div className="input-group">
                <label>Contact Phone Number</label>
                <input 
                  type="tel" 
                  className="input-field" 
                  placeholder="e.g. +1 555-0199" 
                  value={phoneNumber} 
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  required
                />
              </div>
              
              <div className="input-group">
                <label>Your Location</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input 
                    type="text" 
                    className="input-field" 
                    value={locationInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLocationInput(val);
                      const parts = val.split(',');
                      if (parts.length === 2) {
                        const lat = parseFloat(parts[0].trim());
                        const lng = parseFloat(parts[1].trim());
                        if (!isNaN(lat) && !isNaN(lng)) {
                          setLocation({ lat, lng });
                        }
                      }
                    }} 
                    placeholder="Latitude, Longitude"
                  />
                  <button type="button" className="btn btn-outline" style={{ padding: '0 15px' }} title="Refresh Location"
                    onClick={() => {
                      if (navigator.geolocation) {
                        navigator.geolocation.getCurrentPosition(
                          (pos) => {
                            setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                            alert('Location fetched successfully!');
                          },
                          (err) => {
                            console.error(err);
                            alert(`Failed to fetch location automatically: ${err.message}. You can type coordinates manually in the input box.`);
                          },
                          { enableHighAccuracy: true, timeout: 5000 }
                        );
                      } else {
                        alert('Geolocation is not supported by your browser. Please type coordinates manually.');
                      }
                    }}>
                    <MapPin size={20} />
                  </button>
                </div>
              </div>

              <div className="input-group" style={{ marginBottom: '20px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  <Camera size={16} /> Live Emergency Photo (Required)
                </label>
                
                {isCameraActive ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '15px', alignItems: 'center' }}>
                    <video ref={videoRef} autoPlay playsInline style={{ width: '100%', maxHeight: '300px', borderRadius: '8px', objectFit: 'cover', background: '#000' }}></video>
                    <canvas ref={canvasRef} style={{ display: 'none' }}></canvas>
                    <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                      <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={capturePhoto}>
                        Capture Photo
                      </button>
                      <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={stopCamera}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {emergencyImagePreview ? (
                      <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '15px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
                        <img src={emergencyImagePreview} alt="Captured emergency scene" style={{ width: '100%', maxHeight: '300px', objectFit: 'cover', borderRadius: '8px' }} />
                        {isUploadingImage ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-secondary)' }}>
                            <div className="spinner" style={{ width: '16px', height: '16px', borderWidth: '2px' }}></div>
                            <span>Uploading live image...</span>
                          </div>
                        ) : (
                          <button type="button" className="btn btn-outline" style={{ width: '100%' }} onClick={startCamera}>
                            🔄 Retake Live Photo
                          </button>
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: 'rgba(255,255,255,0.02)', border: '1px dotted var(--border-color)', borderRadius: '12px', padding: '30px', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
                        <Camera size={36} color="var(--text-secondary)" style={{ marginBottom: '8px' }} />
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>No emergency photo captured yet.</p>
                        <p style={{ color: 'var(--accent-primary)', fontSize: '0.8rem', margin: '4px 0 12px 0', fontWeight: 'bold' }}>⚠️ Capture a live camera photo of the scene to request assistance.</p>
                        <button type="button" className="btn btn-primary" onClick={startCamera}>
                          📷 Open Camera
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              
              <button 
                type="submit" 
                className="btn btn-primary sos-btn" 
                style={{ width: '100%', marginTop: '10px', padding: '16px', fontSize: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}
                disabled={!emergencyImage || isUploadingImage}
              >
                {isUploadingImage ? 'Uploading Image...' : 'SEND SOS'}
              </button>
            </form>
          )}

          {status === 'requesting' && (
            <div style={{ textAlign: 'center', padding: '40px 0' }}>
              <div className="spinner" style={{ margin: '0 auto' }}></div>
              <h3 style={{ marginTop: '20px', color: 'var(--warning)' }}>{dispatchStatus}</h3>
              <p>Please stay calm. The system is auto-assigning response units.</p>
            </div>
          )}

          {status === 'assigned' && (
            <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid var(--success)', padding: '20px', borderRadius: '12px' }}>
              <h3 style={{ color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <CheckCircle2 size={24} />
                <span className="badge badge-success">Emergency Active</span>
                <span className="badge badge-info">{dispatchStatus}</span>
              </h3>
              
              {driverInfo ? (
                <p style={{ marginTop: '10px' }}>
                  Driver <strong>#{driverInfo.driver_id}</strong> has been assigned to your emergency.
                </p>
              ) : (
                <p style={{ marginTop: '10px' }}>
                  An ambulance has been dispatched to your location.
                </p>
              )}
              
              {nearestHospitals.length > 0 && (
                <div style={{ marginTop: '15px' }}>
                  <p style={{ fontWeight: '600', color: 'var(--text-primary)', marginBottom: '8px' }}>Assigned Hospital Destination:</p>
                  <div style={{ padding: '12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontWeight: '600', display: 'flex', justifyContent: 'space-between' }}>
                      <span>Hospital #{nearestHospitals[0].hospital_id}</span>
                      <span style={{ color: 'var(--info)' }}>{nearestHospitals[0].distance.toFixed(1)} km away</span>
                    </div>
                    {nearestHospitals[0].address && (
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>{nearestHospitals[0].address}</p>
                    )}
                  </div>
                </div>
              )}
              
              <button onClick={() => {
                setStatus('idle');
                setDriverLocation(null);
                setDriverInfo(null);
                setEmergencyId(null);
                setDescription('');
                setEmergencyImage(null);
                setEmergencyImagePreview(null);
              }} className="btn btn-outline" style={{ width: '100%', marginTop: '20px' }}>
                Close
              </button>
            </div>
          )}

          {status === 'resolved' && (
            <div style={{ background: 'rgba(59, 130, 246, 0.1)', border: '1px solid var(--info)', padding: '25px', borderRadius: '12px', textAlign: 'center' }}>
              <CheckCircle2 color="var(--info)" size={48} style={{ margin: '0 auto 15px auto' }} />
              <h3 style={{ color: 'var(--info)' }}>Emergency Resolved</h3>
              <p style={{ marginTop: '8px' }}>Your request has been resolved, and the patient was successfully admitted/discharged.</p>
              <button onClick={() => {
                setStatus('idle');
                setDriverLocation(null);
                setDriverInfo(null);
                setEmergencyId(null);
                setDescription('');
                setEmergencyImage(null);
                setEmergencyImagePreview(null);
              }} className="btn btn-outline" style={{ width: '100%', marginTop: '20px' }}>
                Done
              </button>
            </div>
          )}
        </div>

        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Navigation color="#3b82f6" />
            Live Tracking
          </h2>
          <div className="map-placeholder" style={{ flex: 1, minHeight: '350px', position: 'relative', display: 'block', padding: 0 }}>
            <LiveMap 
              userLocation={location} 
              driverLocation={driverLocation} 
              hospitalLocation={nearestHospitals.length > 0 ? { lat: Number(nearestHospitals[0].lat), lng: Number(nearestHospitals[0].lng) } : null}
              status={status === 'assigned' ? 'assigned' : 'idle'} 
              workflowStatus={driverLocation?.status}
            />
            {status === 'assigned' && !driverLocation && (
              <div style={{ 
                position: 'absolute', 
                bottom: '15px', 
                left: '50%', 
                transform: 'translateX(-50%)', 
                background: 'rgba(26, 29, 36, 0.95)', 
                backdropFilter: 'blur(8px)',
                padding: '8px 16px', 
                borderRadius: '20px', 
                border: '1px solid var(--border-color)',
                zIndex: 1000, 
                display: 'flex', 
                alignItems: 'center', 
                gap: '10px' 
              }}>
                <div className="pulse-dot" style={{ width: '8px', height: '8px' }}></div>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                  Waiting for driver location...
                </span>
              </div>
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
                <th>Description</th>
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
                  <td style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {trip.description || 'N/A'}
                  </td>
                  <td>{trip.driver_name || 'N/A'}</td>
                  <td>{trip.hospital_name || 'N/A'}</td>
                  <td>
                    <span className={`badge badge-${trip.status === 'resolved' || trip.status === 'completed' || trip.status === 'admitted' ? 'success' : 'warning'}`}>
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
                  <td colSpan="7" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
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
