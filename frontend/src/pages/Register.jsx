import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';

const check = (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" width="16" height="16">
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
  </svg>
);
const phone = (
  <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" width="18" height="18">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h2.5a1 1 0 01.9.55l1.1 2.2a1 1 0 01-.1 1.1L7.6 9a13 13 0 006.4 6.4l1.15-.8a1 1 0 011.1-.1l2.2 1.1a1 1 0 01.55.9V19a2 2 0 01-2 2h-1C9.7 21 3 14.3 3 6V5z" />
  </svg>
);

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      const { token, user } = await api.register({ name, email, password });
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="auth">
      <div className="auth-brand">
        <div className="auth-logo">
          <div className="auth-logo-icon">{phone}</div>
          <span>Telephonic</span>
        </div>
        <div className="auth-brand-inner">
          <h1 className="auth-tagline">Start in 2 minutes.<br />No setup needed.</h1>
          <p className="auth-sub">Create an account, configure a widget, copy the JS code — done. Visitor calls will ring in your dashboard.</p>
          <div className="auth-feats">
            <div className="auth-feat">
              <div className="auth-feat-badge">{check}</div>
              Real-time WebRTC voice &amp; video calls
            </div>
            <div className="auth-feat">
              <div className="auth-feat-badge">{check}</div>
              One-line embed code — works on any website
            </div>
            <div className="auth-feat">
              <div className="auth-feat-badge">{check}</div>
              Free, no install, no signup fees
            </div>
          </div>
        </div>
      </div>

      <div className="auth-form">
        <div className="auth-card">
          <h2>Create account</h2>
          <p className="auth-hint">To create your call widget</p>
          <form onSubmit={submit}>
            <div className="auth-form-fields">
              <div>
                <label className="auth-label">Name</label>
                <input
                  className="auth-input"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="auth-label">Email</label>
                <input
                  className="auth-input"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="auth-label">Password</label>
                <input
                  className="auth-input"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              {error && <p className="auth-error">{error}</p>}
              <button className="auth-btn" type="submit">Register</button>
            </div>
          </form>
          <p className="auth-footer">
            Already have an account? <Link to="/login" className="auth-link">Login</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
