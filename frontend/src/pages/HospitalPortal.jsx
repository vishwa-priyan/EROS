import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { Bed, Activity, UserPlus, CheckCircle, XCircle, Bell, History, MapPin, Save, ShieldAlert, Phone, Eye } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

const HospitalPortal = () => {
  const [beds, setBeds] = useState({ 
    total_beds: 0, 
    available_beds: 0, 
    icu_beds: 0, 
    emergency_ward_beds: 0, 
    is_accepting: 1,
    address: '',
    contact_info: '',
    emergency_contact: ''
  });
  
  const [intakeRequests, setIntakeRequests] = useState([]);
  const [patientHistory, setPatientHistory] = useState([]);
  const [isEditingCapacity, setIsEditingCapacity] = useState(false);
  const [activeRequestImage, setActiveRequestImage] = useState(null); // lightbox for accident images

  // Edit form states
  const [editForm, setEditForm] = useState({
    total_beds: 0,
    available_beds: 0,
    icu_beds: 0,
    emergency_ward_beds: 0,
    address: '',
    contact_info: '',
    emergency_contact: ''
  });

  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const token = localStorage.getItem('token');

  // Fetch hospital inventory
  const fetchInventory = async () => {
    try {
      const res = await axios.get(`${API}/api/hospital/inventory`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBeds(res.data);
      setEditForm({
        total_beds: res.data.total_beds,
        available_beds: res.data.available_beds,
        icu_beds: res.data.icu_beds || 0,
        emergency_ward_beds: res.data.emergency_ward_beds || 0,
        address: res.data.address || '',
        contact_info: res.data.contact_info || '',
        emergency_contact: res.data.emergency_contact || ''
      });

      // Auto-update GPS coordinate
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

  // Fetch patient history and active intake requests
  const fetchHistory = async () => {
    try {
      const res = await axios.get(`${API}/api/hospital/history`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPatientHistory(res.data);

      const activeIntakes = res.data.filter(r => 
        ['pending', 'assigned', 'accepted', 'en_route', 'reached_scene', 'picked_up', 'reached_hospital'].includes(r.status)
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

    // Listen for incoming dispatches in real-time
    const handler = (data) => {
      setIntakeRequests(prev => {
        if (prev.find(r => r.id === data.id)) return prev;
        return [data, ...prev];
      });
      fetchHistory(); // Refresh history log as well
    };
    socket.on(`hospital_${user.id}_intake_request`, handler);

    // Listen for live route updates from assigned drivers
    const routeHandler = (data) => {
      setIntakeRequests(prev => prev.map(r => {
        if (r.id === data.emergency_id) {
          return {
            ...r,
            expected_arrival_mins: parseInt(data.duration) || r.expected_arrival_mins,
            live_distance: data.distance,
            live_duration: data.duration
          };
        }
        return r;
      }));
    };
    socket.on('driver_route_update_broadcast', routeHandler);

    // Listen for DB updates to auto-sync state (handles reassignments/timeouts)
    socket.on('admin_emergency_update', fetchHistory);

    // Listen for inventory updates
    socket.on('hospital_inventory_update', (data) => {
      if (data && data.hospital_id === user.id) {
        setBeds(prev => ({ 
          ...prev, 
          available_beds: data.available_beds || prev.available_beds,
          total_beds: data.total_beds || prev.total_beds,
          icu_beds: data.icu_beds !== undefined ? data.icu_beds : prev.icu_beds,
          is_accepting: data.is_accepting !== undefined ? data.is_accepting : prev.is_accepting
        }));
      }
    });

    return () => {
      socket.off(`hospital_${user.id}_intake_request`, handler);
      socket.off('driver_route_update_broadcast', routeHandler);
      socket.off('admin_emergency_update', fetchHistory);
      socket.off('hospital_inventory_update');
      socket.disconnect();
    };
  }, []);

  const handleSaveInventory = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API}/api/hospital/inventory`, {
        ...editForm,
        is_accepting: beds.is_accepting
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBeds(prev => ({ ...prev, ...editForm }));
      setIsEditingCapacity(false);
      alert('Hospital resource information updated successfully!');
    } catch (err) {
      console.error('Failed to save inventory:', err);
      alert('Failed to save capacity updates.');
    }
  };

  const handleToggleAccepting = async () => {
    const newAccepting = beds.is_accepting === 1 ? 0 : 1;
    try {
      await axios.post(`${API}/api/hospital/inventory`, {
        is_accepting: newAccepting
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBeds(prev => ({ ...prev, is_accepting: newAccepting }));
    } catch (err) {
      console.error('Failed to toggle accepting status:', err);
    }
  };

  const dischargePatient = async (emergencyId) => {
    try {
      await axios.post(`${API}/api/hospital/discharge/${emergencyId}`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchHistory();
      fetchInventory();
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

  const acceptIntake = async (id) => {
    try {
      await axios.post(`${API}/api/hospital/emergency/${id}/accept`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchHistory();
    } catch (err) {
      console.error('Failed to accept intake offer:', err);
    }
  };

  const rejectIntake = async (id) => {
    try {
      await axios.post(`${API}/api/hospital/emergency/${id}/reject`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchHistory();
    } catch (err) {
      console.error('Failed to reject intake offer:', err);
    }
  };

  const occupancyRate = beds.total_beds > 0 ? ((beds.total_beds - beds.available_beds) / beds.total_beds * 100).toFixed(0) : 0;

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Photo Lightbox Modal */}
      {activeRequestImage && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20000, padding: '20px' }} onClick={() => setActiveRequestImage(null)}>
          <div style={{ position: 'relative', maxWidth: '90%', maxHeight: '90%' }}>
            <img src={activeRequestImage} alt="Emergency scene details" style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain', borderRadius: '12px', border: '2px solid rgba(255,255,255,0.1)' }} />
            <p style={{ color: '#fff', textAlign: 'center', marginTop: '15px', fontSize: '0.9rem' }}>Click anywhere to close preview</p>
          </div>
        </div>
      )}

      {/* Header Dashboard section */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-glass)', backdropFilter: 'blur(10px)', padding: '20px', borderRadius: '12px', border: 'var(--glass-border)' }}>
        <div>
          <h2 style={{ margin: 0 }}>Hospital Resource Portal</h2>
          <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem' }}>Logged in: <strong>{user.name}</strong></p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-secondary)', fontSize: '0.85rem', justifyContent: 'flex-end' }}>
            {beds.lat && <span><MapPin size={14} style={{ verticalAlign: 'middle' }} /> {Number(beds.lat).toFixed(4)}, {Number(beds.lng).toFixed(4)}</span>}
          </div>
          <button className="btn btn-outline" style={{ padding: '4px 12px', fontSize: '0.75rem', marginTop: '6px' }} onClick={handleToggleAccepting}>
            Toggle Intake: {beds.is_accepting === 1 ? 'Accepting' : 'Full / Offline'}
          </button>
        </div>
      </div>

      {/* Status Segment Grid */}
      <div className="grid-4">
        {/* Availability Status */}
        <div className="glass-panel stat-card" style={{ border: beds.is_accepting === 1 ? '1px solid var(--success)' : '1px solid var(--accent-primary)' }}>
          <ShieldAlert size={40} color={beds.is_accepting === 1 ? 'var(--success)' : 'var(--accent-primary)'} style={{ marginBottom: '8px' }} />
          <h3 style={{ margin: '5px 0', fontSize: '1.2rem', color: beds.is_accepting === 1 ? 'var(--success)' : 'var(--accent-primary)' }}>
            {beds.is_accepting === 1 ? 'ACCEPTING CASES' : 'NOT ACCEPTING'}
          </h3>
          <p style={{ fontSize: '0.8rem', textAlign: 'center' }}>Emergency Room Intake Policy Status</p>
          <button className={`btn ${beds.is_accepting === 1 ? 'btn-outline' : 'btn-primary'}`} onClick={handleToggleAccepting} style={{ marginTop: '10px', fontSize: '0.75rem', padding: '6px 12px' }}>
            {beds.is_accepting === 1 ? 'Stop Admissions' : 'Open Admissions'}
          </button>
        </div>

        {/* Available Beds */}
        <div className="glass-panel stat-card">
          <Bed size={40} color="#10b981" style={{ marginBottom: '8px' }} />
          <h1 className="stat-value" style={{ color: 'var(--success)', margin: '5px 0' }}>{beds.available_beds}</h1>
          <p style={{ fontSize: '0.8rem' }}>Available ER Beds</p>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '8px' }}>
            ICU capacity: <strong>{beds.icu_beds} beds</strong>
          </div>
        </div>

        {/* Capacity Percentage */}
        <div className="glass-panel stat-card">
          <Activity size={40} color="#3b82f6" style={{ marginBottom: '8px' }} />
          <h1 className="stat-value" style={{ color: 'var(--info)', margin: '5px 0' }}>{occupancyRate}%</h1>
          <p style={{ fontSize: '0.8rem' }}>ER Bed Occupancy Rate</p>
          <div style={{ width: '100%', height: '5px', background: 'rgba(255,255,255,0.1)', borderRadius: '3px', marginTop: '12px', overflow: 'hidden' }}>
            <div style={{ width: `${occupancyRate}%`, height: '100%', background: occupancyRate > 80 ? 'var(--accent-primary)' : 'var(--info)', borderRadius: '3px' }} />
          </div>
        </div>

        {/* Incoming dispatch counter */}
        <div className="glass-panel stat-card" style={{ position: 'relative' }}>
          <UserPlus size={40} color="#f59e0b" style={{ marginBottom: '8px' }} />
          <h1 className="stat-value" style={{ color: 'var(--warning)', margin: '5px 0' }}>{intakeRequests.length}</h1>
          <p style={{ fontSize: '0.8rem' }}>En Route Patient Cases</p>
          {intakeRequests.length > 0 && <span className="pulse-dot" style={{ position: 'absolute', top: '15px', right: '15px' }} />}
        </div>
      </div>

      {/* Edit resource form */}
      <div className="glass-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}><Save size={20} color="var(--info)" /> Resource Configuration</h3>
          <button className="btn btn-outline" style={{ padding: '4px 12px', fontSize: '0.75rem' }} onClick={() => setIsEditingCapacity(!isEditingCapacity)}>
            {isEditingCapacity ? 'Cancel' : 'Edit Resource Limits'}
          </button>
        </div>

        {isEditingCapacity ? (
          <form onSubmit={handleSaveInventory} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '15px' }}>
            <div className="input-group">
              <label>Total Capacity (Beds)</label>
              <input type="number" className="input-field" value={editForm.total_beds} onChange={(e) => setEditForm({ ...editForm, total_beds: parseInt(e.target.value) })} required />
            </div>
            <div className="input-group">
              <label>Currently Available Beds</label>
              <input type="number" className="input-field" value={editForm.available_beds} onChange={(e) => setEditForm({ ...editForm, available_beds: parseInt(e.target.value) })} required />
            </div>
            <div className="input-group">
              <label>ICU Intensive Care Beds</label>
              <input type="number" className="input-field" value={editForm.icu_beds} onChange={(e) => setEditForm({ ...editForm, icu_beds: parseInt(e.target.value) })} required />
            </div>
            <div className="input-group">
              <label>Emergency Department Hotline</label>
              <input type="text" className="input-field" value={editForm.emergency_contact} onChange={(e) => setEditForm({ ...editForm, emergency_contact: e.target.value })} required />
            </div>
            <div className="input-group" style={{ gridColumn: 'span 2' }}>
              <label>Hospital Address</label>
              <input type="text" className="input-field" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} required />
            </div>
            <button type="submit" className="btn btn-primary" style={{ gridColumn: 'span 2', padding: '12px' }}>
              Save Configurations
            </button>
          </form>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', fontSize: '0.9rem' }}>
            <p><strong>ER Bed Availability:</strong> {beds.available_beds} / {beds.total_beds} total beds</p>
            <p><strong>ICU Special Care Beds:</strong> {beds.icu_beds} configured beds</p>
            <p><strong>Emergency Contact Phone:</strong> {beds.emergency_contact || 'None configured'}</p>
            <p><strong>Hospital Location Address:</strong> {beds.address || 'None configured'}</p>
          </div>
        )}
      </div>

      {/* Intake Dashboard */}
      <div className="glass-panel">
        <h2 style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          En Route Ambulance Intake Alerts
          {intakeRequests.length > 0 && <span className="badge badge-warning">{intakeRequests.length} pending</span>}
        </h2>
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Emergency ID</th>
                <th>Incident Details</th>
                <th>Attachment</th>
                <th>Assigned First Responder</th>
                <th>Case Status</th>
                <th>Intake Admission Action</th>
              </tr>
            </thead>
            <tbody>
              {intakeRequests.map((req, i) => (
                <tr key={i} className="table-row-animate">
                  <td style={{ fontWeight: '600' }}>#{req.id}</td>
                  <td>
                    <div style={{ fontWeight: '500', color: 'var(--text-primary)' }}>{req.type}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={req.description}>
                      {req.description || 'No description provided.'}
                    </div>
                  </td>
                  <td>
                    {req.emergency_image ? (
                      <button className="btn btn-outline" style={{ padding: '4px 8px', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }} onClick={() => setActiveRequestImage(req.emergency_image)}>
                        <Eye size={12} /> View Photo
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No Image</span>
                    )}
                  </td>
                  <td>
                    <div>Driver #{req.driver_id || 'N/A'}</div>
                    {req.live_duration ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--warning)', fontWeight: 'bold', marginTop: '4px' }}>
                        🔴 LIVE ETA: {req.live_duration} ({req.live_distance})
                      </div>
                    ) : (
                      req.expected_arrival_mins && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                          Est. Arrival: {req.expected_arrival_mins} mins
                        </div>
                      )
                    )}
                    {req.phone_number && (
                      <a href={`tel:${req.phone_number}`} style={{ color: 'var(--info)', fontSize: '0.8rem', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                        <Phone size={10} /> Call Requester
                      </a>
                    )}
                  </td>
                  <td>
                    <span className="badge badge-warning" style={{ textTransform: 'uppercase', display: 'block', marginBottom: '4px', textAlign: 'center' }}>
                      {req.status.replace('_', ' ')}
                    </span>
                    {req.dispatch_status && (
                      <span className="badge badge-info" style={{ fontSize: '0.75rem', display: 'block', textAlign: 'center' }}>
                        {req.dispatch_status}
                      </span>
                    )}
                  </td>
                  <td>
                    {['Contacting Nearest Hospital', 'Hospital Rejected → Trying Next Hospital'].includes(req.dispatch_status) ? (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'var(--success)', border: 'none' }}
                          onClick={() => acceptIntake(req.id)}>
                          Accept Offer
                        </button>
                        <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.8rem', color: 'var(--danger)', borderColor: 'var(--danger)' }}
                          onClick={() => rejectIntake(req.id)}>
                          Reject Offer
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'var(--success)', border: 'none' }}
                          onClick={() => admitPatient(req.id)}>
                          Admit Patient
                        </button>
                        <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                          onClick={() => setIntakeRequests(prev => prev.filter(r => r.id !== req.id))}>
                          Dismiss
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {intakeRequests.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No incoming ambulance intake requests. Listening for active GPS dispatches...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Patient Logs & History */}
      <div className="glass-panel">
        <h2 style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <History size={24} /> Patient Admission Log Book
        </h2>
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Patient ID</th>
                <th>Incident Details</th>
                <th>Requester Contact No.</th>
                <th>Hospital Admission Status</th>
                <th>Registration Date</th>
                <th>Discharge Action</th>
              </tr>
            </thead>
            <tbody>
              {patientHistory.map((patient, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: '500' }}>Patient #{patient.user_id}</td>
                  <td>
                    <strong>{patient.type}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{patient.description || 'N/A'}</div>
                  </td>
                  <td>{patient.user_phone || 'N/A'}</td>
                  <td>
                    <span className={`badge badge-${patient.status === 'resolved' ? 'success' : patient.status === 'admitted' ? 'danger' : 'warning'}`}>
                      {patient.status.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    {new Date(patient.created_at).toLocaleString()}
                  </td>
                  <td>
                    {patient.status === 'admitted' && (
                      <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'var(--accent-primary)', border: 'none' }}
                        onClick={() => dischargePatient(patient.id)}>
                        Discharge Patient
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {patientHistory.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No admitted patient log records.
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
