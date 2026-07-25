import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { BarChart, Users, AlertOctagon, Activity, Settings, FileText, Plus, Ambulance, Building2, UserPlus, X, Eye, EyeOff, MapPin, Clock, CheckCircle, RefreshCw } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

let apiLoadingPromise = null;
function loadGoogleMapScript(apiKey) {
  if (typeof window !== 'undefined' && window.google && window.google.maps) {
    return Promise.resolve(window.google);
  }
  if (apiLoadingPromise) return apiLoadingPromise;
  apiLoadingPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.google);
    script.onerror = (err) => reject(err);
    document.head.appendChild(script);
  });
  return apiLoadingPromise;
}

const parseAddressComponents = (results) => {
  let street = "";
  let city = "";
  let state = "";
  let country = "";
  let postalCode = "";

  if (results && results[0]) {
    const addressComponents = results[0].address_components;
    let streetNumber = "";
    let route = "";
    let sublocality = "";
    let neighborhood = "";

    for (const component of addressComponents) {
      const types = component.types;
      if (types.includes("street_number")) {
        streetNumber = component.long_name;
      }
      if (types.includes("route")) {
        route = component.long_name;
      }
      if (types.includes("sublocality") || types.includes("sublocality_level_1")) {
        sublocality = component.long_name;
      }
      if (types.includes("neighborhood")) {
        neighborhood = component.long_name;
      }
      if (types.includes("locality")) {
        city = component.long_name;
      }
      if (types.includes("administrative_area_level_1")) {
        state = component.long_name;
      }
      if (types.includes("country")) {
        country = component.long_name;
      }
      if (types.includes("postal_code")) {
        postalCode = component.long_name;
      }
    }

    const streetParts = [streetNumber, route, neighborhood, sublocality].filter(Boolean);
    street = streetParts.join(", ") || results[0].formatted_address;
  }
  
  return { street, city, state, country, postalCode };
};

