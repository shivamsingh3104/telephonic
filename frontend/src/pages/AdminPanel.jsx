import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api } from '../api.js';

const I = {
  phone: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M3 5a2 2 0 012-2h2.5a1 1 0 01.9.55l1.1 2.2a1 1 0 01-.1 1.1L7.6 9a13 13 0 006.4 6.4l1.15-.8a1 1 0 011.1-.1l2.2 1.1a1 1 0 01.55.9V19a2 2 0 01-2 2h-1C9.7 21 3 14.3 3 6V5z"/></svg>',
  grid: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="20" height="20"><path stroke-linecap="round" stroke-linejoin="round" d="M3 4a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1V4zM13 4a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1h-6a1 1 0 01-1-1V4zM3 14a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1v-6zM13 14a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1h-6a1 1 0 01-1-1v-6z"/></svg>',
  users: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="20" height="20"><path stroke-linecap="round" stroke-linejoin="round" d="M17 21v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M15 3.5a4 4 0 010 7M23 21v-2a4 4 0 00-3-3.87M12 7a4 4 0 11-8 0 4 4 0 018 0z"/></svg>',
  widget: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="20" height="20"><path stroke-linecap="round" stroke-linejoin="round" d="M4 5a2 2 0 012-2h12a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V5zM8 9h8M8 13h5"/></svg>',
  call: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="20" height="20"><path stroke-linecap="round" stroke-linejoin="round" d="M3 5a2 2 0 012-2h2.5a1 1 0 01.9.55l1.1 2.2a1 1 0 01-.1 1.1L7.6 9a13 13 0 006.4 6.4l1.15-.8a1 1 0 011.1-.1l2.2 1.1a1 1 0 01.55.9V19a2 2 0 01-2 2h-1C9.7 21 3 14.3 3 6V5z"/></svg>',
  clock: '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" width="20" height="20"><path stroke-linecap="round" stroke-linejoin="round" d="M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2"/></svg>',
};

function Icon({ name }) {
  return <span dangerouslySetInnerHTML={{ __html: I[name] }} />;
}

const EVENT_LABELS = {
  'user.register': 'New user registered',
  'user.login': 'User logged in',
  'widget.create': 'Widget created',
  'call.offer': 'Incoming call',
  'call.answer': 'Call answered',
  'call.reject': 'Call rejected',
  'call.cancel': 'Call cancelled',
  'call.end': 'Call ended',
  'call.screenShare': 'Screen share',
};

