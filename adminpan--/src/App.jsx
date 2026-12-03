import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api';
import './App.css';

const TABS = ['Dashboard', 'Users', 'KYC Review', 'Transactions', 'Logs'];

function Login({ onLogin }) {
  const [email, setEmail] = useState('alex.rivera@example.com');
  const [password, setPassword] = useState('demo123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api('auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <h1>Admin Panel</h1>
        <p className="muted">Sign in with an admin account</p>
        <label>Email</label>
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        <label>Password</label>
        <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
        {error && <div className="error">{error}</div>}
        <button type="submit" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('Dashboard');
  const [users, setUsers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logQuery, setLogQuery] = useState('');
  const [logStatus, setLogStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (getToken()) {
      api('auth/me')
        .then((data) => setUser(data))
        .catch(() => setToken(null));
    }
  }, []);

  async function loadUsers() {
    setLoading(true);
    setError('');
    try {
      const data = await api('admin/users');
      setUsers(data.users || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadTransactions() {
    setLoading(true);
    setError('');
    try {
      const data = await api('admin/transactions');
      setTransactions(data.transactions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadLogs() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (logQuery) params.set('q', logQuery);
      if (logStatus) params.set('status', logStatus);
      params.set('format', 'json');
      const data = await api(`admin/logs?${params.toString()}`);
      setLogs(data.entries || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (tab === 'Users' || tab === 'KYC Review') loadUsers();
    if (tab === 'Transactions') loadTransactions();
    if (tab === 'Logs') loadLogs();
    if (tab === 'Dashboard') {
      loadUsers();
      loadTransactions();
      loadLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user]);

  async function decideKyc(userId, status, tier) {
    try {
      await api('admin/kyc/decide', {
        method: 'POST',
        body: { userId, status, tier },
      });
      await loadUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  function logout() {
    setToken(null);
    setUser(null);
    setUsers([]);
    setTransactions([]);
    setLogs([]);
  }

  if (!user && !getToken()) {
    return <Login onLogin={setUser} />;
  }

  if (!user && getToken()) {
    return <div className="loading">Loading session…</div>;
  }

  const pendingKyc = users.filter(
    (u) => u.kyc_status !== 'verified' || !u.kyc_document_url
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">Admin Panel</div>
        <div className="user-chip">{user?.name || user?.email}</div>
        {TABS.map((t) => (
          <button
            key={t}
            className={tab === t ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
        <button className="nav-btn logout" onClick={logout}>
          Log out
        </button>
      </aside>

      <main className="content">
        <header className="content-header">
          <h2>{tab}</h2>
          {loading && <span className="muted">Loading…</span>}
        </header>
        {error && <div className="error">{error}</div>}

        {tab === 'Dashboard' && (
          <div>
            <div className="stats-grid">
              <StatCard label="Users" value={users.length} />
              <StatCard label="Transactions" value={transactions.length} />
              <StatCard label="Pending KYC" value={pendingKyc.length} />
              <StatCard label="Log entries" value={logs.length} />
            </div>
            <h3>Recent transactions</h3>
            <TransactionTable rows={transactions.slice(0, 8)} />
          </div>
        )}

        {tab === 'Users' && <UserTable users={users} />}

        {tab === 'KYC Review' && (
          <div>
            <p className="muted">
              Review submitted ID documents and approve or reject KYC.
            </p>
            <KycTable users={users} onDecide={decideKyc} />
          </div>
        )}

        {tab === 'Transactions' && <TransactionTable rows={transactions} />}

        {tab === 'Logs' && (
          <div>
            <div className="filters">
              <input
                placeholder="Search route / message / UA"
                value={logQuery}
                onChange={(e) => setLogQuery(e.target.value)}
              />
              <select value={logStatus} onChange={(e) => setLogStatus(e.target.value)}>
                <option value="">All statuses</option>
                {['200', '400', '401', '404', '500'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button onClick={loadLogs}>Filter</button>
            </div>
            <LogTable rows={logs} />
          </div>
        )}
      </main>
    </div>
  );
}

function UserTable({ users }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Tag</th>
            <th>KYC</th>
            <th>Tier</th>
            <th>Wallets</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{u.revtag}</td>
              <td>
                <span className={`badge ${u.kyc_status}`}>{u.kyc_status}</span>
              </td>
              <td>{u.tier}</td>
              <td>
                {(u.wallets || [])
                  .map((w) => `${w.currency}: ${(w.balance_minor / 100).toFixed(2)}`)
                  .join(', ')}
              </td>
              <td>{u.created_at}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KycTable({ users, onDecide }) {
  const [tiers, setTiers] = useState({});
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>User</th>
            <th>Email</th>
            <th>Status</th>
            <th>Document</th>
            <th>Tier</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>
                <span className={`badge ${u.kyc_status}`}>{u.kyc_status}</span>
              </td>
              <td>
                {u.kyc_document_url ? (
                  <a href={u.kyc_document_url} target="_blank" rel="noreferrer">
                    View
                  </a>
                ) : (
                  '—'
                )}
              </td>
              <td>
                <select
                  value={tiers[u.id] || u.tier || 'Standard'}
                  onChange={(e) =>
                    setTiers((prev) => ({ ...prev, [u.id]: e.target.value }))
                  }
                >
                  {['Basic', 'Standard', 'Premium'].map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </td>
              <td className="actions">
                <button onClick={() => onDecide(u.id, 'verified', tiers[u.id] || u.tier || 'Standard')}>
                  Approve
                </button>
                <button className="danger" onClick={() => onDecide(u.id, 'rejected', 'Standard')}>
                  Reject
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TransactionTable({ rows }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>User</th>
            <th>Title</th>
            <th>Category</th>
            <th>Type</th>
            <th>Status</th>
            <th>Amount</th>
            <th>Currency</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id || t.transaction_uid}>
              <td>{t.created_at}</td>
              <td>{t.user_name || t.user_email || t.user_id}</td>
              <td>{t.title}</td>
              <td>{t.category}</td>
              <td>{t.type}</td>
              <td>{t.status}</td>
              <td>{(t.amount_minor / 100).toFixed(2)}</td>
              <td>{t.currency}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LogTable({ rows }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Method</th>
            <th>Route</th>
            <th>Status</th>
            <th>Message</th>
            <th>IP</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e, i) => (
            <tr key={i}>
              <td>{e.time}</td>
              <td>{e.method}</td>
              <td className="mono">{e.route}</td>
              <td>
                <span className={`badge status-${Math.floor((e.status || 0) / 100)}`}>
                  {e.status}
                </span>
              </td>
              <td className="msg">{e.message}</td>
              <td>{e.ip}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
