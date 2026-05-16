import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { BarChart, Users, AlertOctagon, Activity, Settings, FileText, Plus, Ambulance, Building2, UserPlus, X, Eye, EyeOff, MapPin } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

const AdminPortal = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [stats, setStats] = useState({ total_emergencies: 0, active_drivers: 0, available_beds: 0 });
  const [allUsers, setAllUsers] = useState([]);
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [showAddHospital, setShowAddHospital] = useState(false);
  const [driverForm, setDriverForm] = useState({ name: '', email: '', password: '', lat: '', lng: '' });
  const [hospitalForm, setHospitalForm] = useState({ name: '', email: '', password: '', lat: '', lng: '', total_beds: '' });
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const token = localStorage.getItem('token');

  const getCurrentLocation = (type) => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          if (type === 'driver') {
            setDriverForm(prev => ({ ...prev, lat: latitude.toFixed(6), lng: longitude.toFixed(6) }));
          } else {
            setHospitalForm(prev => ({ ...prev, lat: latitude.toFixed(6), lng: longitude.toFixed(6) }));
          }
        },
        (err) => {
          setFormError('Failed to fetch location. Please ensure location access is enabled.');
        }
      );
    } else {
      setFormError('Geolocation is not supported by your browser.');
    }
  };

  const fetchStats = async () => {
    try {
      const res = await axios.get(`${API}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setStats(res.data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await axios.get(`${API}/api/admin/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setAllUsers(res.data);
    } catch (err) {
      console.error('Failed to fetch users:', err);
    }
  };

  useEffect(() => {
    socket.connect();
    fetchStats();
    fetchUsers();

    // Real-time updates
    socket.on('admin_emergency_update', () => {
      fetchStats();
    });

    socket.on('driver_status_changed', () => {
      fetchStats();
    });

    socket.on('hospital_inventory_update', () => {
      fetchStats();
    });

    return () => {
      socket.off('admin_emergency_update');
      socket.off('driver_status_changed');
      socket.off('hospital_inventory_update');
      socket.disconnect();
    };
  }, []);

  const addDriver = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');
    try {
      await axios.post(`${API}/api/admin/drivers`, {
        name: driverForm.name,
        email: driverForm.email,
        password: driverForm.password,
        lat: parseFloat(driverForm.lat) || 40.7128,
        lng: parseFloat(driverForm.lng) || -74.006,
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setFormSuccess('Driver added successfully!');
      setDriverForm({ name: '', email: '', password: '', lat: '', lng: '' });
      fetchStats();
      fetchUsers();
      setTimeout(() => { setShowAddDriver(false); setFormSuccess(''); }, 1500);
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to add driver');
    }
  };

  const addHospital = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');
    try {
      await axios.post(`${API}/api/admin/hospitals`, {
        name: hospitalForm.name,
        email: hospitalForm.email,
        password: hospitalForm.password,
        lat: parseFloat(hospitalForm.lat) || 40.7128,
        lng: parseFloat(hospitalForm.lng) || -74.006,
        total_beds: parseInt(hospitalForm.total_beds) || 50,
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setFormSuccess('Hospital added successfully!');
      setHospitalForm({ name: '', email: '', password: '', lat: '', lng: '', total_beds: '' });
      fetchStats();
      fetchUsers();
      setTimeout(() => { setShowAddHospital(false); setFormSuccess(''); }, 1500);
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to add hospital');
    }
  };

  const statCards = [
    { title: "Total Emergencies", value: stats.total_emergencies, icon: <AlertOctagon size={24} color="#ef4444" />, color: 'var(--accent-primary)' },
    { title: "Active Drivers", value: stats.active_drivers, icon: <Activity size={24} color="#10b981" />, color: 'var(--success)' },
    { title: "Available Beds", value: stats.available_beds || 0, icon: <Users size={24} color="#3b82f6" />, color: 'var(--info)' },
  ];

  const drivers = allUsers.filter(u => u.role === 'driver');
  const hospitals = allUsers.filter(u => u.role === 'hospital');
  const endUsers = allUsers.filter(u => u.role === 'user');

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
        <h2>Admin Control Panel</h2>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className={`btn ${activeTab === 'dashboard' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('dashboard')}>
            <BarChart size={18} /> Dashboard
          </button>
          <button className={`btn ${activeTab === 'manage' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('manage')}>
            <Settings size={18} /> Manage
          </button>
          <button className={`btn ${activeTab === 'users' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('users')}>
            <Users size={18} /> All Users
          </button>
        </div>
      </div>

      {/* Dashboard Tab */}
      {activeTab === 'dashboard' && (
        <>
          <div className="grid-3" style={{ marginBottom: '24px' }}>
            {statCards.map((stat, i) => (
              <div key={i} className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                <div style={{ background: 'rgba(255,255,255,0.05)', padding: '15px', borderRadius: '12px' }}>
                  {stat.icon}
                </div>
                <div>
                  <p style={{ fontSize: '0.9rem' }}>{stat.title}</p>
                  <h2 style={{ margin: 0, color: stat.color, WebkitTextFillColor: 'unset' }}>{stat.value}</h2>
                </div>
              </div>
            ))}
          </div>

          <div className="grid-2">
            {/* Drivers Summary */}
            <div className="glass-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Ambulance size={20} color="#f59e0b" /> Drivers ({drivers.length})</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '250px', overflowY: 'auto' }}>
                {drivers.map((d, i) => (
                  <div key={i} style={{ padding: '12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong>{d.name}</strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{d.email}</div>
                    </div>
                    <span className="badge badge-info">ID #{d.id}</span>
                  </div>
                ))}
                {drivers.length === 0 && <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '20px' }}>No drivers registered yet.</p>}
              </div>
            </div>

            {/* Hospitals Summary */}
            <div className="glass-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Building2 size={20} color="#10b981" /> Hospitals ({hospitals.length})</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '250px', overflowY: 'auto' }}>
                {hospitals.map((h, i) => (
                  <div key={i} style={{ padding: '12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong>{h.name}</strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{h.email}</div>
                    </div>
                    <span className="badge badge-success">ID #{h.id}</span>
                  </div>
                ))}
                {hospitals.length === 0 && <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '20px' }}>No hospitals registered yet.</p>}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Manage Tab */}
      {activeTab === 'manage' && (
        <div className="grid-2">
          {/* Add Driver */}
          <div className="glass-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Ambulance size={22} color="#f59e0b" /> Add Driver
              </h3>
              <button className="btn btn-outline" style={{ padding: '6px 12px' }}
                onClick={() => { setShowAddDriver(!showAddDriver); setFormError(''); setFormSuccess(''); }}>
                {showAddDriver ? <X size={18} /> : <Plus size={18} />}
              </button>
            </div>

            {showAddDriver && (
              <form onSubmit={addDriver} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {formError && <div style={{ color: '#ef4444', fontSize: '0.9rem', padding: '8px', background: 'rgba(239,68,68,0.1)', borderRadius: '8px' }}>{formError}</div>}
                {formSuccess && <div style={{ color: '#10b981', fontSize: '0.9rem', padding: '8px', background: 'rgba(16,185,129,0.1)', borderRadius: '8px' }}>{formSuccess}</div>}
                <input className="input-field" placeholder="Driver Name" value={driverForm.name} onChange={e => setDriverForm({...driverForm, name: e.target.value})} required />
                <input className="input-field" type="email" placeholder="Email" value={driverForm.email} onChange={e => setDriverForm({...driverForm, email: e.target.value})} required />
                <div style={{ position: 'relative' }}>
                  <input className="input-field" type={showPassword ? 'text' : 'password'} placeholder="Password" value={driverForm.password} onChange={e => setDriverForm({...driverForm, password: e.target.value})} required />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input className="input-field" type="number" step="any" placeholder="Latitude" value={driverForm.lat} onChange={e => setDriverForm({...driverForm, lat: e.target.value})} />
                  <input className="input-field" type="number" step="any" placeholder="Longitude" value={driverForm.lng} onChange={e => setDriverForm({...driverForm, lng: e.target.value})} />
                  <button type="button" className="btn btn-outline" style={{ padding: '0 12px' }} title="Fetch Current Location" onClick={() => getCurrentLocation('driver')}>
                    <MapPin size={18} />
                  </button>
                </div>
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  <UserPlus size={18} /> Add Driver
                </button>
              </form>
            )}

            {!showAddDriver && (
              <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>
                <p>Click <strong>+</strong> to add a new ambulance driver to the system.</p>
                <p style={{ fontSize: '0.85rem', marginTop: '8px' }}>Current drivers: <strong>{drivers.length}</strong></p>
              </div>
            )}
          </div>

          {/* Add Hospital */}
          <div className="glass-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Building2 size={22} color="#10b981" /> Add Hospital
              </h3>
              <button className="btn btn-outline" style={{ padding: '6px 12px' }}
                onClick={() => { setShowAddHospital(!showAddHospital); setFormError(''); setFormSuccess(''); }}>
                {showAddHospital ? <X size={18} /> : <Plus size={18} />}
              </button>
            </div>

            {showAddHospital && (
              <form onSubmit={addHospital} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {formError && <div style={{ color: '#ef4444', fontSize: '0.9rem', padding: '8px', background: 'rgba(239,68,68,0.1)', borderRadius: '8px' }}>{formError}</div>}
                {formSuccess && <div style={{ color: '#10b981', fontSize: '0.9rem', padding: '8px', background: 'rgba(16,185,129,0.1)', borderRadius: '8px' }}>{formSuccess}</div>}
                <input className="input-field" placeholder="Hospital Name" value={hospitalForm.name} onChange={e => setHospitalForm({...hospitalForm, name: e.target.value})} required />
                <input className="input-field" type="email" placeholder="Email" value={hospitalForm.email} onChange={e => setHospitalForm({...hospitalForm, email: e.target.value})} required />
                <div style={{ position: 'relative' }}>
                  <input className="input-field" type={showPassword ? 'text' : 'password'} placeholder="Password" value={hospitalForm.password} onChange={e => setHospitalForm({...hospitalForm, password: e.target.value})} required />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input className="input-field" type="number" step="any" placeholder="Latitude" value={hospitalForm.lat} onChange={e => setHospitalForm({...hospitalForm, lat: e.target.value})} />
                  <input className="input-field" type="number" step="any" placeholder="Longitude" value={hospitalForm.lng} onChange={e => setHospitalForm({...hospitalForm, lng: e.target.value})} />
                  <button type="button" className="btn btn-outline" style={{ padding: '0 12px' }} title="Fetch Current Location" onClick={() => getCurrentLocation('hospital')}>
                    <MapPin size={18} />
                  </button>
                </div>
                <input className="input-field" type="number" placeholder="Total Beds" value={hospitalForm.total_beds} onChange={e => setHospitalForm({...hospitalForm, total_beds: e.target.value})} required />
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  <Plus size={18} /> Add Hospital
                </button>
              </form>
            )}

            {!showAddHospital && (
              <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>
                <p>Click <strong>+</strong> to register a new hospital in the network.</p>
                <p style={{ fontSize: '0.85rem', marginTop: '8px' }}>Current hospitals: <strong>{hospitals.length}</strong></p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Users Tab */}
      {activeTab === 'users' && (
        <div className="glass-panel">
          <h3 style={{ marginBottom: '20px' }}>All Registered Users ({allUsers.length})</h3>
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Registered</th>
                </tr>
              </thead>
              <tbody>
                {allUsers.map((u, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: '600' }}>#{u.id}</td>
                    <td>{u.name}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{u.email}</td>
                    <td>
                      <span className={`badge badge-${u.role === 'admin' ? 'danger' : u.role === 'driver' ? 'warning' : u.role === 'hospital' ? 'success' : 'info'}`}>
                        {u.role}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{new Date(u.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPortal;
