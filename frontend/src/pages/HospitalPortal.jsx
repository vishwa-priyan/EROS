import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { Bed, Activity, UserPlus, CheckCircle, XCircle, Bell, History, LogOut, MapPin, Save } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

const HospitalPortal = () => {
  const [beds, setBeds] = useState({ total_beds: 0, available_beds: 0 });
  const [intakeRequests, setIntakeRequests] = useState([]);
  const [patientHistory, setPatientHistory] = useState([]);
  const [isEditingCapacity, setIsEditingCapacity] = useState(false);
  const [newTotalCapacity, setNewTotalCapacity] = useState(0);
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const token = localStorage.getItem('token');

  // Fetch hospital inventory
  const fetchInventory = async () => {
    try {
      const res = await axios.get(`${API}/api/hospital/inventory`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBeds(res.data);
      setNewTotalCapacity(res.data.total_beds);

      // Auto-update location using the fresh available_beds data
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(async (position) => {
          const { latitude, longitude } = position.coords;
          try {
            await axios.post(`${API}/api/hospital/beds`, {
              available_beds: res.data.available_beds,
              lat: latitude,
              lng: longitude
            }, {
              headers: { Authorization: `Bearer ${token}` }
            });
          } catch (err) {
            console.error('Failed to update location automatically:', err);
          }
        });
      }
    } catch (err) {
      console.error('Failed to fetch inventory:', err);
    }
  };

  // Fetch patient history and populate intake requests
  const fetchHistory = async () => {
    try {
      const res = await axios.get(`${API}/api/hospital/history`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPatientHistory(res.data);

      const activeIntakes = res.data.filter(r => 
        ['pending', 'assigned', 'picked_up', 'dropped_off'].includes(r.status)
      );
      setIntakeRequests(activeIntakes);
    } catch (err) {
      console.error('Failed to fetch history:', err);
    }
  };

  useEffect(() => {
    socket.connect();
    fetchInventory();
    fetchHistory();

    // Listen for incoming intake requests in real-time
    const handler = (data) => {
      setIntakeRequests(prev => {
        if (prev.find(r => r.id === data.id)) return prev;
        return [data, ...prev];
      });
    };
    socket.on(`hospital_${user.id}_intake_request`, handler);

    // Listen for inventory updates
    socket.on('hospital_inventory_update', (data) => {
      if (data.hospital_id === user.id) {
        setBeds(prev => ({ ...prev, available_beds: data.available_beds || prev.available_beds }));
      }
    });

    return () => {
      socket.off(`hospital_${user.id}_intake_request`, handler);
      socket.off('hospital_inventory_update');
      socket.disconnect();
    };
  }, []);

  const updateBeds = async (change) => {
    const newAvail = Math.max(0, Math.min(beds.total_beds, beds.available_beds + change));
    try {
      await axios.post(`${API}/api/hospital/beds`, {
        available_beds: newAvail
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBeds(prev => ({ ...prev, available_beds: newAvail }));
    } catch (err) {
      console.error('Failed to update beds:', err);
    }
  };

  const updateCapacity = async () => {
    try {
      await axios.post(`${API}/api/hospital/total-beds`, {
        total_beds: newTotalCapacity
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBeds(prev => ({ ...prev, total_beds: newTotalCapacity }));
      setIsEditingCapacity(false);
    } catch (err) {
      console.error('Failed to update total capacity:', err);
    }
  };

  const dischargePatient = async (emergencyId) => {
    try {
      await axios.post(`${API}/api/hospital/discharge/${emergencyId}`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchHistory(); // Refresh history
      fetchInventory(); // Refresh beds
    } catch (err) {
      console.error('Failed to discharge patient:', err);
    }
  };

  const admitPatient = async (requestId) => {
    try {
      await axios.post(`${API}/api/hospital/admit/${requestId}`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchHistory(); 
      fetchInventory();
    } catch (err) {
      console.error('Failed to admit patient:', err);
    }
  };

  const occupancyRate = beds.total_beds > 0 ? ((beds.total_beds - beds.available_beds) / beds.total_beds * 100).toFixed(0) : 0;

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h2>Hospital Management</h2>
        <div style={{ textAlign: 'right' }}>
          <span style={{ fontSize: '1.1rem', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end' }}>
            {user.name}
            <span className="badge badge-success">Online</span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '5px', color: 'var(--text-secondary)', fontSize: '0.85rem', justifyContent: 'flex-end' }}>
            {beds.lat && <span><MapPin size={14} /> {Number(beds.lat).toFixed(4)}, {Number(beds.lng).toFixed(4)}</span>}
            <button className="btn btn-outline" style={{ padding: '2px 8px', fontSize: '0.7rem' }} onClick={fetchInventory}>
              Update GPS
            </button>
          </div>
        </div>
      </div>

      <div className="grid-3" style={{ marginBottom: '24px' }}>
        {/* Available Beds */}
        <div className="glass-panel stat-card">
          <Bed size={40} color="#10b981" style={{ marginBottom: '10px' }} />
          <h1 className="stat-value" style={{ color: 'var(--success)' }}>{beds.available_beds}</h1>
          <p>Available Beds</p>
          <div style={{ display: 'flex', gap: '10px', marginTop: '15px' }}>
            <button className="btn btn-outline" onClick={() => updateBeds(-1)} style={{ padding: '8px 18px', fontSize: '1.1rem' }}>−</button>
            <button className="btn btn-outline" onClick={() => updateBeds(1)} style={{ padding: '8px 18px', fontSize: '1.1rem' }}>+</button>
          </div>
        </div>

        {/* Total Capacity */}
        <div className="glass-panel stat-card">
          <Activity size={40} color="#3b82f6" style={{ marginBottom: '10px' }} />
          {isEditingCapacity ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
              <input 
                type="number" 
                className="input-field" 
                value={newTotalCapacity} 
                onChange={(e) => setNewTotalCapacity(parseInt(e.target.value))}
                style={{ width: '80px', textAlign: 'center', fontSize: '1.5rem' }}
              />
              <button className="btn btn-primary" onClick={updateCapacity} style={{ padding: '8px' }}>
                <Save size={20} />
              </button>
            </div>
          ) : (
            <h1 className="stat-value" style={{ color: 'var(--info)' }} onClick={() => setIsEditingCapacity(true)} title="Click to edit">
              {beds.total_beds}
            </h1>
          )}
          <p>Total Capacity {isEditingCapacity ? '(Editing)' : '(Click to Edit)'}</p>
          {/* Occupancy bar */}
          <div style={{ width: '100%', marginTop: '15px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '4px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Occupancy</span>
              <span style={{ color: occupancyRate > 80 ? 'var(--accent-primary)' : 'var(--success)' }}>{occupancyRate}%</span>
            </div>
            <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.1)', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{ 
                width: `${occupancyRate}%`, 
                height: '100%', 
                background: occupancyRate > 80 ? 'var(--accent-primary)' : occupancyRate > 50 ? 'var(--warning)' : 'var(--success)',
                borderRadius: '3px',
                transition: 'width 0.5s ease'
              }}></div>
            </div>
          </div>
        </div>
        
        {/* Incoming */}
        <div className="glass-panel stat-card" style={{ position: 'relative' }}>
          <UserPlus size={40} color="#f59e0b" style={{ marginBottom: '10px' }} />
          <h1 className="stat-value" style={{ color: 'var(--warning)' }}>{intakeRequests.length}</h1>
          <p>Incoming Emergencies</p>
          {intakeRequests.length > 0 && (
            <div className="pulse-badge">
              <Bell size={14} />
            </div>
          )}
        </div>
      </div>

      {/* Intake Dashboard */}
      <div className="glass-panel" style={{ marginBottom: '24px' }}>
        <h2 style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          Patient Intake Dashboard
          {intakeRequests.length > 0 && <span className="badge badge-warning">{intakeRequests.length} pending</span>}
        </h2>
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Emergency ID</th>
                <th>Driver</th>
                <th>Type</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {intakeRequests.map((req, i) => (
                <tr key={i} className="table-row-animate">
                  <td style={{ fontWeight: '600' }}>#{req.id}</td>
                  <td>{req.driver_id ? `Driver #${req.driver_id}` : 'Unassigned'}</td>
                  <td>
                    <span className="badge badge-danger">{req.type}</span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '0.85rem', background: 'var(--success)', boxShadow: 'none' }}
                        onClick={() => admitPatient(req.id)}>
                        <CheckCircle size={16} /> Admit
                      </button>
                      <button className="btn btn-outline" style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                        onClick={() => setIntakeRequests(prev => prev.filter(r => r.id !== req.id))}>
                        <XCircle size={16} /> Dismiss
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {intakeRequests.length === 0 && (
                <tr>
                  <td colSpan="4" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No incoming patients. Listening for new emergencies...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Patient History / Logs */}
      <div className="glass-panel">
        <h2 style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <History size={24} /> Patient Logs & History
        </h2>
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Patient Name</th>
                <th>Emergency Type</th>
                <th>Status</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {patientHistory.map((patient, i) => (
                <tr key={i}>
                  <td>{patient.user_name}</td>
                  <td>{patient.type}</td>
                  <td>
                    <span className={`badge badge-${patient.status === 'resolved' ? 'success' : 'warning'}`}>
                      {patient.status}
                    </span>
                  </td>
                  <td style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    {new Date(patient.created_at).toLocaleString()}
                  </td>
                  <td>
                    {patient.status !== 'resolved' && (
                      <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'var(--accent-primary)' }}
                        onClick={() => dischargePatient(patient.id)}>
                        Discharge
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {patientHistory.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No history found.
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

export default HospitalPortal;
