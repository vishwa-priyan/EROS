import React from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Ambulance, Building2, ShieldCheck, ArrowRight } from 'lucide-react';

const Landing = () => {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const token = localStorage.getItem('token');

  const portals = [
    {
      title: "End User Portal",
      description: "Request emergency assistance and track ambulance in real-time.",
      icon: <User size={48} color="#3b82f6" />,
      path: "/user",
      role: "user",
      gradient: "linear-gradient(135deg, rgba(59,130,246,0.15), rgba(59,130,246,0.02))"
    },
    {
      title: "Driver Portal",
      description: "Receive dispatch, manage availability, and view trip history.",
      icon: <Ambulance size={48} color="#f59e0b" />,
      path: "/driver",
      role: "driver",
      gradient: "linear-gradient(135deg, rgba(245,158,11,0.15), rgba(245,158,11,0.02))"
    },
    {
      title: "Hospital Portal",
      description: "Manage bed inventory and patient intake dashboard.",
      icon: <Building2 size={48} color="#10b981" />,
      path: "/hospital",
      role: "hospital",
      gradient: "linear-gradient(135deg, rgba(16,185,129,0.15), rgba(16,185,129,0.02))"
    },
    {
      title: "Admin Dashboard",
      description: "System overview, manage drivers & hospitals, central control.",
      icon: <ShieldCheck size={48} color="#ef4444" />,
      path: "/admin",
      role: "admin",
      gradient: "linear-gradient(135deg, rgba(239,68,68,0.15), rgba(239,68,68,0.02))"
    }
  ];

  const handlePortalClick = (portal) => {
    if (token && user && user.role === portal.role) {
      navigate(portal.path);
    } else {
      navigate('/login');
    }
  };

  return (
    <div className="animate-fade-in" style={{ textAlign: 'center', marginTop: '4rem' }}>
      <h1>Welcome to EROS</h1>
      <p style={{ fontSize: '1.2rem', maxWidth: '600px', margin: '0 auto 3rem auto' }}>
        Emergency Response Optimization System. Select your role portal below, or sign up to get started.
      </p>
      
      {!token && (
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginBottom: '3rem' }}>
          <button className="btn btn-primary" style={{ padding: '14px 32px', fontSize: '1.1rem' }} onClick={() => navigate('/signup')}>
            Create Account <ArrowRight size={20} />
          </button>
          <button className="btn btn-outline" style={{ padding: '14px 32px', fontSize: '1.1rem' }} onClick={() => navigate('/login')}>
            Login
          </button>
        </div>
      )}

      {token && user && (
        <div style={{ marginBottom: '2rem' }}>
          <button className="btn btn-primary" style={{ padding: '14px 32px', fontSize: '1.1rem' }} onClick={() => navigate('/' + user.role)}>
            Go to My Portal <ArrowRight size={20} />
          </button>
        </div>
      )}
      
      <div className="grid-2" style={{ maxWidth: '900px', margin: '0 auto' }}>
        {portals.map((portal, index) => (
          <div 
            key={index} 
            className="glass-panel" 
            style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '16px', background: portal.gradient }}
            onClick={() => handlePortalClick(portal)}
          >
            <div style={{ padding: '20px', background: 'rgba(255,255,255,0.05)', borderRadius: '50%', marginBottom: '10px' }}>
              {portal.icon}
            </div>
            <h2>{portal.title}</h2>
            <p>{portal.description}</p>
            <button className="btn btn-outline" style={{ marginTop: '10px', width: '100%' }}>
              Access Portal
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Landing;
