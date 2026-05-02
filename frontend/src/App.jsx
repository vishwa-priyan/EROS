import React from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate, useNavigate } from 'react-router-dom';
import Landing from './pages/Landing';
import Auth from './pages/Auth';
import UserPortal from './pages/UserPortal';
import DriverPortal from './pages/DriverPortal';
import HospitalPortal from './pages/HospitalPortal';
import AdminPortal from './pages/AdminPortal';
import { Activity, LogOut } from 'lucide-react';

// Protected Route wrapper
const ProtectedRoute = ({ children, allowedRole }) => {
  const token = localStorage.getItem('token');
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }
  if (allowedRole && user.role !== allowedRole) {
    return <Navigate to={`/${user.role}`} replace />;
  }
  return children;
};

const NavBar = () => {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const token = localStorage.getItem('token');

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  return (
    <nav className="nav-bar">
      <Link to="/" className="nav-logo">
        <Activity color="#ef4444" size={28} />
        EROS<span>System</span>
      </Link>
      <div className="nav-links" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {token && user ? (
          <>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              <span className={`badge badge-${user.role === 'admin' ? 'danger' : user.role === 'driver' ? 'warning' : user.role === 'hospital' ? 'success' : 'info'}`}>
                {user.role}
              </span>
              <span style={{ marginLeft: '8px' }}>{user.name}</span>
            </span>
            <button onClick={handleLogout} className="btn btn-outline" style={{ padding: '8px 16px', fontSize: '0.9rem' }}>
              <LogOut size={16} /> Logout
            </button>
          </>
        ) : (
          <>
            <Link to="/login" className="btn btn-outline" style={{ padding: '8px 16px', fontSize: '0.9rem' }}>Login</Link>
            <Link to="/signup" className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '0.9rem' }}>Sign Up</Link>
          </>
        )}
      </div>
    </nav>
  );
};

function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <NavBar />
        <main className="container page-wrapper">
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Auth isLogin={true} />} />
            <Route path="/signup" element={<Auth isLogin={false} />} />
            <Route path="/user" element={
              <ProtectedRoute allowedRole="user">
                <UserPortal />
              </ProtectedRoute>
            } />
            <Route path="/driver" element={
              <ProtectedRoute allowedRole="driver">
                <DriverPortal />
              </ProtectedRoute>
            } />
            <Route path="/hospital" element={
              <ProtectedRoute allowedRole="hospital">
                <HospitalPortal />
              </ProtectedRoute>
            } />
            <Route path="/admin" element={
              <ProtectedRoute allowedRole="admin">
                <AdminPortal />
              </ProtectedRoute>
            } />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;
