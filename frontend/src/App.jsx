import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import AdminPanel from './pages/AdminPanel.jsx';
import { api } from './api.js';

function RequireAuth({ children }) {
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || '{}'));
  useEffect(() => {
    if (token) {
      api
        .me()
        .then(({ user }) => {
          localStorage.setItem('user', JSON.stringify(user));
          setUser(user);
        })
        .catch((e) => {
          if (e.status === 401) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            navigate('/login');
          }
        });
    }
  }, [token, navigate]);
  if (!token) return <Navigate to="/login" replace />;
  return typeof children === 'function' ? children(user) : children;
}

function AdminGate({ children }) {
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  if (user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            {(user) => <Dashboard user={user} />}
          </RequireAuth>
        }
      />
      <Route
        path="/admin"
        element={
          <RequireAuth>
            {(user) => (
              <AdminGate>
                <AdminPanel user={user} />
              </AdminGate>
            )}
          </RequireAuth>
        }
      />
    </Routes>
  );
}