const EVENT_COLORS = {
  'user.register': '#16a34a',
  'user.login': '#2563eb',
  'widget.create': '#7c3aed',
  'call.offer': '#d97706',
  'call.answer': '#16a34a',
  'call.reject': '#dc2626',
  'call.cancel': '#64748b',
  'call.end': '#0ea5e9',
  'call.screenShare': '#db2777',
};

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminPanel({ user: userProp }) {
  const navigate = useNavigate();
  const user = userProp || JSON.parse(localStorage.getItem('user') || '{}');

  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [widgets, setWidgets] = useState([]);
  const [events, setEvents] = useState([]);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('overview');
  const [live, setLive] = useState(false);

  const liveRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const [ov, us, wg, ev] = await Promise.all([
        api.adminOverview(),
        api.adminUsers(),
        api.adminWidgets(),
        api.adminEvents(),
      ]);
      setOverview(ov);
      setUsers(us.users || []);
      setWidgets(wg.widgets || []);
      setEvents(ev.events || []);
    } catch (e) {
      if (e.status === 403) navigate('/');
      else setErr('Could not load admin data: ' + e.message);
    }
  }, [navigate]);

  useEffect(() => {
    refresh();
    const s = io(api.serverUrl || undefined);
    s.on('connect', () => setLive(true));
    s.on('disconnect', () => setLive(false));
    s.on('admin:event', (evt) => {
      setEvents((prev) => [evt, ...prev].slice(0, 300));
      setOverview((prev) => {
        if (!prev) return prev;
        const next = { ...prev };
        if (evt.type === 'user.register') next.users += 1;
        if (evt.type === 'widget.create') next.widgets += 1;
        if (evt.type === 'call.end') {
          next.calls += 1;
          if ((evt.at || '').slice(0, 10) === new Date().toISOString().slice(0, 10)) next.callsToday += 1;
        }
        return next;
      });
    });
    return () => s.disconnect();
  }, [refresh]);

  const initials = (user.name || 'A').split(' ').map((s) => s[0]).join('').slice(0, 2).toUpperCase();

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  }

  function eventLine(e) {
    const label = EVENT_LABELS[e.type] || e.type;
    const who = e.email || e.userEmail || e.callerName || e.ownerEmail || '';
    const extra = e.durationSec != null ? ` · ${e.durationSec}s` : '';
    return (
      <div className="admin-event" key={e.id || e.at + Math.random()}>
        <span className="admin-event-dot" style={{ background: EVENT_COLORS[e.type] || '#64748b' }} />
        <span className="admin-event-label">{label}</span>
        {who && <span className="admin-event-who">{who}</span>}
        {e.widgetId && <span className="admin-event-widget">{e.widgetId}</span>}
        <span className="admin-event-time">{fmtTime(e.at)}</span>
        <span className="admin-event-extra">{extra}</span>
      </div>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-icon"><Icon name="phone" /></div>
          <div className="logo-name">Telephonic</div>
        </div>
        <div className="nav-item" onClick={() => navigate('/')}><Icon name="grid" /> Dashboard</div>
        <div className="nav-item active"><Icon name="users" /> Admin</div>
        <div className="side-footer">
          <div className="side-user">
            <div className="avatar">{initials}</div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{user.name}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>{user.email}</div>
            </div>
          </div>
          <button className="logout" onClick={logout}>Log out</button>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <div>
            <h1>Admin panel</h1>
            <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 4 }}>
              See who is using Telephonic and what is happening in real time.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className={'conn ' + (live ? 'on' : 'off')}>{live ? '● Live' : '○ Offline'}</span>
            <span className={'conn ' + (overview?.store?.usingFirestore ? 'on' : 'off')}>
              {overview?.store?.usingFirestore ? '● Firestore' : '● JSON db'}
            </span>
            <button className="btn btn-primary" onClick={refresh}>Refresh</button>
          </div>
        </div>

        {err && (
          <div className="empty">
            <p style={{ fontWeight: 700, color: '#dc2626' }}>{err}</p>
            <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={refresh}>Retry</button>
          </div>
        )}

        <div className="admin-tabs">
          <button className={'admin-tab' + (tab === 'overview' ? ' on' : '')} onClick={() => setTab('overview')}>Overview</button>
          <button className={'admin-tab' + (tab === 'users' ? ' on' : '')} onClick={() => setTab('users')}>Users ({users.length})</button>
          <button className={'admin-tab' + (tab === 'widgets' ? ' on' : '')} onClick={() => setTab('widgets')}>Widgets ({widgets.length})</button>
          <button className={'admin-tab' + (tab === 'activity' ? ' on' : '')} onClick={() => setTab('activity')}>Activity ({events.length})</button>
        </div>

        {tab === 'overview' && (
          <div className="admin-stats">
            <div className="admin-stat">
              <div className="admin-stat-icon"><Icon name="users" /></div>
              <div>
                <div className="admin-stat-num">{overview?.users ?? '…'}</div>
                <div className="admin-stat-label">Registered users</div>
              </div>
            </div>
            <div className="admin-stat">
              <div className="admin-stat-icon" style={{ color: '#7c3aed', background: '#f5f3ff' }}><Icon name="widget" /></div>
              <div>
                <div className="admin-stat-num">{overview?.widgets ?? '…'}</div>
                <div className="admin-stat-label">Call widgets</div>
              </div>
            </div>
            <div className="admin-stat">
              <div className="admin-stat-icon" style={{ color: '#0ea5e9', background: '#f0f9ff' }}><Icon name="call" /></div>
              <div>
                <div className="admin-stat-num">{overview?.calls ?? '…'}</div>
                <div className="admin-stat-label">Calls ended</div>
              </div>
            </div>
            <div className="admin-stat">
              <div className="admin-stat-icon" style={{ color: '#d97706', background: '#fffbeb' }}><Icon name="clock" /></div>
              <div>
                <div className="admin-stat-num">{overview?.callsToday ?? '…'}</div>
                <div className="admin-stat-label">Calls today</div>
              </div>
            </div>
            <div className="admin-stat">
              <div className="admin-stat-icon" style={{ color: '#2563eb', background: '#eff6ff' }}><Icon name="users" /></div>
              <div>
                <div className="admin-stat-num">{overview?.totalLogins ?? '…'}</div>
                <div className="admin-stat-label">Total logins</div>
              </div>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="admin-card">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Widgets</th>
                  <th>Logins</th>
                  <th>Joined</th>
                  <th>Last login</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.name}</td>
                    <td className="mono">{u.email}</td>
                    <td>{u.email === 'admin11@gmail.com' ? <span className="pill audio">Admin</span> : <span className="pill video">User</span>}</td>
                    <td className="mono">{u.widgetCount ?? 0}</td>
                    <td className="mono">{u.loginCount ?? 0}</td>
                    <td>{fmtTime(u.createdAt)}</td>
                    <td>{fmtTime(u.lastLoginAt)}</td>
                  </tr>
                ))}
                {!users.length && (
                  <tr><td colSpan={7} style={{ color: 'var(--muted)', textAlign: 'center', padding: 24 }}>No users yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'widgets' && (
          <div className="admin-card">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Widget id</th>
                  <th>Owner</th>
                  <th>Call types</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {widgets.map((w) => {
                  const owner = users.find((u) => u.id === w.ownerId);
                  return (
                    <tr key={w.id}>
                      <td>{w.name}</td>
                      <td className="mono">{w.id}</td>
                      <td>{owner ? owner.email : '—'}</td>
                      <td>
                        <div className="pills">
                          {w.callTypes?.includes('audio') && <span className="pill audio">Voice</span>}
                          {w.callTypes?.includes('video') && <span className="pill video">Video</span>}
                        </div>
                      </td>
                      <td>{fmtTime(w.createdAt)}</td>
                    </tr>
                  );
                })}
                {!widgets.length && (
                  <tr><td colSpan={5} style={{ color: 'var(--muted)', textAlign: 'center', padding: 24 }}>No widgets yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'activity' && (
          <div className="admin-card">
            <div className="admin-events">
              {events.map(eventLine)}
              {!events.length && (
                <p style={{ color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                  No activity yet — calls and logins will appear here live.
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
