import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Activity, ShieldCheck } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const Auth = ({ isLogin }) => {
  const [portalRole, setPortalRole] = useState('user'); // user, driver, hospital
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [error, setError] = useState('');
  
  // Driver specific
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [licenseDetails, setLicenseDetails] = useState('');
  
  // Hospital specific
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [totalBeds, setTotalBeds] = useState('10');
  const [icuBeds, setIcuBeds] = useState('2');
  const [lat, setLat] = useState(13.0850);
  const [lng, setLng] = useState(80.2730);

  const navigate = useNavigate();

  // Try to get geolocation for hospital coordinate registration
  useEffect(() => {
    if (!isLogin && portalRole === 'hospital' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLat(Number(pos.coords.latitude.toFixed(6)));
          setLng(Number(pos.coords.longitude.toFixed(6)));
        },
        () => console.log('Using default hospital coordinates')
      );
    }
  }, [portalRole, isLogin]);

  // Force requester role for signup view
  useEffect(() => {
    if (!isLogin) {
      setPortalRole('user');
    }
  }, [isLogin]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (isLogin) {
        // Enforce role-based login validation
        const res = await axios.post(`${API}/api/auth/login`, { 
          email, 
          password, 
          portalRole 
        });
        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        navigate('/' + res.data.user.role);
      } else {
        const payload = {
          role: portalRole,
          name,
          email,
          password,
          phone_number: phoneNumber,
          ...(portalRole === 'driver' && { vehicle_number: vehicleNumber, license_details: licenseDetails }),
          ...(portalRole === 'hospital' && { 
              address, 
              contact_info: `General: ${phoneNumber}`, 
              emergency_contact: emergencyContact, 
              total_beds: totalBeds, 
              icu_beds: icuBeds,
              lat,
              lng
          })
        };
        await axios.post(`${API}/api/auth/signup`, payload);
        alert(`${portalRole.toUpperCase()} account created successfully! Please log in.`);
        navigate('/login');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'An error occurred');
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', justifyContent: 'center', marginTop: '2rem', marginBottom: '2rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '30px', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', alignItems: 'center', marginBottom: '20px' }}>
          <Activity color="#ef4444" size={40} />
          <ShieldCheck color="#3b82f6" size={28} style={{ marginLeft: '-15px', marginTop: '15px' }} />
        </div>
        <h2 style={{ marginBottom: '15px' }}>{isLogin ? 'EROS Portal Login' : 'Register with EROS'}</h2>
        
        {/* Portal Tab Selection */}
        {isLogin ? (
          <div className="auth-tabs" style={{ display: 'flex', gap: '6px', marginBottom: '24px', background: 'rgba(255,255,255,0.05)', padding: '4px', borderRadius: '8px' }}>
            <button type="button" className={`auth-tab ${portalRole === 'user' ? 'active' : ''}`} onClick={() => { setPortalRole('user'); setError(''); }} style={{ flex: 1, padding: '8px', border: 'none', background: portalRole === 'user' ? 'var(--info)' : 'transparent', color: '#fff', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '500' }}>Requester</button>
            <button type="button" className={`auth-tab ${portalRole === 'driver' ? 'active' : ''}`} onClick={() => { setPortalRole('driver'); setError(''); }} style={{ flex: 1, padding: '8px', border: 'none', background: portalRole === 'driver' ? 'var(--warning)' : 'transparent', color: '#fff', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '500' }}>Driver</button>
            <button type="button" className={`auth-tab ${portalRole === 'hospital' ? 'active' : ''}`} onClick={() => { setPortalRole('hospital'); setError(''); }} style={{ flex: 1, padding: '8px', border: 'none', background: portalRole === 'hospital' ? 'var(--success)' : 'transparent', color: '#fff', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '500' }}>Hospital</button>
            <button type="button" className={`auth-tab ${portalRole === 'admin' ? 'active' : ''}`} onClick={() => { setPortalRole('admin'); setError(''); }} style={{ flex: 1, padding: '8px', border: 'none', background: portalRole === 'admin' ? 'var(--accent-primary)' : 'transparent', color: '#fff', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '500' }}>Admin</button>
          </div>
        ) : (
          <div style={{ background: 'rgba(59, 130, 246, 0.1)', border: '1px solid var(--info)', padding: '12px', borderRadius: '8px', fontSize: '0.85rem', color: '#fff', textAlign: 'left', marginBottom: '20px', lineHeight: '1.4' }}>
            <strong>Citizen Account Registration</strong>
            <p style={{ margin: '4px 0 0 0', color: 'var(--text-secondary)' }}>Ambulance Driver and Hospital accounts are restricted. They can only be registered by a System Administrator.</p>
          </div>
        )}

        {error && <div style={{ color: '#ef4444', marginBottom: '15px', fontSize: '0.9rem', background: 'rgba(239, 68, 68, 0.1)', padding: '10px', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>{error}</div>}
        
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px', textAlign: 'left' }}>
          
          {/* Common Email & Password */}
          <div className="input-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Email Address</label>
            <input 
              type="email" 
              placeholder="name@example.com" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
              required 
            />
          </div>
          
          <div className="input-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Password</label>
            <input 
              type="password" 
              placeholder="••••••••" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
              required 
            />
          </div>

          {/* Conditional SignUp fields */}
          {!isLogin && (
            <>
              <div className="input-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  {portalRole === 'hospital' ? 'Hospital Name' : 'Full Name'}
                </label>
                <input 
                  type="text" 
                  placeholder={portalRole === 'hospital' ? 'City Emergency Hospital' : 'John Doe'} 
                  value={name} 
                  onChange={(e) => setName(e.target.value)}
                  className="input-field"
                  required 
                />
              </div>

              <div className="input-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Contact Phone Number</label>
                <input 
                  type="tel" 
                  placeholder="e.g. +1 555-0199" 
                  value={phoneNumber} 
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="input-field"
                  required 
                />
              </div>

              {/* Driver Details */}
              {portalRole === 'driver' && (
                <>
                  <div className="input-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Vehicle Plate Number</label>
                    <input 
                      type="text" 
                      placeholder="AMB-911-NY" 
                      value={vehicleNumber} 
                      onChange={(e) => setVehicleNumber(e.target.value)}
                      className="input-field"
                      required 
                    />
                  </div>
                  <div className="input-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Driving License Details</label>
                    <input 
                      type="text" 
                      placeholder="NY Class-A License e.g. D1099-2112" 
                      value={licenseDetails} 
                      onChange={(e) => setLicenseDetails(e.target.value)}
                      className="input-field"
                      required 
                    />
                  </div>
                </>
              )}

              {/* Hospital Details */}
              {portalRole === 'hospital' && (
                <>
                  <div className="input-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Hospital Street Address</label>
                    <input 
                      type="text" 
                      placeholder="123 Hospital Blvd, New York" 
                      value={address} 
                      onChange={(e) => setAddress(e.target.value)}
                      className="input-field"
                      required 
                    />
                  </div>
                  <div className="input-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>ER Hotline / Emergency Contact Number</label>
                    <input 
                      type="tel" 
                      placeholder="e.g. +1 555-0115" 
                      value={emergencyContact} 
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      className="input-field"
                      required 
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '15px' }}>
                    <div className="input-group" style={{ margin: 0, flex: 1 }}>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Total Beds</label>
                      <input 
                        type="number" 
                        value={totalBeds} 
                        onChange={(e) => setTotalBeds(e.target.value)}
                        className="input-field"
                        min="1"
                        required 
                      />
                    </div>
                    <div className="input-group" style={{ margin: 0, flex: 1 }}>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>ICU Beds</label>
                      <input 
                        type="number" 
                        value={icuBeds} 
                        onChange={(e) => setIcuBeds(e.target.value)}
                        className="input-field"
                        min="0"
                        required 
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '15px' }}>
                    <div className="input-group" style={{ margin: 0, flex: 1 }}>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Latitude</label>
                      <input 
                        type="number" 
                        step="0.000001"
                        value={lat} 
                        onChange={(e) => setLat(Number(e.target.value))}
                        className="input-field"
                        required 
                      />
                    </div>
                    <div className="input-group" style={{ margin: 0, flex: 1 }}>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Longitude</label>
                      <input 
                        type="number" 
                        step="0.000001"
                        value={lng} 
                        onChange={(e) => setLng(Number(e.target.value))}
                        className="input-field"
                        required 
                      />
                    </div>
                  </div>
                </>
              )}
            </>
          )}
          
          <button type="submit" className="btn btn-primary" style={{ marginTop: '15px', padding: '12px' }}>
            {isLogin ? `Access ${portalRole.charAt(0).toUpperCase() + portalRole.slice(1)} Portal` : 'Create Account'}
          </button>
        </form>
        
        <div style={{ marginTop: '20px', fontSize: '0.9rem' }}>
          {isLogin ? (
             portalRole === 'user' && (
               <p>Need a portal account? <span style={{color: 'var(--info)', cursor: 'pointer', fontWeight: '500'}} onClick={() => navigate('/signup')}>Sign up</span></p>
             )
          ) : (
             <p>Already have an account? <span style={{color: 'var(--info)', cursor: 'pointer', fontWeight: '500'}} onClick={() => navigate('/login')}>Login</span></p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Auth;