const AdminPortal = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [stats, setStats] = useState({
    total_emergencies: 0,
    completed_cases: 0,
    average_response_time: 0,
    drivers: { online_drivers: 0, offline_drivers: 0, active_drivers: 0 },
    hospitals: { total_beds: 0, available_beds: 0, total_icu: 0 },
    driver_performance: []
  });
  
  const [allUsers, setAllUsers] = useState([]);
  const [hospitalList, setHospitalList] = useState([]);
  const [editingHospital, setEditingHospital] = useState(null);
  const [driverList, setDriverList] = useState([]);
  const [editingDriver, setEditingDriver] = useState(null);
  const [editDriverForm, setEditDriverForm] = useState({
    id: '',
    name: '',
    email: '',
    phone_number: '',
    vehicle_number: '',
    license_details: '',
    status: 'offline',
    lat: '',
    lng: ''
  });
  const [editForm, setEditForm] = useState({
    id: '',
    name: '',
    email: '',
    phone_number: '',
    total_beds: 0,
    available_beds: 0,
    icu_beds: 0,
    total_icu_beds: 0,
    ventilator_count: 0,
    active_patients: 0,
    avg_response_time: 0,
    hospital_type: 'Government',
    is_accepting: 1,
    operating_status: 'Active',
    address: '',
    street: '',
    city: '',
    state: '',
    country: '',
    postal_code: '',
    lat: 13.0827,
    lng: 80.2707
  });

  const editMapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const [editMapSearchQuery, setEditMapSearchQuery] = useState('');
  
  // Create forms state
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [showAddHospital, setShowAddHospital] = useState(false);
  const [driverForm, setDriverForm] = useState({ name: '', email: '', password: '', lat: '', lng: '', vehicle_number: '', license_details: '' });
  const [hospitalForm, setHospitalForm] = useState({ name: '', email: '', password: '', lat: '', lng: '', total_beds: '50', icu_beds: '10', total_icu_beds: '10', address: '', contact_info: '', emergency_contact: '' });
  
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

  const fetchHospitals = async () => {
    try {
      const res = await axios.get(`${API}/api/admin/hospitals`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setHospitalList(res.data);
    } catch (err) {
      console.error('Failed to fetch hospitals:', err);
    }
  };

  const fetchDrivers = async () => {
    try {
      const res = await axios.get(`${API}/api/admin/drivers`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDriverList(res.data);
    } catch (err) {
      console.error('Failed to fetch drivers:', err);
    }
  };

  useEffect(() => {
    socket.connect();
    fetchStats();
    fetchUsers();
    fetchHospitals();
    fetchDrivers();

    // Real-time updates
    socket.on('admin_emergency_update', () => {
      fetchStats();
      fetchHospitals();
      fetchDrivers();
    });
    socket.on('driver_status_changed', () => {
      fetchStats();
      fetchDrivers();
    });
    socket.on('hospital_inventory_update', () => {
      fetchStats();
      fetchHospitals();
    });

    return () => {
      socket.off('admin_emergency_update');
      socket.off('driver_status_changed');
      socket.off('hospital_inventory_update');
      socket.disconnect();
    };
  }, []);

  // Map script loader and Marker setup
  useEffect(() => {
    if (!editingHospital || !editMapContainerRef.current) return;

    loadGoogleMapScript('AIzaSyCeeEoTwaOriLIwKTcAo07QSz7bZh8gQNk')
      .then((google) => {
        if (!editMapContainerRef.current) return;

        const initialLat = parseFloat(editForm.lat) || 13.0827;
        const initialLng = parseFloat(editForm.lng) || 80.2707;
        const centerLatLng = { lat: initialLat, lng: initialLng };

        const map = new google.maps.Map(editMapContainerRef.current, {
          center: centerLatLng,
          zoom: 14,
          zoomControl: true,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false
        });
        mapInstanceRef.current = map;

        const marker = new google.maps.Marker({
          position: centerLatLng,
          map: map,
          draggable: true,
          title: editForm.name || 'Hospital Location'
        });
        markerRef.current = marker;

        // Draggable listener
        marker.addListener('dragend', () => {
          const position = marker.getPosition();
          const latVal = position.lat();
          const lngVal = position.lng();

          setEditForm(prev => ({
            ...prev,
            lat: Number(latVal.toFixed(6)),
            lng: Number(lngVal.toFixed(6))
          }));

          const geocoder = new google.maps.Geocoder();
          geocoder.geocode({ location: { lat: latVal, lng: lngVal } }, (results, status) => {
            if (status === "OK" && results[0]) {
              const parsed = parseAddressComponents(results);
              setEditForm(prev => ({
                ...prev,
                address: results[0].formatted_address,
                street: parsed.street,
                city: parsed.city,
                state: parsed.state,
                country: parsed.country,
                postal_code: parsed.postalCode
              }));
            }
          });
        });
      })
      .catch((err) => {
        console.error("Failed to load Google Maps inside edit modal:", err);
      });

    return () => {
      if (markerRef.current) {
        markerRef.current.setMap(null);
        markerRef.current = null;
      }
      mapInstanceRef.current = null;
    };
  }, [editingHospital]);

  const saveHospitalDetails = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const totalBedsVal = parseInt(editForm.total_beds);
    const availableBedsVal = parseInt(editForm.available_beds);
    const icuBedsVal = parseInt(editForm.icu_beds);
    const totalIcuBedsVal = parseInt(editForm.total_icu_beds);
    const ventilatorCountVal = parseInt(editForm.ventilator_count);
    const activePatientsVal = parseInt(editForm.active_patients);
    const avgResponseTimeVal = parseInt(editForm.avg_response_time);

    const latVal = parseFloat(editForm.lat);
    const lngVal = parseFloat(editForm.lng);

    if (isNaN(latVal) || latVal < -90 || latVal > 90) {
      setFormError('Invalid Latitude. Must be a number between -90 and 90.');
      return;
    }
    if (isNaN(lngVal) || lngVal < -180 || lngVal > 180) {
      setFormError('Invalid Longitude. Must be a number between -180 and 180.');
      return;
    }
    if (totalBedsVal < 0 || isNaN(totalBedsVal)) {
      setFormError('Total bed capacity must be a non-negative integer.');
      return;
    }
    if (availableBedsVal < 0 || isNaN(availableBedsVal)) {
      setFormError('Available beds must be a non-negative integer.');
      return;
    }
    if (availableBedsVal > totalBedsVal) {
      setFormError('Available beds cannot exceed total bed capacity.');
      return;
    }
    if (totalIcuBedsVal < 0 || isNaN(totalIcuBedsVal)) {
      setFormError('Total ICU bed capacity must be a non-negative integer.');
      return;
    }
    if (icuBedsVal < 0 || isNaN(icuBedsVal)) {
      setFormError('Available ICU beds must be a non-negative integer.');
      return;
    }
    if (icuBedsVal > totalIcuBedsVal) {
      setFormError('Available ICU beds cannot exceed total ICU bed capacity.');
      return;
    }
    if (icuBedsVal > availableBedsVal) {
      setFormError('Available ICU beds cannot exceed total available beds.');
      return;
    }
    if (ventilatorCountVal < 0 || isNaN(ventilatorCountVal)) {
      setFormError('Ventilator count must be a non-negative integer.');
      return;
    }
    if (activePatientsVal < 0 || isNaN(activePatientsVal)) {
      setFormError('Active patients must be a non-negative integer.');
      return;
    }
    if (avgResponseTimeVal < 0 || isNaN(avgResponseTimeVal)) {
      setFormError('Average response time must be a non-negative integer.');
      return;
    }
    if (!editForm.name.trim()) {
      setFormError('Hospital Name cannot be empty.');
      return;
    }
    if (!editForm.email.trim()) {
      setFormError('Hospital Email cannot be empty.');
      return;
    }

    const combinedAddress = `${editForm.street || ''}, ${editForm.city || ''}, ${editForm.state || ''} - ${editForm.postal_code || ''}, ${editForm.country || ''}`.replace(/^, /, '').trim();

    try {
      await axios.put(`${API}/api/admin/hospitals/${editForm.id}`, {
        ...editForm,
        address: combinedAddress
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setFormSuccess('Hospital details updated successfully!');
      fetchHospitals();
      fetchUsers();
      fetchStats();
      setTimeout(() => {
        setEditingHospital(null);
        setFormSuccess('');
      }, 1000);
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to update hospital details.');
    }
  };

  const saveDriverDetails = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');
    if (!editDriverForm.name.trim()) {
      setFormError('Driver Name cannot be empty.');
      return;
    }
    if (!editDriverForm.email.trim()) {
      setFormError('Driver Email cannot be empty.');
      return;
    }
    try {
      await axios.put(`${API}/api/admin/drivers/${editDriverForm.id}`, {
        name: editDriverForm.name,
        email: editDriverForm.email,
        phone_number: editDriverForm.phone_number,
        vehicle_number: editDriverForm.vehicle_number,
        license_details: editDriverForm.license_details,
        status: editDriverForm.status,
        lat: parseFloat(editDriverForm.lat) || 13.0827,
        lng: parseFloat(editDriverForm.lng) || 80.2707
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setFormSuccess('Driver details updated successfully!');
      fetchDrivers();
      fetchUsers();
      fetchStats();
      setTimeout(() => {
        setEditingDriver(null);
        setFormSuccess('');
      }, 1000);
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to update driver details.');
    }
  };

  const getEditMapCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          const latVal = Number(latitude.toFixed(6));
          const lngVal = Number(longitude.toFixed(6));

          setEditForm(prev => ({
            ...prev,
            lat: latVal,
            lng: lngVal
          }));

          if (window.google && mapInstanceRef.current && markerRef.current) {
            const locLatLng = new window.google.maps.LatLng(latVal, lngVal);
            markerRef.current.setPosition(locLatLng);
            mapInstanceRef.current.setCenter(locLatLng);
            mapInstanceRef.current.setZoom(15);

            const geocoder = new window.google.maps.Geocoder();
            geocoder.geocode({ location: { lat: latVal, lng: lngVal } }, (results, status) => {
              if (status === "OK" && results[0]) {
                const parsed = parseAddressComponents(results);
                setEditForm(prev => ({
                  ...prev,
                  address: results[0].formatted_address,
                  street: parsed.street,
                  city: parsed.city,
                  state: parsed.state,
                  country: parsed.country,
                  postal_code: parsed.postalCode
                }));
              }
            });
          }
        },
        (err) => {
          setFormError('Failed to fetch browser location. Please verify GPS permissions.');
        }
      );
    } else {
      setFormError('Geolocation not supported by browser.');
    }
  };

  const triggerEditMapSearch = (e) => {
    if (e) e.preventDefault();
    if (!editMapSearchQuery || !window.google) return;

    const geocoder = new window.google.maps.Geocoder();
    geocoder.geocode({ address: editMapSearchQuery }, (results, status) => {
      if (status === "OK" && results[0]) {
        const loc = results[0].geometry.location;
        const latVal = Number(loc.lat().toFixed(6));
        const lngVal = Number(loc.lng().toFixed(6));

        setEditForm(prev => ({
          ...prev,
          lat: latVal,
          lng: lngVal
        }));

        if (markerRef.current && mapInstanceRef.current) {
          markerRef.current.setPosition(loc);
          mapInstanceRef.current.setCenter(loc);
          mapInstanceRef.current.setZoom(15);
        }

        const parsed = parseAddressComponents(results);
        setEditForm(prev => ({
          ...prev,
          address: results[0].formatted_address,
          street: parsed.street,
          city: parsed.city,
          state: parsed.state,
          country: parsed.country,
          postal_code: parsed.postalCode
        }));
      } else {
        alert("Could not locate address on the map: " + editMapSearchQuery);
      }
    });
  };

  const handleCoordinatesChange = (field, val) => {
    setEditForm(prev => {
      const updated = { ...prev, [field]: val };
      const numVal = parseFloat(val);
      if (!isNaN(numVal) && window.google && mapInstanceRef.current && markerRef.current) {
        const otherField = field === 'lat' ? 'lng' : 'lat';
        const otherVal = parseFloat(prev[otherField]);
        if (!isNaN(otherVal)) {
          const newLatLng = new window.google.maps.LatLng(
            field === 'lat' ? numVal : otherVal,
            field === 'lng' ? numVal : otherVal
          );
          markerRef.current.setPosition(newLatLng);
          mapInstanceRef.current.setCenter(newLatLng);
        }
      }
      return updated;
    });
  };

  const addDriver = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');
    try {
      await axios.post(`${API}/api/admin/drivers`, {
        name: driverForm.name,
        email: driverForm.email,
        password: driverForm.password,
        lat: parseFloat(driverForm.lat) || 13.0827,
        lng: parseFloat(driverForm.lng) || 80.2707,
        vehicle_number: driverForm.vehicle_number,
        license_details: driverForm.license_details
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setFormSuccess('Driver added successfully!');
      setDriverForm({ name: '', email: '', password: '', lat: '', lng: '', vehicle_number: '', license_details: '' });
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
        lat: parseFloat(hospitalForm.lat) || 13.0850,
        lng: parseFloat(hospitalForm.lng) || 80.2730,
        total_beds: parseInt(hospitalForm.total_beds) || 50,
        icu_beds: parseInt(hospitalForm.icu_beds) || 10,
        total_icu_beds: parseInt(hospitalForm.total_icu_beds) || parseInt(hospitalForm.icu_beds) || 10,
        address: hospitalForm.address,
        contact_info: hospitalForm.contact_info || `General Hotline: ${hospitalForm.emergency_contact}`,
        emergency_contact: hospitalForm.emergency_contact
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setFormSuccess('Hospital added successfully!');
      setHospitalForm({ name: '', email: '', password: '', lat: '', lng: '', total_beds: '50', icu_beds: '10', total_icu_beds: '10', address: '', contact_info: '', emergency_contact: '' });
      fetchStats();
      fetchUsers();
      fetchHospitals();
      setTimeout(() => { setShowAddHospital(false); setFormSuccess(''); }, 1500);
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to add hospital');
    }
  };

  const handleResetStats = async () => {
    if (!window.confirm('Are you sure you want to clear all emergency logs and reset response times? This action cannot be undone.')) {
      return;
    }
    try {
      await axios.post(`${API}/api/admin/reset`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('System statistics reset successfully!');
      fetchStats();
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to reset statistics');
    }
  };

  const formattedResponseTime = (secs) => {
    if (!secs) return '0 mins';
    return `${(secs / 60).toFixed(1)} mins`;
  };

  const drivers = allUsers.filter(u => u.role === 'driver');
  const hospitals = allUsers.filter(u => u.role === 'hospital');

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Navigation Title controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0 }}>EROS Dispatch Command Center</h2>
          <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Welcome, Administrator <strong>{user.name}</strong></p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className={`btn ${activeTab === 'dashboard' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('dashboard')}>
            <BarChart size={18} /> Analytics & Monitoring
          </button>
          <button className={`btn ${activeTab === 'manage' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('manage')}>
            <Settings size={18} /> Register Responders
          </button>
          <button className={`btn ${activeTab === 'drivers' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('drivers')}>
            <Ambulance size={18} /> Manage Drivers
          </button>
          <button className={`btn ${activeTab === 'hospitals' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('hospitals')}>
            <Building2 size={18} /> Manage Hospitals
          </button>
          <button className={`btn ${activeTab === 'users' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('users')}>
            <Users size={18} /> Manage Accounts
          </button>
          <button className="btn btn-outline" style={{ borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)' }} onClick={handleResetStats}>
            <RefreshCw size={18} /> Reset Statistics
          </button>
        </div>
      </div>

      {/* Dashboard / Monitoring Panel */}
      {activeTab === 'dashboard' && (
        <>
          {/* Main Analytics Cards Grid */}
          <div className="grid-4">
            <div className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
              <div style={{ background: 'rgba(239, 68, 68, 0.1)', padding: '12px', borderRadius: '10px' }}>
                <AlertOctagon size={24} color="#ef4444" />
              </div>
              <div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>Total SOS Alerts</p>
                <h2 style={{ margin: 0, fontSize: '1.6rem', color: '#ef4444', WebkitTextFillColor: 'unset' }}>{stats.total_emergencies}</h2>
              </div>
            </div>

            <div className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
              <div style={{ background: 'rgba(16, 185, 129, 0.1)', padding: '12px', borderRadius: '10px' }}>
                <CheckCircle size={24} color="#10b981" />
              </div>
              <div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>Resolved Cases</p>
                <h2 style={{ margin: 0, fontSize: '1.6rem', color: '#10b981', WebkitTextFillColor: 'unset' }}>{stats.completed_cases}</h2>
              </div>
            </div>

            <div className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
              <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '12px', borderRadius: '10px' }}>
                <Clock size={24} color="#3b82f6" />
              </div>
              <div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>Avg Response Time</p>
                <h2 style={{ margin: 0, fontSize: '1.6rem', color: '#3b82f6', WebkitTextFillColor: 'unset' }}>
                  {formattedResponseTime(stats.average_response_time)}
                </h2>
              </div>
            </div>

            <div className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
              <div style={{ background: 'rgba(245, 158, 11, 0.1)', padding: '12px', borderRadius: '10px' }}>
                <Activity size={24} color="#f59e0b" />
              </div>
              <div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>Total Available Beds</p>
                <h2 style={{ margin: 0, fontSize: '1.6rem', color: '#f59e0b', WebkitTextFillColor: 'unset' }}>
                  {stats.hospitals?.available_beds || 0} <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>/ {stats.hospitals?.total_beds || 0}</span>
                </h2>
              </div>
            </div>
          </div>

          <div className="grid-2" style={{ gap: '24px' }}>
            
            {/* Shift Availability Stats (Driver Monitoring) */}
            <div className="glass-panel">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
                <Ambulance size={20} color="#f59e0b" /> Ambulance Fleet Status ({drivers.length})
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '20px', textAlign: 'center' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px', borderRadius: '8px' }}>
                  <h2 style={{ margin: 0, color: 'var(--success)' }}>{stats.drivers?.online_drivers || 0}</h2>
                  <p style={{ fontSize: '0.75rem', margin: 0 }}>Online (Available)</p>
                </div>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px', borderRadius: '8px' }}>
                  <h2 style={{ margin: 0, color: 'var(--warning)' }}>{stats.drivers?.active_drivers || 0}</h2>
                  <p style={{ fontSize: '0.75rem', margin: 0 }}>Active Trips (On Duty)</p>
                </div>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px', borderRadius: '8px' }}>
                  <h2 style={{ margin: 0, color: 'var(--text-secondary)' }}>{stats.drivers?.offline_drivers || 0}</h2>
                  <p style={{ fontSize: '0.75rem', margin: 0 }}>Offline (Break)</p>
                </div>
              </div>
              
              {/* Driver Performance Board */}
              <p style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: '8px' }}>Responder Performance Matrix:</p>
              <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {stats.driver_performance?.map((dp, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', background: 'rgba(255,255,255,0.02)', padding: '8px 12px', borderRadius: '6px', fontSize: '0.85rem' }}>
                    <span>{dp.name}</span>
                    <span style={{ color: 'var(--success)', fontWeight: '600' }}>{dp.completed_trips} trips completed</span>
                  </div>
                ))}
                {(!stats.driver_performance || stats.driver_performance.length === 0) && (
                  <p style={{ color: 'var(--text-secondary)', textAlign: 'center', fontSize: '0.8rem', padding: '15px' }}>No responder trip logs yet.</p>
                )}
              </div>
            </div>

            {/* Hospital Beds / Capacity logs */}
            <div className="glass-panel">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
                <Building2 size={20} color="#10b981" /> Medical Center Monitoring ({hospitals.length})
              </h3>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '280px', overflowY: 'auto' }}>
                {hospitals.map((h, i) => (
                  <div key={i} style={{ padding: '12px', background: 'rgba(255,255,255,0.04)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid var(--border-color)' }}>
                    <div>
                      <strong style={{ fontSize: '0.9rem' }}>{h.name}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{h.email}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span className="badge badge-success" style={{ fontSize: '0.75rem' }}>Beds Configured</span>
                    </div>
                  </div>
                ))}
                {hospitals.length === 0 && <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '20px' }}>No medical centers registered yet.</p>}
              </div>
            </div>

          </div>
        </>
      )}

      {/* Manage / Add Responders Panel */}
      {activeTab === 'manage' && (
        <div className="grid-2" style={{ gap: '24px' }}>
          {/* Add Driver */}
          <div className="glass-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Ambulance size={22} color="#f59e0b" /> Add Fleet Driver Account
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
                <input className="input-field" type="email" placeholder="Email Address" value={driverForm.email} onChange={e => setDriverForm({...driverForm, email: e.target.value})} required />
                <input className="input-field" type="text" placeholder="Ambulance Plate Number" value={driverForm.vehicle_number} onChange={e => setDriverForm({...driverForm, vehicle_number: e.target.value})} required />
                <input className="input-field" type="text" placeholder="License Class / Details" value={driverForm.license_details} onChange={e => setDriverForm({...driverForm, license_details: e.target.value})} required />
                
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
                
                <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '12px' }}>
                  <UserPlus size={18} /> Create Driver Profile
                </button>
              </form>
            )}

            {!showAddDriver && (
              <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>
                <p>Click <strong>+</strong> to add a new ambulance driver profile with vehicle & license details.</p>
                <p style={{ fontSize: '0.85rem', marginTop: '8px' }}>Active driver accounts: <strong>{drivers.length}</strong></p>
              </div>
            )}
          </div>

          {/* Add Hospital */}
          <div className="glass-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Building2 size={22} color="#10b981" /> Add Hospital Node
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
                
                <div className="input-group">
                  <label>Hospital Name</label>
                  <input className="input-field" placeholder="Hospital Name" value={hospitalForm.name} onChange={e => setHospitalForm({...hospitalForm, name: e.target.value})} required />
                </div>
                <div className="input-group">
                  <label>Email Address</label>
                  <input className="input-field" type="email" placeholder="Email Address" value={hospitalForm.email} onChange={e => setHospitalForm({...hospitalForm, email: e.target.value})} required />
                </div>
                <div className="input-group">
                  <label>Street Address</label>
                  <input className="input-field" placeholder="Street Address" value={hospitalForm.address} onChange={e => setHospitalForm({...hospitalForm, address: e.target.value})} required />
                </div>
                <div className="input-group">
                  <label>ER Hotline Number</label>
                  <input className="input-field" placeholder="ER Hotline Number" value={hospitalForm.emergency_contact} onChange={e => setHospitalForm({...hospitalForm, emergency_contact: e.target.value})} required />
                </div>
                
                <div className="input-group" style={{ position: 'relative' }}>
                  <label>Password</label>
                  <input className="input-field" type={showPassword ? 'text' : 'password'} placeholder="Password" value={hospitalForm.password} onChange={e => setHospitalForm({...hospitalForm, password: e.target.value})} required />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '12px', top: '70%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                
                <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
                  <div className="input-group" style={{ flex: 1 }}>
                    <label>Latitude</label>
                    <input className="input-field" type="number" step="any" placeholder="Latitude" value={hospitalForm.lat} onChange={e => setHospitalForm({...hospitalForm, lat: e.target.value})} />
                  </div>
                  <div className="input-group" style={{ flex: 1 }}>
                    <label>Longitude</label>
                    <input className="input-field" type="number" step="any" placeholder="Longitude" value={hospitalForm.lng} onChange={e => setHospitalForm({...hospitalForm, lng: e.target.value})} />
                  </div>
                  <button type="button" className="btn btn-outline" style={{ padding: '12px', height: '42px' }} title="Fetch Current Location" onClick={() => getCurrentLocation('hospital')}>
                    <MapPin size={18} />
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <div className="input-group" style={{ flex: 1 }}>
                    <label>Total Beds</label>
                    <input className="input-field" type="number" placeholder="Total Beds" value={hospitalForm.total_beds} onChange={e => setHospitalForm({...hospitalForm, total_beds: e.target.value})} required />
                  </div>
                  <div className="input-group" style={{ flex: 1 }}>
                    <label>Total ICU Wards</label>
                    <input className="input-field" type="number" placeholder="Total ICU Wards" value={hospitalForm.total_icu_beds} onChange={e => setHospitalForm({...hospitalForm, total_icu_beds: e.target.value})} required />
                  </div>
                  <div className="input-group" style={{ flex: 1 }}>
                    <label>Available ICU Beds</label>
                    <input className="input-field" type="number" placeholder="Available ICU Beds" value={hospitalForm.icu_beds} onChange={e => setHospitalForm({...hospitalForm, icu_beds: e.target.value})} required />
                  </div>
                </div>
                
                <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '12px', marginTop: '10px' }}>
                  <Plus size={18} /> Register Hospital Node
                </button>
              </form>
            )}

            {!showAddHospital && (
              <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>
                <p>Click <strong>+</strong> to register a new medical center with capacity limits and locations.</p>
                <p style={{ fontSize: '0.85rem', marginTop: '8px' }}>Active hospital centers: <strong>{hospitals.length}</strong></p>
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
                  <th>Phone</th>
                  <th>Role</th>
                  <th>Registered Date</th>
                </tr>
              </thead>
              <tbody>
                {allUsers.map((u, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: '600' }}>#{u.id}</td>
                    <td>{u.name}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{u.email}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{u.phone_number || 'N/A'}</td>
                    <td>
                      <span className={`badge badge-${u.role === 'admin' ? 'danger' : u.role === 'driver' ? 'warning' : u.role === 'hospital' ? 'success' : 'info'}`}>
                        {u.role.toUpperCase()}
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

      {/* Hospitals Tab */}
      {activeTab === 'hospitals' && (
        <div className="glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ margin: 0 }}>Registered Hospitals</h3>
            <button className="btn btn-primary" onClick={() => { setActiveTab('manage'); setShowAddHospital(true); }}>
              + Add Hospital Node
            </button>
          </div>
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Hospital Name</th>
                  <th>Type & Status</th>
                  <th>Resources (Beds/Vents)</th>
                  <th>Address & Location</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {hospitalList.map((h, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: '600' }}>#{h.id}</td>
                    <td>
                      <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{h.name}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{h.email}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{h.phone_number || 'No contact'}</div>
                    </td>
                    <td>
                      <span className="badge badge-info" style={{ display: 'inline-block', marginRight: '4px', textTransform: 'uppercase', fontSize: '0.75rem' }}>{h.hospital_type}</span>
                      <span className={`badge badge-${h.operating_status === 'Active' ? 'success' : 'danger'}`} style={{ display: 'inline-block', marginRight: '4px', textTransform: 'uppercase', fontSize: '0.75rem' }}>{h.operating_status}</span>
                      <span className={`badge badge-${h.is_accepting === 1 ? 'success' : 'danger'}`} style={{ display: 'inline-block', textTransform: 'uppercase', fontSize: '0.75rem' }}>{h.is_accepting === 1 ? 'Accepting' : 'Closed'}</span>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.85rem' }}><strong>Beds:</strong> {h.available_beds} / {h.total_beds} available</div>
                      <div style={{ fontSize: '0.85rem' }}><strong>ICU Wards:</strong> {h.icu_beds} / {h.total_icu_beds || 0} available</div>
                      <div style={{ fontSize: '0.85rem' }}><strong>Ventilators:</strong> {h.ventilator_count || 0}</div>
                      <div style={{ fontSize: '0.85rem' }}><strong>Active Cases:</strong> {h.active_patients || 0}</div>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.85rem', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={h.address}>{h.address || 'No Address'}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{Number(h.lat || 0).toFixed(5)}, {Number(h.lng || 0).toFixed(5)}</div>
                    </td>
                    <td>
                      <button 
                        className="btn btn-outline" 
                        style={{ padding: '6px 12px', fontSize: '0.8rem', borderColor: 'var(--info)', color: 'var(--info)' }}
                        onClick={() => {
                          setEditingHospital(h);
                          setFormError('');
                          setFormSuccess('');
                          setEditForm({
                            id: h.id,
                            name: h.name,
                            email: h.email,
                            phone_number: h.phone_number || '',
                            total_beds: h.total_beds || 0,
                            available_beds: h.available_beds || 0,
                            icu_beds: h.icu_beds || 0,
                            total_icu_beds: h.total_icu_beds || 0,
                            ventilator_count: h.ventilator_count || 0,
                            active_patients: h.active_patients || 0,
                            avg_response_time: h.avg_response_time || 0,
                            hospital_type: h.hospital_type || 'Government',
                            is_accepting: h.is_accepting !== undefined ? h.is_accepting : 1,
                            operating_status: h.operating_status || 'Active',
                            address: h.address || '',
                            street: h.address ? h.address.split(',')[0] : '',
                            city: h.address && h.address.split(',')[1] ? h.address.split(',')[1].trim() : '',
                            state: h.address && h.address.split(',')[2] ? h.address.split(',')[2].split('-')[0].trim() : '',
                            country: h.address && h.address.split(',')[3] ? h.address.split(',')[3].trim() : 'India',
                            postal_code: h.address && h.address.split('-')[1] ? h.address.split('-')[1].split(',')[0].trim() : '',
                            lat: h.lat || 13.0827,
                            lng: h.lng || 80.2707
                          });
                        }}
                      >
                        Edit Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Drivers Tab */}
      {activeTab === 'drivers' && (
        <div className="glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ margin: 0 }}>Registered Fleet Drivers</h3>
            <button className="btn btn-primary" onClick={() => { setActiveTab('manage'); setShowAddDriver(true); }}>
              + Add Fleet Driver Account
            </button>
          </div>
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Driver Name</th>
                  <th>Email & Phone</th>
                  <th>Ambulance Plate & License Details</th>
                  <th>Shift Status</th>
                  <th>Live GPS Position</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {driverList.map((d, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: '600' }}>#{d.id}</td>
                    <td style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{d.name}</td>
                    <td>
                      <div>{d.email}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{d.phone_number || 'No contact'}</div>
                    </td>
                    <td>
                      <div><strong>Plate:</strong> {d.vehicle_number || 'N/A'}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{d.license_details || 'N/A'}</div>
                    </td>
                    <td>
                      <span className={`badge badge-${d.status === 'available' ? 'success' : d.status === 'on_duty' ? 'warning' : 'danger'}`} style={{ textTransform: 'uppercase', fontSize: '0.75rem' }}>
                        {d.status === 'available' ? 'Available' : d.status === 'on_duty' ? 'On Active Duty' : 'Offline'}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      {Number(d.lat || 0).toFixed(5)}, {Number(d.lng || 0).toFixed(5)}
                    </td>
                    <td>
                      <button 
                        className="btn btn-outline" 
                        style={{ padding: '6px 12px', fontSize: '0.8rem', borderColor: 'var(--info)', color: 'var(--info)' }}
                        onClick={() => {
                          setEditingDriver(d);
                          setFormError('');
                          setFormSuccess('');
                          setEditDriverForm({
                            id: d.id,
                            name: d.name,
                            email: d.email,
                            phone_number: d.phone_number || '',
                            vehicle_number: d.vehicle_number || '',
                            license_details: d.license_details || '',
                            status: d.status || 'offline',
                            lat: d.lat || 13.0827,
                            lng: d.lng || 80.2707
                          });
                        }}
                      >
                        Edit Details
                      </button>
                    </td>
                  </tr>
                ))}
                {driverList.length === 0 && (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>No fleet drivers registered yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Hospital Overlay Modal */}
      {editingHospital && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000, padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '1000px', display: 'flex', flexDirection: 'column', maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--border-color)', animation: 'scaleUp 0.3s ease' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '15px', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, color: 'var(--info)' }}>Edit Operational Resources & Location</h3>
              <button className="btn btn-outline" style={{ padding: '6px' }} onClick={() => setEditingHospital(null)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={saveHospitalDetails} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              
              {/* Left Column: Input Fields */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {formError && <div style={{ color: '#ef4444', fontSize: '0.9rem', padding: '8px', background: 'rgba(239,68,68,0.1)', borderRadius: '8px' }}>{formError}</div>}
                {formSuccess && <div style={{ color: '#10b981', fontSize: '0.9rem', padding: '8px', background: 'rgba(16,185,129,0.1)', borderRadius: '8px' }}>{formSuccess}</div>}

                <h4 style={{ margin: '0 0 5px 0', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '5px' }}>Hospital Contacts</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div className="input-group">
                    <label>Hospital Name</label>
                    <input className="input-field" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required />
                  </div>
                  <div className="input-group">
                    <label>Email Address</label>
                    <input className="input-field" type="email" value={editForm.email} onChange={e => setEditForm({ ...editForm, email: e.target.value })} required />
                  </div>
                </div>

                <div className="input-group">
                  <label>Contact Number (Telephone)</label>
                  <input className="input-field" value={editForm.phone_number} onChange={e => setEditForm({ ...editForm, phone_number: e.target.value })} required />
                </div>

                <h4 style={{ margin: '10px 0 5px 0', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '5px' }}>Resources & Case-Loads</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div className="input-group">
                    <label>Total Beds</label>
                    <input className="input-field" type="number" value={editForm.total_beds} onChange={e => setEditForm({ ...editForm, total_beds: e.target.value })} required />
                  </div>
                  <div className="input-group">
                    <label>Available Beds</label>
                    <input className="input-field" type="number" value={editForm.available_beds} onChange={e => setEditForm({ ...editForm, available_beds: e.target.value })} required />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                  <div className="input-group">
                    <label>Total ICU Beds</label>
                    <input className="input-field" type="number" value={editForm.total_icu_beds} onChange={e => setEditForm({ ...editForm, total_icu_beds: e.target.value })} required />
                  </div>
                  <div className="input-group">
                    <label>Available ICU Beds</label>
                    <input className="input-field" type="number" value={editForm.icu_beds} onChange={e => setEditForm({ ...editForm, icu_beds: e.target.value })} required />
                  </div>
                  <div className="input-group">
                    <label>Ventilators</label>
                    <input className="input-field" type="number" value={editForm.ventilator_count} onChange={e => setEditForm({ ...editForm, ventilator_count: e.target.value })} required />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div className="input-group">
                    <label>Active Patients</label>
                    <input className="input-field" type="number" value={editForm.active_patients} onChange={e => setEditForm({ ...editForm, active_patients: e.target.value })} required />
                  </div>
                  <div className="input-group">
                    <label>Avg Response (m)</label>
                    <input className="input-field" type="number" value={editForm.avg_response_time} onChange={e => setEditForm({ ...editForm, avg_response_time: e.target.value })} required />
                  </div>
                </div>

                <h4 style={{ margin: '10px 0 5px 0', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '5px' }}>Classification & Status</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div className="input-group">
                    <label>Hospital Type</label>
                    <select className="input-field" value={editForm.hospital_type} onChange={e => setEditForm({ ...editForm, hospital_type: e.target.value })}>
                      <option value="Government">Government</option>
                      <option value="Private">Private</option>
                      <option value="Trauma Center">Trauma Center</option>
                      <option value="Multi-Speciality">Multi-Speciality</option>
                    </select>
                  </div>
                  <div className="input-group">
                    <label>Emergency Acceptance</label>
                    <select className="input-field" value={editForm.is_accepting} onChange={e => setEditForm({ ...editForm, is_accepting: parseInt(e.target.value) })}>
                      <option value={1}>Accepting Patients</option>
                      <option value={0}>Not Accepting</option>
                    </select>
                  </div>
                </div>

                <div className="input-group">
                  <label>Operating Status</label>
                  <select className="input-field" value={editForm.operating_status} onChange={e => setEditForm({ ...editForm, operating_status: e.target.value })}>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {/* Right Column: Google Maps & Address Search */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <h4 style={{ margin: '0 0 5px 0', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '5px' }}>Location Geotagging Map</h4>
                
                {/* Geocoding address search box */}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input 
                    className="input-field" 
                    placeholder="Search address, landmark, pincode..." 
                    value={editMapSearchQuery} 
                    onChange={e => setEditMapSearchQuery(e.target.value)} 
                    style={{ flex: 1 }}
                  />
                  <button type="button" className="btn btn-outline" style={{ padding: '0 15px' }} onClick={triggerEditMapSearch}>
                    Search
                  </button>
                </div>

                {/* Google Maps Container */}
                <div 
                  ref={editMapContainerRef} 
                  style={{ width: '100%', height: '220px', borderRadius: '10px', background: '#1a1d24', border: '1px solid var(--border-color)', position: 'relative', overflow: 'hidden' }}
                >
                </div>

                {/* Coordinates & Manual inputs */}
                <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
                  <div className="input-group" style={{ flex: 1 }}>
                    <label>Latitude</label>
                    <input className="input-field" type="number" step="any" value={editForm.lat} onChange={e => handleCoordinatesChange('lat', e.target.value)} required />
                  </div>
                  <div className="input-group" style={{ flex: 1 }}>
                    <label>Longitude</label>
                    <input className="input-field" type="number" step="any" value={editForm.lng} onChange={e => handleCoordinatesChange('lng', e.target.value)} required />
                  </div>
                  <button type="button" className="btn btn-outline" style={{ padding: '12px' }} title="Use Current GPS Coordinates" onClick={getEditMapCurrentLocation}>
                    <MapPin size={18} /> GPS
                  </button>
                </div>

                {/* Decoupled Geocoding components */}
                <h4 style={{ margin: '10px 0 5px 0', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '5px' }}>Reverse Geocoding Address Details</h4>
                <div className="input-group">
                  <label>Street Address</label>
                  <input className="input-field" value={editForm.street} onChange={e => setEditForm({ ...editForm, street: e.target.value })} required />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div className="input-group">
                    <label>City</label>
                    <input className="input-field" value={editForm.city} onChange={e => setEditForm({ ...editForm, city: e.target.value })} required />
                  </div>
                  <div className="input-group">
                    <label>State</label>
                    <input className="input-field" value={editForm.state} onChange={e => setEditForm({ ...editForm, state: e.target.value })} required />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div className="input-group">
                    <label>Postal/Pin Code</label>
                    <input className="input-field" value={editForm.postal_code} onChange={e => setEditForm({ ...editForm, postal_code: e.target.value })} required />
                  </div>
                  <div className="input-group">
                    <label>Country</label>
                    <input className="input-field" value={editForm.country} onChange={e => setEditForm({ ...editForm, country: e.target.value })} required />
                  </div>
                </div>
              </div>

              {/* Submit Buttons */}
              <div style={{ gridColumn: 'span 2', display: 'flex', gap: '15px', borderTop: '1px solid var(--border-color)', paddingTop: '15px', marginTop: '10px' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1, padding: '14px', fontSize: '1.05rem', background: 'var(--success)' }}>
                  Save Operations & Resources
                </button>
                <button type="button" className="btn btn-outline" style={{ flex: 1, padding: '14px', fontSize: '1.05rem' }} onClick={() => setEditingHospital(null)}>
                  Discard Changes
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Edit Driver Overlay Modal */}
      {editingDriver && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000, padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '600px', display: 'flex', flexDirection: 'column', maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--border-color)', animation: 'scaleUp 0.3s ease' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '15px', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, color: 'var(--info)' }}>Edit Fleet Driver Profile</h3>
              <button className="btn btn-outline" style={{ padding: '6px' }} onClick={() => setEditingDriver(null)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={saveDriverDetails} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              {formError && <div style={{ color: '#ef4444', fontSize: '0.9rem', padding: '8px', background: 'rgba(239,68,68,0.1)', borderRadius: '8px' }}>{formError}</div>}
              {formSuccess && <div style={{ color: '#10b981', fontSize: '0.9rem', padding: '8px', background: 'rgba(16,185,129,0.1)', borderRadius: '8px' }}>{formSuccess}</div>}

              <div className="input-group">
                <label>Driver Name</label>
                <input className="input-field" value={editDriverForm.name} onChange={e => setEditDriverForm({ ...editDriverForm, name: e.target.value })} required />
              </div>

              <div className="input-group">
                <label>Email Address</label>
                <input className="input-field" type="email" value={editDriverForm.email} onChange={e => setEditDriverForm({ ...editDriverForm, email: e.target.value })} required />
              </div>

              <div className="input-group">
                <label>Contact Phone</label>
                <input className="input-field" value={editDriverForm.phone_number} onChange={e => setEditDriverForm({ ...editDriverForm, phone_number: e.target.value })} />
              </div>

              <div className="input-group">
                <label>Ambulance Plate Number</label>
                <input className="input-field" value={editDriverForm.vehicle_number} onChange={e => setEditDriverForm({ ...editDriverForm, vehicle_number: e.target.value })} required />
              </div>

              <div className="input-group">
                <label>License Class / Details</label>
                <input className="input-field" value={editDriverForm.license_details} onChange={e => setEditDriverForm({ ...editDriverForm, license_details: e.target.value })} required />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div className="input-group">
                  <label>Latitude</label>
                  <input className="input-field" type="number" step="any" value={editDriverForm.lat} onChange={e => setEditDriverForm({ ...editDriverForm, lat: e.target.value })} required />
                </div>
                <div className="input-group">
                  <label>Longitude</label>
                  <input className="input-field" type="number" step="any" value={editDriverForm.lng} onChange={e => setEditDriverForm({ ...editDriverForm, lng: e.target.value })} required />
                </div>
              </div>

              <div className="input-group">
                <label>Duty Status</label>
                <select className="input-field" value={editDriverForm.status} onChange={e => setEditDriverForm({ ...editDriverForm, status: e.target.value })}>
                  <option value="available">Available (On Duty)</option>
                  <option value="offline">Offline (Off Duty)</option>
                  <option value="on_duty">On Active Emergency (Busy)</option>
                </select>
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', gap: '15px', borderTop: '1px solid var(--border-color)', paddingTop: '15px', marginTop: '10px' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1, padding: '14px', fontSize: '1.05rem', background: 'var(--success)' }}>
                  Save Profile Details
                </button>
                <button type="button" className="btn btn-outline" style={{ flex: 1, padding: '14px', fontSize: '1.05rem' }} onClick={() => setEditingDriver(null)}>
                  Discard Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPortal;
