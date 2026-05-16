import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Activity } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const Auth = ({ isLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (isLogin) {
        const res = await axios.post(`${API}/api/auth/login`, { email, password });
        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        navigate('/' + res.data.user.role);
      } else {
        await axios.post(`${API}/api/auth/signup`, { name, email, password });
        navigate('/login');
      }
    } catch (err) {
      setError(err.response?.data?.error || 'An error occurred');
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', justifyContent: 'center', marginTop: '4rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '400px', padding: '30px', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
          <Activity color="#ef4444" size={48} />
        </div>
        <h2 style={{ marginBottom: '20px' }}>{isLogin ? 'Welcome Back' : 'Create an Account'}</h2>
        
        {error && <div style={{ color: '#ef4444', marginBottom: '15px' }}>{error}</div>}
        
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          {!isLogin && (
            <input 
              type="text" 
              placeholder="Full Name" 
              value={name} 
              onChange={(e) => setName(e.target.value)}
              className="input-field"
              required 
            />
          )}
          <input 
            type="email" 
            placeholder="Email Address" 
            value={email} 
            onChange={(e) => setEmail(e.target.value)}
            className="input-field"
            required 
          />
          <input 
            type="password" 
            placeholder="Password" 
            value={password} 
            onChange={(e) => setPassword(e.target.value)}
            className="input-field"
            required 
          />
          <button type="submit" className="btn btn-primary" style={{ marginTop: '10px' }}>
            {isLogin ? 'Login' : 'Sign Up'}
          </button>
        </form>
        
        <div style={{ marginTop: '20px', fontSize: '0.9rem' }}>
          {isLogin ? (
             <p>Don't have an account? <span style={{color: '#3b82f6', cursor: 'pointer'}} onClick={() => navigate('/signup')}>Sign up</span></p>
          ) : (
             <p>Already have an account? <span style={{color: '#3b82f6', cursor: 'pointer'}} onClick={() => navigate('/login')}>Login</span></p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Auth;
