import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { Power, MapPin, CheckCircle, Navigation, Phone, ShieldAlert, Award, Maximize, X } from 'lucide-react';
import LiveMap from '../components/LiveMap';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

const DriverPortal = () => {
  const [driverStatus, setDriverStatus] = useState('offline'); // offline, available, on_duty
  const [activeDispatch, setActiveDispatch] = useState(null);
  const [pastTrips, setPastTrips] = useState([]);
  const [location, setLocation] = useState({ lat: 13.0827, lng: 80.2707 });
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [routeInfo, setRouteInfo] = useState(null);
  const [showDispatchAlert, setShowDispatchAlert] = useState(false);
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const token = localStorage.getItem('token');

  const handleRouteUpdate = (routeData) => {
    setRouteInfo(routeData);
    if (activeDispatch) {
      socket.emit('driver_route_update', {
        emergency_id: activeDispatch.id,
        driver_id: user.id,
        distance: routeData.distance,
        duration: routeData.duration,
        destinationName: routeData.destinationName
      });
    }
  };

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

  // Fetch active emergency on load
  const fetchActiveEmergency = async () => {
    try {
      const res = await axios.get(`${API}/api/driver/active-emergency`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data) {
        setActiveDispatch(res.data);
        if (res.data.status === 'assigned') {
          // If assigned but not accepted yet, show Accept/Reject alert
          setShowDispatchAlert(true);
          setDriverStatus('available');
        } else {
          setDriverStatus('on_duty');
        }
      }
    } catch (err) {
      console.error('Failed to fetch active emergency:', err);
    }
  };

  useEffect(() => {
    // Get real driver location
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
      setShowDispatchAlert(true);
    };
    socket.on(`driver_${user.id}_new_emergency`, handler);

    // Listen for hospital updates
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
    const submitStatus = async (currentLoc) => {
      try {
        await axios.post(`${API}/api/driver/status`, {
          status: newStatus,
          lat: currentLoc.lat,
          lng: currentLoc.lng,
        }, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setDriverStatus(newStatus);
      } catch (err) {
        console.error('Failed to update status:', err);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const freshLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setLocation(freshLoc);
          submitStatus(freshLoc);
        },
        (error) => {
          console.warn('Failed to get fresh coordinates on status update, using cached/default:', error);
          submitStatus(location);
        },
        { enableHighAccuracy: true, timeout: 5000 }
      );
    } else {
      submitStatus(location);
    }
  };

  const handleToggleStatus = () => {
    if (driverStatus === 'offline') {
      updateStatus('available');
    } else {
      updateStatus('offline');
    }
  };

  const handleAccept = async () => {
    try {
      await axios.post(`${API}/api/driver/emergency/${activeDispatch.id}/accept`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDriverStatus('on_duty');
      setShowDispatchAlert(false);
      // Fetch active dispatch to get full populated fields (including phone numbers)
      fetchActiveEmergency();
    } catch (err) {
      console.error('Failed to accept emergency:', err);
    }
  };

  const handleReject = async () => {
    try {
      await axios.post(`${API}/api/driver/emergency/${activeDispatch.id}/reject`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setActiveDispatch(null);
      setShowDispatchAlert(false);
      setDriverStatus('available');
    } catch (err) {
      console.error('Failed to reject emergency:', err);
    }
  };

  const handleUpdateWorkflowStatus = async (status) => {
    try {
      await axios.post(`${API}/api/driver/emergency/${activeDispatch.id}/status`, { status }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (status === 'completed') {
        setActiveDispatch(null);
        setDriverStatus('available');
        fetchTrips();
      } else {
        setActiveDispatch(prev => prev ? { ...prev, status } : null);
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

  // Send location updates dynamically using watchPosition
  useEffect(() => {
    let watchId = null;
    if (driverStatus === 'on_duty' || driverStatus === 'available') {
      if (navigator.geolocation) {
        watchId = navigator.geolocation.watchPosition(
          (pos) => {
            const freshLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            setLocation(freshLoc);
            socket.emit('driver_location_update', {
              driver_id: user.id,
              lat: freshLoc.lat,
              lng: freshLoc.lng,
              status: activeDispatch?.status || 'available'
            });
          },
          (err) => console.error("Error watching location:", err),
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
        );
      }
    }
    return () => {
      if (watchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [driverStatus, activeDispatch]);

  // Determine active route targets for Leaflet Map
  const mapUserLocation = activeDispatch 
    ? (['picked_up', 'reached_hospital'].includes(activeDispatch.status)
        ? (activeDispatch.hospital_lat ? { lat: Number(activeDispatch.hospital_lat), lng: Number(activeDispatch.hospital_lng) } : { lat: Number(activeDispatch.lat), lng: Number(activeDispatch.lng) })
        : { lat: Number(activeDispatch.lat), lng: Number(activeDispatch.lng) })
    : null;

  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    if (!lat1 || !lon1 || !lat2 || !lon2) return null;
    const R = 6371; // km
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return (R * c).toFixed(2);
  };

  return (
    <div className="animate-fade-in grid-2" style={{ gap: '24px' }}>
      
      {/* Dispatch Alert Modal overlay */}
      {showDispatchAlert && activeDispatch && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000, padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', border: '2px solid var(--warning)', textAlign: 'left', animation: 'scaleUp 0.3s ease' }}>
            <h3 style={{ color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
              <ShieldAlert size={28} /> EMERGENCY ASSIGNMENT!
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
              <p><strong>Emergency ID:</strong> #{activeDispatch.id}</p>
              <p><strong>Type:</strong> <span className="badge badge-danger">{activeDispatch.type}</span></p>
              <p><strong>Description:</strong> {activeDispatch.description || 'No description provided.'}</p>
              <p><strong>Contact:</strong> {activeDispatch.phone_number || 'N/A'}</p>
              {activeDispatch.emergency_image && (
                <div style={{ marginTop: '5px' }}>
                  <p style={{ marginBottom: '5px' }}><strong>Accident Scene Attachment:</strong></p>
                  <img src={activeDispatch.emergency_image} alt="Accident scene" style={{ width: '100%', maxHeight: '180px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '15px' }}>
              <button className="btn btn-primary" onClick={handleAccept} style={{ flex: 1, padding: '12px', background: 'var(--success)' }}>
                Accept Dispatch
              </button>
              <button className="btn btn-outline" onClick={handleReject} style={{ flex: 1, padding: '12px', color: 'var(--accent-primary)', borderColor: 'var(--accent-primary)' }}>
                Reject Dispatch
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        
        {/* Status Card */}
        <div className="glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>Driver Dashboard</h2>
            <span className={`badge badge-${driverStatus === 'available' ? 'success' : driverStatus === 'on_duty' ? 'warning' : 'danger'}`}>
              {driverStatus === 'available' ? 'ON DUTY (AVAILABLE)' : driverStatus === 'on_duty' ? 'ON ACTIVE DUTY' : 'OFF DUTY'}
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
          
          <div style={{ marginTop: '24px', display: 'flex', gap: '15px', flexDirection: 'column' }}>
            <p style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-secondary)', margin: '0 0 5px 0' }}>Work Shift Status:</p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button 
                className={`btn ${driverStatus === 'available' ? 'btn-primary' : 'btn-outline'}`} 
                onClick={() => updateStatus('available')}
                disabled={driverStatus === 'on_duty'}
                style={{ 
                  flex: 1, 
                  padding: '12px',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: '8px',
                  borderColor: driverStatus === 'available' ? 'var(--success)' : 'var(--border-color)',
                  background: driverStatus === 'available' ? 'rgba(16, 185, 129, 0.15)' : 'transparent',
                  color: driverStatus === 'available' ? 'var(--success)' : 'var(--text-secondary)'
                }}
              >
                Go ON DUTY
              </button>
              <button 
                className={`btn ${driverStatus === 'offline' ? 'btn-primary' : 'btn-outline'}`} 
                onClick={() => updateStatus('offline')}
                disabled={driverStatus === 'on_duty'}
                style={{ 
                  flex: 1, 
                  padding: '12px',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: '8px',
                  borderColor: driverStatus === 'offline' ? 'var(--accent-primary)' : 'var(--border-color)',
                  background: driverStatus === 'offline' ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
                  color: driverStatus === 'offline' ? 'var(--accent-primary)' : 'var(--text-secondary)'
                }}
              >
                Go OFF DUTY
              </button>
            </div>
            {driverStatus === 'on_duty' && (
              <p style={{ fontSize: '0.8rem', color: 'var(--warning)', marginTop: '5px', textAlign: 'center' }}>
                Cannot change shift availability while on an active emergency dispatch.
              </p>
            )}
          </div>
        </div>

        {/* Active Emergency Step-by-Step Workflow */}
        {activeDispatch && !showDispatchAlert ? (
          <div className="glass-panel" style={{ border: '1px solid var(--warning)', position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', top: 0, left: 0, width: '4px', height: '100%', background: 'var(--warning)' }}></div>
            <h3 style={{ color: 'var(--warning)', marginBottom: '15px' }}>🚨 Active Dispatch</h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.9rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '15px', marginBottom: '15px' }}>
              <p><strong>Emergency ID:</strong> #{activeDispatch.id}</p>
              <p><strong>Type:</strong> <span className="badge badge-danger">{activeDispatch.type}</span></p>
              <p><strong>Patient Name:</strong> {activeDispatch.user_name || `User #${activeDispatch.user_id}`}</p>
              <p><strong>Description:</strong> {activeDispatch.description || 'No description provided.'}</p>
              {activeDispatch.phone_number && (
                <p>
                  <strong>Call Patient:</strong>{' '}
                  <a href={`tel:${activeDispatch.phone_number}`} style={{ color: 'var(--info)', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none', fontWeight: '500' }}>
                    <Phone size={14} /> {activeDispatch.phone_number}
                  </a>
                </p>
              )}
              {activeDispatch.hospital_phone && (
                <p>
                  <strong>Call ER Destination:</strong>{' '}
                  <a href={`tel:${activeDispatch.hospital_phone}`} style={{ color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none', fontWeight: '500' }}>
                    <Phone size={14} /> {activeDispatch.hospital_phone}
                  </a>
                </p>
              )}
            </div>

            {/* Workflow state progress indicators */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Current Status:{' '}
                <span className="badge badge-warning" style={{ textTransform: 'uppercase' }}>
                  {activeDispatch.status.replace('_', ' ')}
                </span>
              </p>
              
              {activeDispatch.status === 'accepted' && (
                <button className="btn btn-primary" onClick={() => handleUpdateWorkflowStatus('en_route')} style={{ background: 'var(--info)', width: '100%' }}>
                  <Navigation size={18} /> Start Journey (En Route)
                </button>
              )}

              {activeDispatch.status === 'en_route' && (
                <button className="btn btn-primary" onClick={() => handleUpdateWorkflowStatus('reached_scene')} style={{ background: 'var(--warning)', width: '100%' }}>
                  <MapPin size={18} /> Arrived at Scene
                </button>
              )}

              {activeDispatch.status === 'reached_scene' && (
                <button className="btn btn-primary" onClick={() => handleUpdateWorkflowStatus('picked_up')} style={{ background: 'var(--success)', width: '100%' }}>
                  <CheckCircle size={18} /> Patient Picked Up
                </button>
              )}

              {activeDispatch.status === 'picked_up' && (
                <button className="btn btn-primary" onClick={() => handleUpdateWorkflowStatus('reached_hospital')} style={{ background: 'var(--info)', width: '100%' }}>
                  <Navigation size={18} /> Arrived at Hospital
                </button>
              )}

              {activeDispatch.status === 'reached_hospital' && (
                <button className="btn btn-primary" onClick={() => handleUpdateWorkflowStatus('completed')} style={{ background: 'var(--success)', width: '100%' }}>
                  <CheckCircle size={18} /> Complete Mission
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="glass-panel" style={{ opacity: 0.6, textAlign: 'center', padding: '40px 20px' }}>
            {driverStatus === 'available' ? (
              <>
                <div className="spinner" style={{ margin: '0 auto 15px auto' }}></div>
                <p>Online & waiting for emergency dispatch dispatches...</p>
              </>
            ) : (
              <p>Go ON DUTY to start receiving emergency dispatches.</p>
            )}
          </div>
        )}
      </div>

      {/* Live Map Panel */}
      <div 
        className={isMapFullscreen ? "" : "glass-panel"} 
        style={isMapFullscreen ? {
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          zIndex: 99999,
          background: '#1a1d24',
          display: 'flex',
          flexDirection: 'column'
        } : { 
          display: 'flex', 
          flexDirection: 'column' 
        }}
      >
        {!isMapFullscreen && (
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '15px' }}>
            <Navigation color="#3b82f6" />
            Active Route Guidance
          </h2>
        )}
        <div 
          className="map-placeholder" 
          style={isMapFullscreen ? {
            flex: 1,
            height: '100%',
            width: '100%',
            position: 'relative',
            display: 'block',
            padding: 0
          } : { 
            flex: 1, 
            minHeight: '350px', 
            position: 'relative', 
            display: 'block', 
            padding: 0, 
            marginBottom: activeDispatch ? '10px' : '0' 
          }}
        >
          {activeDispatch && mapUserLocation ? (
            <LiveMap 
              userLocation={{ lat: Number(activeDispatch.lat), lng: Number(activeDispatch.lng) }} 
              driverLocation={location} 
              hospitalLocation={activeDispatch.hospital_lat ? { lat: Number(activeDispatch.hospital_lat), lng: Number(activeDispatch.hospital_lng) } : null}
              status="assigned" 
              workflowStatus={activeDispatch.status}
              onRouteUpdate={handleRouteUpdate}
            />
          ) : (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', background: '#1a1d24', minHeight: '350px' }}>
              <MapPin size={48} color="var(--text-secondary)" />
              <p style={{ color: 'var(--text-secondary)', marginTop: '10px' }}>No active routing. Map centers on your GPS.</p>
            </div>
          )}

          {/* Floating Navigation Dashboard */}
          {activeDispatch && routeInfo && (
            <div style={{
              position: 'absolute',
              top: '15px',
              left: '15px',
              right: '15px',
              background: 'rgba(26, 29, 36, 0.92)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '12px',
              padding: '12px 15px',
              zIndex: 1000,
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Destination: <strong style={{ color: '#fff' }}>{['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? (activeDispatch.hospital_name || 'Assigned ER Destination') : 'Patient SOS Location'}</strong>
                </span>
                <span className={`badge ${['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? 'badge-success' : 'badge-warning'}`} style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                  {['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? 'Transporting Patient' : 'En Route to Scene'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                <div style={{ display: 'flex', gap: '20px' }}>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Distance</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--info)' }}>{routeInfo.distance}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>ETA</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--warning)' }}>{routeInfo.duration}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Arrival</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--success)' }}>
                      {(() => {
                        const mins = parseInt(routeInfo.duration) || 0;
                        const etaTime = new Date();
                        etaTime.setMinutes(etaTime.getMinutes() + mins);
                        return etaTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                      })()}
                    </div>
                  </div>
                </div>
              </div>
              {routeInfo.steps && routeInfo.steps.length > 0 && (
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '6px', marginTop: '4px' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: '600' }}>Next Turn Guidance:</span>
                  <p style={{ fontSize: '0.75rem', color: '#fff', margin: '2px 0 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={routeInfo.steps[0]}>
                    {routeInfo.steps[0]}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={() => setIsMapFullscreen(!isMapFullscreen)}
            style={{
              position: 'absolute',
              bottom: '20px',
              right: '20px',
              background: 'rgba(26, 29, 36, 0.95)',
              backdropFilter: 'blur(8px)',
              border: '1px solid var(--border-color)',
              borderRadius: '50%',
              width: '45px',
              height: '45px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              cursor: 'pointer',
              zIndex: 1001,
              boxShadow: '0 4px 15px rgba(0,0,0,0.5)'
            }}
            title={isMapFullscreen ? "Exit Fullscreen" : "Fullscreen Map"}
          >
            {isMapFullscreen ? <X size={20} /> : <Maximize size={20} />}
          </button>
        </div>

        {!isMapFullscreen && activeDispatch && (
          <div style={{ marginTop: '15px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '15px' }}>
            <h4 style={{ color: 'var(--info)', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', fontSize: '0.95rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              <Navigation size={16} /> Route Itinerary Guidance
            </h4>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              
              {/* Leg 1: Driver to Emergency Location */}
              <div style={{ 
                display: 'flex', 
                gap: '12px', 
                padding: '10px', 
                borderRadius: '8px', 
                background: !['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? 'rgba(59, 130, 246, 0.1)' : 'transparent',
                border: !['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid var(--border-color)',
                opacity: !['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? 1 : 0.6
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'var(--warning)', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.75rem' }}>1</div>
                  <div style={{ flex: 1, width: '2px', background: 'var(--border-color)', margin: '4px 0' }}></div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.85rem', color: '#fff' }}>Leg 1: Current position to Emergency Location</strong>
                    {!['picked_up', 'reached_hospital'].includes(activeDispatch.status) && (
                      <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>ACTIVE LEG</span>
                    )}
                  </div>
                  <p style={{ fontSize: '0.8rem', margin: '4px 0 0 0', color: 'var(--text-secondary)' }}>
                    Target Patient: {activeDispatch.user_name || `User #${activeDispatch.user_id}`}
                  </p>
                  <p style={{ fontSize: '0.8rem', margin: '2px 0 0 0', color: 'var(--text-secondary)' }}>
                    Coordinates: {Number(activeDispatch.lat).toFixed(4)}, {Number(activeDispatch.lng).toFixed(4)}
                  </p>
                  {location.lat && location.lng && (
                    <p style={{ fontSize: '0.8rem', margin: '4px 0 0 0', color: 'var(--warning)', fontWeight: '600' }}>
                      Distance: {calculateDistance(location.lat, location.lng, activeDispatch.lat, activeDispatch.lng)} km
                    </p>
                  )}
                </div>
              </div>

              {/* Leg 2: Emergency Location to Hospital */}
              <div style={{ 
                display: 'flex', 
                gap: '12px', 
                padding: '10px', 
                borderRadius: '8px', 
                background: ['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                border: ['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid var(--border-color)',
                opacity: ['picked_up', 'reached_hospital'].includes(activeDispatch.status) ? 1 : 0.6
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: 'var(--success)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.75rem' }}>2</div>
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.85rem', color: '#fff' }}>Leg 2: Emergency Location to Hospital Destination</strong>
                    {['picked_up', 'reached_hospital'].includes(activeDispatch.status) && (
                      <span className="badge badge-success" style={{ fontSize: '0.7rem' }}>ACTIVE LEG</span>
                    )}
                  </div>
                  <p style={{ fontSize: '0.8rem', margin: '4px 0 0 0', color: 'var(--text-secondary)' }}>
                    Destination Hospital: <strong>{activeDispatch.hospital_name || 'Nearest Available ER Node'}</strong>
                  </p>
                  <p style={{ fontSize: '0.8rem', margin: '2px 0 0 0', color: 'var(--text-secondary)' }}>
                    Address: {activeDispatch.hospital_address || 'No address specified'}
                  </p>
                  {activeDispatch.hospital_lat && activeDispatch.hospital_lng && (
                    <>
                      <p style={{ fontSize: '0.8rem', margin: '2px 0 0 0', color: 'var(--text-secondary)' }}>
                        Coordinates: {Number(activeDispatch.hospital_lat).toFixed(4)}, {Number(activeDispatch.hospital_lng).toFixed(4)}
                      </p>
                      <p style={{ fontSize: '0.8rem', margin: '4px 0 0 0', color: 'var(--success)', fontWeight: '600' }}>
                        Distance (Total Leg): {calculateDistance(activeDispatch.lat, activeDispatch.lng, activeDispatch.hospital_lat, activeDispatch.hospital_lng)} km
                        {['picked_up', 'reached_hospital'].includes(activeDispatch.status) && (
                          <span style={{ color: 'var(--info)', marginLeft: '8px' }}>
                            (Remaining: {calculateDistance(location.lat, location.lng, activeDispatch.hospital_lat, activeDispatch.hospital_lng)} km)
                          </span>
                        )}
                      </p>
                    </>
                  )}
                </div>
              </div>

            </div>
          </div>
        )}
      </div>

      {/* Driver Past Trips History */}
      <div className="glass-panel" style={{ gridColumn: 'span 2' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}><Award size={24} /> Completed Emergency Trips</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', maxHeight: '400px', overflowY: 'auto' }}>
          {pastTrips.length === 0 && (
            <p style={{ textAlign: 'center', padding: '30px', color: 'var(--text-secondary)' }}>No completed trips yet.</p>
          )}
          {pastTrips.map((trip, i) => (
            <div key={i} style={{ background: 'rgba(255,255,255,0.05)', padding: '15px', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid var(--border-color)' }}>
              <div>
                <strong>Emergency #{trip.id}</strong> — {trip.type}
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {new Date(trip.created_at).toLocaleString()}
                </div>
              </div>
              <span className="badge badge-success">
                {trip.status.toUpperCase()}
              </span>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
};

export default DriverPortal;
