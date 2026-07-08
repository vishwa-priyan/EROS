import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import axios from 'axios';
import { User, Ambulance, Building2, ShieldCheck, ArrowRight, Heart, Clock } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const socket = io(API, { autoConnect: false });

const Landing = () => {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const token = localStorage.getItem('token');

  const [stats, setStats] = useState([
    { label: 'Emergencies Handled', value: 12458, icon: Heart, color: '#e53e3e' },
    { label: 'Avg Response Time', value: 263, icon: Clock, color: '#0366d6' },
    { label: 'Active Ambulances', value: 287, icon: Ambulance, color: '#d97706' },
    { label: 'Hospitals Connected', value: 45, icon: Building2, color: '#22863a' }
  ]);

  const [isFetching, setIsFetching] = useState(false);

  const features = [
    {
      title: 'Real-Time Dispatch',
      description: 'Instant ambulance routing and GPS tracking for emergencies.'
    },
    {
      title: 'Hospital Integration',
      description: 'Live bed availability and patient intake management across networks.'
    },
    {
      title: 'Driver Management',
      description: 'Availability tracking and performance analytics for ambulance teams.'
    },
    {
      title: 'Central Analytics',
      description: 'Organization-wide statistics and emergency response metrics dashboard.'
    }
  ];

  const portals = [
    {
      title: 'Emergency Requester',
      description: 'Request help and track ambulance in real-time.',
      icon: <User size={40} color='#ffffff' />,
      path: '/user',
      role: 'user',
      bgColor: '#0366d6'
    },
    {
      title: 'Ambulance Driver',
      description: 'Manage shifts and receive dispatch requests.',
      icon: <Ambulance size={40} color='#ffffff' />,
      path: '/driver',
      role: 'driver',
      bgColor: '#d97706'
    },
    {
      title: 'Hospital Admin',
      description: 'Monitor bed capacity and patient intake.',
      icon: <Building2 size={40} color='#ffffff' />,
      path: '/hospital',
      role: 'hospital',
      bgColor: '#22863a'
    },
    {
      title: 'System Administrator',
      description: 'Oversee entire network and analytics.',
      icon: <ShieldCheck size={40} color='#ffffff' />,
      path: '/admin',
      role: 'admin',
      bgColor: '#e53e3e'
    }
  ];

  const handlePortalClick = (portal) => {
    const target = token && user && user.role === portal.role ? portal.path : '/login';
    window.open(target, '_blank', 'noopener,noreferrer');
  };

  const updateMockStats = () => {
    setStats((prevStats) => prevStats.map((stat) => {
      if (stat.label === 'Emergencies Handled') return { ...stat, value: stat.value + Math.floor(Math.random() * 3) };
      if (stat.label === 'Avg Response Time') {
        const next = Math.max(180, Math.min(420, stat.value + (Math.random() > 0.5 ? 1 : -1)));
        return { ...stat, value: next };
      }
      if (stat.label === 'Active Ambulances') return { ...stat, value: Math.max(220, Math.min(320, stat.value + (Math.random() > 0.5 ? 1 : -1))) };
      if (stat.label === 'Hospitals Connected') return { ...stat, value: Math.max(40, Math.min(50, stat.value + (Math.random() > 0.7 ? 1 : 0))) };
      return stat;
    }));
  };

  useEffect(() => {
    socket.connect();
    if (token && user && user.role === 'admin') {
      fetchAdminStats();
      socket.on('admin_emergency_update', fetchAdminStats);
      socket.on('driver_status_changed', fetchAdminStats);
      socket.on('hospital_inventory_update', fetchAdminStats);
    }

    const interval = setInterval(() => {
      if (token && user && user.role === 'admin') {
        fetchAdminStats();
      } else {
        updateMockStats();
      }
    }, 8000);

    return () => {
      clearInterval(interval);
      socket.off('admin_emergency_update', fetchAdminStats);
      socket.off('driver_status_changed', fetchAdminStats);
      socket.off('hospital_inventory_update', fetchAdminStats);
      socket.disconnect();
    };
  }, []);

  const sectionStyle = {
    background: '#0f1115',
    padding: '60px 20px',
    color: '#ffffff',
    borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
  };

  const cardStyle = {
    background: '#ffffff',
    border: '1px solid rgba(226, 232, 240, 0.5)',
    borderRadius: '16px',
    padding: '32px 24px',
    minHeight: '220px',
    boxShadow: '0 12px 30px rgba(0, 0, 0, 0.12)'
  };

  const statsSectionTitle = isFetching ? 'Live Performance Overview' : 'System-Wide Performance';

  const fetchAdminStats = async () => {
    if (!token) return;
    setIsFetching(true);
    try {
      const res = await axios.get(`${API}/api/admin/stats`, { headers: { Authorization: `Bearer ${token}` } });
      const data = res.data || {};
      setStats((prev) => prev.map((stat) => {
        if (stat.label === 'Emergencies Handled') return { ...stat, value: data.total_emergencies ?? stat.value };
        if (stat.label === 'Avg Response Time') return { ...stat, value: data.avg_response_time ?? stat.value };
        if (stat.label === 'Active Ambulances') return { ...stat, value: data.active_drivers ?? stat.value };
        if (stat.label === 'Hospitals Connected') return { ...stat, value: data.hospitals_connected ?? data.available_beds ?? stat.value };
        return stat;
      }));
    } catch (err) {
      console.error('Failed to fetch admin stats:', err);
    } finally {
      setIsFetching(false);
    }
  };

  const formatStatValue = (stat) => {
    const v = stat.value || 0;
    if (stat.label === 'Avg Response Time') return `${v}s`;
    if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`;
    if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
    return v;
  };

  return (
    <div style={{ background: '#0f1115', color: '#ffffff', overflow: 'hidden' }}>
      <section style={{ ...sectionStyle, background: 'linear-gradient(135deg, #0f1115 0%, #111827 55%, #0d2847 100%)', position: 'relative' }}>
        <div style={{ position: 'absolute', top: '-35%', right: '-10%', width: '560px', height: '560px', background: 'radial-gradient(circle, rgba(3, 102, 214, 0.22) 0%, transparent 70%)', borderRadius: '50%', zIndex: 0 }} />
        <div style={{ position: 'absolute', bottom: '-25%', left: '-5%', width: '460px', height: '460px', background: 'radial-gradient(circle, rgba(229, 62, 62, 0.18) 0%, transparent 70%)', borderRadius: '50%', zIndex: 0 }} />
        <div style={{ position: 'relative', zIndex: 1, maxWidth: '900px', margin: '0 auto' }}>
          <p style={{ color: '#60a5fa', textTransform: 'uppercase', letterSpacing: '0.2em', fontWeight: '700', marginBottom: '24px' }}>
            Emergency response intelligence
          </p>
          <h1 style={{ fontSize: '3.5rem', fontWeight: '800', color: '#ffffff', marginBottom: '20px', lineHeight: '1.1' }}>
            Enterprise response coordination for every mission.
          </h1>
          <p style={{ fontSize: '1.2rem', color: '#cbd5e1', marginBottom: '40px', lineHeight: '1.75', maxWidth: '780px', marginLeft: 'auto', marginRight: 'auto' }}>
            Monitor ambulance movement, hospital capacity, and emergency flow in one secure platform. Every section now shares a strong layout and unified background.
          </p>
          <div style={{ display: 'flex', gap: '16px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button onClick={() => navigate('/login')} style={{ background: 'linear-gradient(90deg, #0366d6, #0051d5)', color: 'white', border: 'none', padding: '16px 40px', fontSize: '1.05rem', fontWeight: '600', borderRadius: '10px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '10px', boxShadow: '0 20px 48px rgba(3, 102, 214, 0.2)' }}>
              Login to Portal <ArrowRight size={20} />
            </button>
          </div>
        </div>
      </section>

      <section style={sectionStyle}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
            <div>
              <h2 style={{ fontSize: '2.25rem', fontWeight: '700', color: '#ffffff', marginBottom: '8px' }}>
                {statsSectionTitle}
              </h2>
              <p style={{ color: '#94a3b8', maxWidth: '700px', lineHeight: '1.7' }}>
                Live figures refresh automatically and reflect ongoing emergency coordination activity across the platform.
              </p>
            </div>
            <div style={{ minWidth: '160px', padding: '14px 18px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '14px' }}>
              <p style={{ color: '#94a3b8', fontSize: '0.95rem' }}>Updated every 8 seconds</p>
              <p style={{ color: '#ffffff', fontWeight: '600', fontSize: '1rem', marginTop: '6px' }}>{isFetching ? 'Fetching data…' : 'Realtime'}</p>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '24px' }}>
            {stats.map((stat, index) => {
              const Icon = stat.icon;
              return (
                <div key={index} style={cardStyle}>
                  <div style={{ width: '56px', height: '56px', background: stat.color + '15', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px' }}>
                    <Icon size={28} color={stat.color} />
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: '700', color: '#0f172a', marginBottom: '10px' }}>
                    {formatStatValue(stat)}
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: '600', color: '#475569' }}>
                    {stat.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section style={sectionStyle}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: '50px' }}>
            <h2 style={{ fontSize: '2.25rem', fontWeight: '700', color: '#ffffff', marginBottom: '12px' }}>
              Powerful Features
            </h2>
            <p style={{ color: '#94a3b8', maxWidth: '760px', lineHeight: '1.75' }}>
              EROS gives your organization a single command center for incident flow, driver logistics, hospital readiness, and analytics.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px' }}>
            {features.map((feature, index) => (
              <div key={index} style={{ background: '#111827', borderRadius: '16px', border: '1px solid rgba(255,255,255,0.08)', padding: '28px', minHeight: '220px', boxShadow: '0 18px 40px rgba(0, 0, 0, 0.18)' }}>
                <h3 style={{ fontSize: '1.2rem', fontWeight: '700', color: '#ffffff', marginBottom: '16px' }}>
                  {feature.title}
                </h3>
                <p style={{ color: '#cbd5e1', lineHeight: '1.75', fontSize: '0.95rem' }}>
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={sectionStyle}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: '50px' }}>
            <h2 style={{ fontSize: '2.25rem', fontWeight: '700', color: '#ffffff', marginBottom: '12px' }}>
              Role-Based Portals
            </h2>
            <p style={{ color: '#94a3b8', maxWidth: '760px', lineHeight: '1.75' }}>
              Access the right experience for end users, drivers, hospital staff, and administrators.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '24px' }}>
            {portals.map((portal, index) => (
              <div key={index} onClick={() => handlePortalClick(portal)} style={{ background: `linear-gradient(135deg, ${portal.bgColor}1f 0%, ${portal.bgColor}12 35%, #0f1115 100%)`, border: `1px solid ${portal.bgColor}44`, borderRadius: '20px', overflow: 'hidden', cursor: 'pointer', transition: 'transform 0.25s ease, box-shadow 0.25s ease', boxShadow: `0 24px 48px ${portal.bgColor}20` }}
              onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 30px 60px rgba(0, 0, 0, 0.28)'; e.currentTarget.style.transform = 'translateY(-10px)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.boxShadow = `0 24px 48px ${portal.bgColor}20`; e.currentTarget.style.transform = 'translateY(0)'; }}>
                <div style={{ background: portal.bgColor, height: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {portal.icon}
                </div>
                <div style={{ padding: '24px', background: 'rgba(15, 17, 22, 0.88)' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: '700', color: '#ffffff', marginBottom: '10px' }}>
                    {portal.title}
                  </h3>
                  <p style={{ fontSize: '0.95rem', color: '#cbd5e1', marginBottom: '20px', lineHeight: '1.7' }}>
                    {portal.description}
                  </p>
                  <button type="button" style={{ width: '100%', background: portal.bgColor, border: `2px solid ${portal.bgColor}`, color: '#ffffff', padding: '12px 16px', borderRadius: '10px', fontWeight: '700', cursor: 'pointer', fontSize: '0.95rem' }} onClick={() => handlePortalClick(portal)}>
                    Access Portal
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

    </div>
  );
};

export default Landing;