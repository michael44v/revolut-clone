import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Users, TableProperties, Activity, IdCard, Bitcoin, CreditCard, ScrollText,
  Shield, Menu, X, LogOut, Bell, Wallet, Pencil, Trash2, Ban, RefreshCw, CircleCheck,
  CircleX, Plus, Undo2, CircleAlert, RadioTower, Database, Mail, Send, Paperclip, Phone, MessageCircle,
  Inbox as InboxIcon, Reply, ArrowLeft, MessagesSquare, UserRound, BadgeCheck, Bot,
} from 'lucide-react';
import { api, apiUpload, getToken, setToken } from './api';
import './App.css';

const TABS = [
  { key: 'Dashboard', icon: LayoutDashboard },
  { key: 'Users', icon: Users },
  { key: 'Tables', icon: TableProperties },
  { key: 'Metrics', icon: Activity },
  { key: 'KYC Review', icon: IdCard },
  { key: 'Crypto Deposits', icon: Bitcoin },
  { key: 'Pending Transfers', icon: Send },
  { key: 'Transactions', icon: CreditCard },
  { key: 'Mailer', icon: Mail },
  { key: 'Inbox', icon: InboxIcon },
  { key: 'Messages', icon: MessagesSquare },
  { key: 'Support settings', icon: Phone },
  { key: 'Logs', icon: ScrollText },
];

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
      if (!data.user?.isAdmin) {
        throw new Error('Admin access required');
      }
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
        <div className="login-logo"><Shield size={40} /></div>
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

function StatCard({ label, value, icon, accent }) {
  return (
    <div className={`stat-card ${accent ? 'accent' : ''}`}>
      <div className="stat-icon">{icon}</div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
      </div>
    </div>
  );
}

function Skeleton({ width = '100%', height = 16, style }) {
  return <div className="skeleton" style={{ width, height, ...style }} />;
}

// Shared pager bar: "Page X of Y · N items · [per page]  [Previous] [Next]"
function Pager({ page, totalPages, total, perPage, onPage, onPerPage, busy }) {
  return (
    <div className="pagination">
      <span className="muted">
        Page {page} of {totalPages} · {total} item{total === 1 ? '' : 's'}
      </span>
      <select
        value={perPage}
        onChange={(e) => onPerPage(Number(e.target.value))}
        disabled={busy}
        aria-label="Rows per page"
      >
        {[10, 25, 50, 100].map((n) => (
          <option key={n} value={n}>{n} per page</option>
        ))}
      </select>
      <button type="button" onClick={() => onPage(page - 1)} disabled={busy || page <= 1}>
        Previous
      </button>
      <button type="button" onClick={() => onPage(page + 1)} disabled={busy || page >= totalPages}>
        Next
      </button>
    </div>
  );
}

function readableValue(col, val) {
  const c = String(col || '').toLowerCase();
  if (val === null || val === undefined || val === '') return '—';
  if (c.includes('is_admin') || c === 'admin' || c.includes('role')) {
    if (val === 0 || val === 1 || val === '0' || val === '1' || typeof val === 'boolean') {
      return val == 1 || val === true ? 'Admin' : 'User';
    }
    return String(val);
  }
  if (c.includes('is_demo')) return val == 1 || val === true ? 'Demo' : 'Real';
  if (c.includes('suspended')) return val == 1 || val === true ? 'Suspended' : 'Active';
  if (c.includes('verified') || c.includes('kyc_status')) {
    if (val === 0 || val === 1 || val === '0' || val === '1') return val == 1 ? 'Verified' : 'Unverified';
  }
  if (c === 'status' && (val === 0 || val === 1 || val === '0' || val === '1')) {
    return val == 1 ? 'Active' : 'Inactive';
  }
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (val === 0 || val === 1 || val === '0' || val === '1') {
    if (c.startsWith('is_') || c.endsWith('_flag') || c.includes('active') || c.includes('enabled') || c.includes('admin')) {
      return val == 1 ? 'Yes' : 'No';
    }
  }
  return String(val);
}

export default function App() {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('Dashboard');
  const [users, setUsers] = useState([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPerPage, setUsersPerPage] = useState(25);
  const [userQuery, setUserQuery] = useState('');
  const [usersTotalPages, setUsersTotalPages] = useState(1);
  const [pendingKycTotal, setPendingKycTotal] = useState(0);
  const [allUsersTotal, setAllUsersTotal] = useState(0);
  const [allLogsTotal, setAllLogsTotal] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logQuery, setLogQuery] = useState('');
  const [logStatus, setLogStatus] = useState('');
  const [logPage, setLogPage] = useState(1);
  const [logPerPage, setLogPerPage] = useState(25);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsTotalPages, setLogsTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [deposits, setDeposits] = useState([]);
  const [notifications, setNotifications] = useState(0);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);

  useEffect(() => {
    if (!getToken()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSessionChecked(true);
      return;
    }
    api('auth/me')
      .then((data) => {
        if (!data?.isAdmin) {
          setToken(null);
          return;
        }
        setUser(data);
      })
      .catch(() => setToken(null))
      .finally(() => setSessionChecked(true));
  }, []);

  async function loadUsers(page = usersPage, perPage = usersPerPage, query = userQuery) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('perPage', String(perPage));
      if (query) params.set('q', query);
      const data = await api(`admin/users?${params.toString()}`);
      setUsers(data.users || []);
      setUsersTotal(data.total ?? (data.users || []).length);
      setUsersTotalPages(data.totalPages || 1);
      if (typeof data.pendingKyc === 'number') setPendingKycTotal(data.pendingKyc);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Small one-shot loads for the dashboard counts and the KYC/mailer lists.
  // These keep the Users-page pager untouched.
  async function loadStats() {
    try {
      const data = await api('admin/users?page=1&perPage=100');
      setUsers(data.users || []);
      if (typeof data.total === 'number') setAllUsersTotal(data.total);
      if (typeof data.pendingKyc === 'number') setPendingKycTotal(data.pendingKyc);
    } catch {
      // Counters are best effort; a failed load just leaves the old numbers.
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

  async function loadLogs(page = logPage, perPage = logPerPage, query = logQuery, status = logStatus) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (status) params.set('status', status);
      params.set('format', 'json');
      params.set('page', String(page));
      params.set('perPage', String(perPage));
      const data = await api(`admin/logs?${params.toString()}`);
      setLogs(data.entries || []);
      setLogsTotal(data.total ?? (data.entries || []).length);
      setLogsTotalPages(data.totalPages || 1);
      if (typeof data.total === 'number') setAllLogsTotal(data.total);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadDeposits() {
    try {
      const data = await api('admin/deposits?status=pending');
      setDeposits(data.deposits || []);
    } catch {
      setDeposits([]);
    }
  }

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!user) return;
    if (tab === 'Users') loadUsers();
    if (tab === 'KYC Review' || tab === 'Mailer') loadStats();
    if (tab === 'Transactions') loadTransactions();
    if (tab === 'Logs') loadLogs();
    if (tab === 'Crypto Deposits') loadDeposits();
    if (tab === 'Dashboard') {
      loadStats();
      loadTransactions();
      loadLogs(1);
      loadDeposits();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  }, [tab, user]);

  // Unread live chat messages, for the sidebar badge. Polled while signed in
  // so a new user message shows up even when the Messages tab is closed.
  useEffect(() => {
    if (!user) return undefined;
    let stopped = false;
    const check = async () => {
      try {
        const data = await api('admin/support/chats');
        if (!stopped) setChatUnread(data.unreadTotal || 0);
      } catch {
        // Keep the last count; the panel still works.
      }
    };
    check();
    const timer = setInterval(check, 8000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [user]);

  // notification count
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    const pendingKyc = users.filter((u) => u.kyc_status !== 'verified' || !u.kyc_document_url).length;
    setNotifications(pendingKyc + (deposits.length || 0));
    // eslint-disable-next-line react-hooks/set-state-in-effect
  }, [users, deposits]);

  async function decideKyc(userId, status, tier) {
    try {
      await api('admin/kyc/decide', {
        method: 'POST',
        body: { userId, status, tier },
      });
      await loadStats();
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteUser(userId, name) {
    if (!window.confirm(`Delete user "${name}"? This cannot be undone.`)) return;
    setError('');
    try {
      await api('admin/table/delete', {
        method: 'POST',
        body: { table: 'users', id: userId },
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
    setDeposits([]);
  }

  if (!user && !sessionChecked) {
    return <div className="loading">Loading session…</div>;
  }

  if (!user) {
    return <Login onLogin={setUser} />;
  }

  const pendingKyc = users.filter(
    (u) => u.kyc_status !== 'verified' || !u.kyc_document_url
  );

  // The sidebar/dashboard badge needs the true total across all pages,
  // not just the current page, so prefer the server count when present.
  const pendingKycCount = pendingKycTotal || pendingKyc.length;

  function navigate(t) {
    setTab(t);
    setSidebarOpen(false);
  }

  return (
    <div className="app-shell">
      <button
        className="hamburger"
        onClick={() => setSidebarOpen((s) => !s)}
        aria-label="Toggle menu"
      >
        {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-icon"><Shield size={22} /></span> Admin
        </div>
        <div className="user-chip">
          <span className="avatar">{(user?.name || user?.email || 'A').charAt(0).toUpperCase()}</span>
          {user?.name || user?.email}
        </div>
        <div className="nav-section">
          {TABS.map((t) => {
            let badge = 0;
            if (t.key === 'KYC Review') badge = pendingKycCount;
            if (t.key === 'Crypto Deposits') badge = deposits.length;
            if (t.key === 'Messages') badge = chatUnread;
            const NavIcon = t.icon;
            return (
              <button
                key={t.key}
                className={tab === t.key ? 'nav-btn active' : 'nav-btn'}
                onClick={() => navigate(t.key)}
              >
                <span className="nav-icon"><NavIcon size={18} /></span>
                <span className="nav-label">{t.key}</span>
                {badge > 0 && <span className="nav-badge">{badge}</span>}
              </button>
            );
          })}
        </div>
        <button className="nav-btn logout" onClick={logout}>
          <span className="nav-icon"><LogOut size={18} /></span> Log out
        </button>
        {notifications > 0 && (
          <div className="notif-pill">
            <Bell size={14} /> {notifications} pending action{notifications > 1 ? 's' : ''}
          </div>
        )}
      </aside>

      <main className="content">
        <header className="content-header">
          <h2>{tab}</h2>
          {loading && <span className="muted">Loading…</span>}
        </header>
        {error && <div className="error">{error}</div>}

        {tab === 'Dashboard' && (
          <div className="fade-in">
            <div className="stats-grid">
              <StatCard label="Users" value={allUsersTotal} icon={<Users size={24} />} accent />
              <StatCard label="Transactions" value={transactions.length} icon={<CreditCard size={24} />} />
              <StatCard label="Pending KYC" value={pendingKycTotal} icon={<IdCard size={24} />} accent />
              <StatCard label="Log entries" value={allLogsTotal} icon={<ScrollText size={24} />} />
              <StatCard label="Pending deposits" value={deposits.length} icon={<Bitcoin size={24} />} />
            </div>
            <h3>Recent transactions</h3>
            <TransactionTable rows={transactions.slice(0, 8)} onReverse={loadTransactions} loading={loading} />
          </div>
        )}

        {tab === 'Users' && (
          <div className="fade-in">
            <div className="filters">
              <input
                placeholder="Search name / email / phone / tag"
                value={userQuery}
                onChange={(e) => {
                  setUserQuery(e.target.value);
                  setUsersPage(1);
                  loadUsers(1, usersPerPage, e.target.value);
                }}
              />
            </div>
            <UserTable users={users} onRefresh={() => loadUsers()} onDelete={deleteUser} loading={loading} />
            <Pager
              page={usersPage}
              totalPages={usersTotalPages}
              total={usersTotal}
              perPage={usersPerPage}
              busy={loading}
              onPage={(p) => { setUsersPage(p); loadUsers(p); }}
              onPerPage={(n) => { setUsersPerPage(n); setUsersPage(1); loadUsers(1, n); }}
            />
          </div>
        )}

        {tab === 'Crypto Deposits' && <DepositTable />}
        {tab === 'Pending Transfers' && <TransferTable />}

        {tab === 'Tables' && <TablesExplorer />}

        {tab === 'Metrics' && <MetricsView />}

        {tab === 'KYC Review' && (
          <div className="fade-in">
            <p className="muted">Review submitted ID documents and approve or reject KYC.</p>
            <KycTable users={users} onDecide={decideKyc} loading={loading} />
          </div>
        )}

        {tab === 'Transactions' && (
          <TransactionTable rows={transactions} onReverse={loadTransactions} editable loading={loading} />
        )}

        {tab === 'Mailer' && <Mailer users={users} />}

        {tab === 'Inbox' && <Inbox />}

        {tab === 'Messages' && <LiveChats onUnread={setChatUnread} />}

        {tab === 'Support settings' && <SupportSettings />}

        {tab === 'Logs' && (
          <div className="fade-in">
            <div className="filters">
              <input
                placeholder="Search route / message / device / country / city / IP"
                value={logQuery}
                onChange={(e) => {
                  setLogQuery(e.target.value);
                  setLogPage(1);
                  loadLogs(1, logPerPage, e.target.value, logStatus);
                }}
              />
              <select value={logStatus} onChange={(e) => {
                setLogStatus(e.target.value);
                setLogPage(1);
                loadLogs(1, logPerPage, logQuery, e.target.value);
              }}>
                <option value="">All statuses</option>
                {['200', '400', '401', '404', '500'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button onClick={() => { setLogPage(1); loadLogs(1); }}>Filter</button>
            </div>
            <LogTable rows={logs} loading={loading} />
            <Pager
              page={logPage}
              totalPages={logsTotalPages}
              total={logsTotal}
              perPage={logPerPage}
              busy={loading}
              onPage={(p) => { setLogPage(p); loadLogs(p); }}
              onPerPage={(n) => { setLogPerPage(n); setLogPage(1); loadLogs(1, n); }}
            />
          </div>
        )}
      </main>
    </div>
  );
}

function Mailer({ users }) {
  const recipients = users.filter((u) => (u.email || '').trim());
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selected = email || recipients[0]?.email || '';

  function pickFile(e) {
    const next = e.target.files?.[0] || null;
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : '');
  }

  async function send(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!selected) {
      setError('No user has an email address yet.');
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setError('Add a subject and a message body.');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('email', selected);
      form.append('subject', subject.trim());
      form.append('body', body);
      if (file) form.append('attachment', file);
      const res = await apiUpload('admin/mail/send', form);
      setNotice(
        `Sent to ${res.to} via ${res.transport === 'smtp' ? 'SMTP' : 'the server mail program'}` +
          `${res.attachment ? ` with ${res.attachment}` : ''}.`
      );
      setSubject('');
      setBody('');
      setFile(null);
      setPreview('');
      setFileKey((k) => k + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fade-in">
      <p className="muted">Send an email to one user. Pick the address, add a subject and the message, then attach an image if you need one.</p>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      <form className="mailer-grid" onSubmit={send}>
        <div className="mailer-card">
          <h3><Mail size={18} /> New message</h3>
          <label htmlFor="mail-to">To</label>
          <select id="mail-to" value={selected} onChange={(e) => setEmail(e.target.value)}>
            {recipients.length === 0 && <option value="">No users with an email</option>}
            {recipients.map((u) => (
              <option key={u.id} value={u.email}>
                {u.name ? `${u.name} — ${u.email}` : u.email}
              </option>
            ))}
          </select>
          <label htmlFor="mail-subject">Subject</label>
          <input
            id="mail-subject"
            type="text"
            value={subject}
            maxLength={200}
            placeholder="Your account update"
            onChange={(e) => setSubject(e.target.value)}
          />
          <label htmlFor="mail-body">Message</label>
          <textarea
            id="mail-body"
            value={body}
            placeholder="Write the message here…"
            onChange={(e) => setBody(e.target.value)}
          />
          <label htmlFor="mail-file">Image (optional)</label>
          <input id="mail-file" key={fileKey} type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={pickFile} />
          <div className="mailer-actions">
            <button type="submit" className="btn-with-icon" disabled={busy || recipients.length === 0}>
              {busy ? <><RefreshCw size={16} /> Sending…</> : <><Send size={16} /> Send mail</>}
            </button>
          </div>
        </div>
        <div className="mailer-card">
          <h3><Paperclip size={18} /> Attachment</h3>
          {preview ? (
            <div className="mailer-preview">
              <img src={preview} alt="Selected attachment" />
              <p className="muted">{[file?.name, file ? `${Math.round(file.size / 1024)} KB` : null].filter(Boolean).join(' · ')}</p>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  setFile(null);
                  setPreview('');
                  setFileKey((k) => k + 1);
                }}
              >
                <Trash2 size={14} /> Remove image
              </button>
            </div>
          ) : (
            <p className="muted">No image attached. JPEG, PNG, GIF or WebP up to 5 MB.</p>
          )}
          <p className="muted">Mail is sent from support@volut.online. Every attempt is written to backend/logs/mail.log.</p>
        </div>
      </form>
    </div>
  );
}

function LiveChats({ onUnread }) {
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  // The user's last seen time powers the read receipts on agent replies.
  const [userReadAt, setUserReadAt] = useState('');
  const lastIdRef = useRef(0);
  const selectedRef = useRef(null);

  async function loadChats() {
    try {
      const data = await api('admin/support/chats');
      setChats(data.chats || []);
      if (typeof onUnread === 'function') onUnread(data.unreadTotal || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadChats();
    const timer = setInterval(loadChats, 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function track(list) {
    (list || []).forEach((m) => {
      if (m.id) lastIdRef.current = Math.max(lastIdRef.current, m.id);
    });
  }

  function append(list) {
    if (!Array.isArray(list) || list.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.message_uid));
      const fresh = list.filter((m) => m.message_uid && !seen.has(m.message_uid));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
    track(list);
  }

  async function openChat(chat) {
    setError('');
    setSelected(chat);
    selectedRef.current = chat;
    setMessages([]);
    lastIdRef.current = 0;
    try {
      const data = await api(`admin/support/messages?chatUid=${encodeURIComponent(chat.chatUid)}`);
      if (selectedRef.current?.chatUid !== chat.chatUid) return;
      setMessages(data.messages || []);
      setUserReadAt(data.userReadAt || '');
      track(data.messages);
      if (typeof onUnread === 'function') onUnread(data.unreadTotal || 0);
      loadChats();
    } catch (err) {
      setError(err.message);
    }
  }

  // Realtime poll: new messages in the open chat arrive about every 2 seconds.
  useEffect(() => {
    if (!selected) return undefined;
    let stopped = false;
    const tick = async () => {
      try {
        const data = await api(
          `admin/support/messages?chatUid=${encodeURIComponent(selected.chatUid)}&afterId=${lastIdRef.current}`
        );
        if (!stopped) {
          append(data.messages);
          if (typeof data.userReadAt === 'string') setUserReadAt(data.userReadAt);
        }
      } catch {
        // A single failed poll is not worth an error banner.
      }
    };
    const timer = setInterval(tick, 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  async function sendReply(e) {
    e.preventDefault();
    const text = reply.trim();
    if (!text || !selected || sending) return;
    setSending(true);
    setError('');
    try {
      const data = await api('admin/support/reply', {
        method: 'POST',
        body: { chatUid: selected.chatUid, message: text },
      });
      append([data.message]);
      setReply('');
      loadChats();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  // "Read" under a user message means the team has seen it. Under an agent
  // message it means the user has opened the chat since the reply.
  function readLabel(m) {
    if (m.sender === 'system') return '';
    const read = m.read || (m.sender !== 'user' && !!userReadAt && String(m.createdAt) <= userReadAt);
    return read ? ' · Read' : ' · Sent';
  }

  function timeLabel(value) {
    if (!value) return '';
    // Database timestamps are UTC; date() values already carry a zone.
    let text = String(value);
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(text)) text = text.replace(' ', 'T') + 'Z';
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString();
  }

  if (loading) return <Skeleton height={160} />;

  return (
    <div className="fade-in">
      <p className="muted">
        Live chats from the app. A chat moves here when the user taps “Live agent” or asks for a person.
        Replies appear in the app within a few seconds.
      </p>
      {error && <div className="error">{error}</div>}
      <div className="chat-layout">
        <div className="chat-list">
          <div className="chat-list-head">
            <span>Conversations</span>
            <button type="button" className="chat-refresh" onClick={loadChats}>
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
          {chats.length === 0 && <p className="muted chat-empty">No chats yet.</p>}
          {chats.map((chat) => (
            <button
              type="button"
              key={chat.chatUid}
              className={`chat-item ${selected?.chatUid === chat.chatUid ? 'active' : ''}`}
              onClick={() => openChat(chat)}
            >
              <div className="chat-item-top">
                <strong className="chat-name">
                  {chat.userName || chat.userEmail}
                  {chat.verified && (
                    <span className="verified-badge" title="Verified user">
                      <BadgeCheck size={13} /> Verified
                    </span>
                  )}
                </strong>
                {chat.unread > 0 && <span className="chat-dot">{chat.unread}</span>}
              </div>
              <div className="chat-item-preview">{chat.lastMessage || 'No messages yet'}</div>
              <div className="chat-item-meta">
                {chat.agentMode ? <span className="badge pending">Live</span> : <span className="badge">AI</span>}
                <span>{timeLabel(chat.updatedAt)}</span>
              </div>
            </button>
          ))}
        </div>

        <div className="chat-panel">
          {!selected ? (
            <p className="muted chat-empty">Pick a conversation to read it and reply.</p>
          ) : (
            <>
              <div className="chat-panel-head">
                <div>
                  <strong className="chat-name">
                    {selected.userName || selected.userEmail}
                    {selected.verified && (
                      <span className="verified-badge" title="Verified user">
                        <BadgeCheck size={13} /> Verified
                      </span>
                    )}
                  </strong>
                  <div className="muted">{selected.userEmail}</div>
                </div>
                <span className={`badge ${selected.agentMode ? 'pending' : 'verified'}`}>
                  {selected.agentMode ? 'Live agent' : 'AI chat'}
                </span>
              </div>
              <div className="chat-thread">
                {messages.length === 0 && <p className="muted chat-empty">No messages yet.</p>}
                {messages.map((m) => (
                  <div
                    key={m.message_uid || m.id}
                    className={`chat-bubble ${m.sender === 'user' ? 'from-user' : m.sender === 'system' ? 'from-system' : m.agent ? 'from-agent' : 'from-ai'}`}
                  >
                    {m.sender !== 'system' && (
                      <div className="chat-bubble-label">
                        {m.sender === 'user' ? (
                          <><UserRound size={11} /> User</>
                        ) : m.agent ? (
                          <><UserRound size={11} /> You · Support agent</>
                        ) : (
                          <><Bot size={11} /> AI assistant</>
                        )}
                      </div>
                    )}
                    <div>{m.content}</div>
                    <div className="chat-bubble-time">
                      {timeLabel(m.createdAt)}
                      <span className={`chat-read ${readLabel(m) === ' · Read' ? 'is-read' : ''}`}>
                        {readLabel(m)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <form className="chat-reply" onSubmit={sendReply}>
                <input
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder={`Reply to ${selected.userName || selected.userEmail}…`}
                  maxLength={4000}
                />
                <button type="submit" className="btn-with-icon" disabled={sending || !reply.trim()}>
                  {sending ? <><RefreshCw size={16} /> Sending…</> : <><Send size={16} /> Send</>}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Inbox() {
  const [messages, setMessages] = useState([]);
  const [mailbox, setMailbox] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [reading, setReading] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyFile, setReplyFile] = useState(null);
  const [replyPreview, setReplyPreview] = useState('');
  const [replyFileKey, setReplyFileKey] = useState(0);
  const [sending, setSending] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await api('admin/mail/inbox?limit=30');
      setMailbox(data.mailbox || '');
      setMessages(data.messages || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unread = messages.filter((m) => m.unseen).length;

  function replySubject(message) {
    const subject = (message?.subject || '').trim();
    return /^re:/i.test(subject) ? subject : `Re: ${subject || '(no subject)'}`;
  }

  async function openMessage(message) {
    setError('');
    setNotice('');
    setReading(true);
    try {
      const data = await api(`admin/mail/inbox/message?uid=${encodeURIComponent(message.uid)}`);
      const full = data.message || message;
      setSelected(full);
      setReplyBody('');
      setReplyFile(null);
      setReplyPreview('');
      setReplyFileKey((k) => k + 1);
      setMessages((prev) => prev.map((m) => (m.uid === full.uid ? { ...m, unseen: false } : m)));
    } catch (err) {
      setError(err.message);
    } finally {
      setReading(false);
    }
  }

  function pickReplyFile(e) {
    const next = e.target.files?.[0] || null;
    setReplyFile(next);
    setReplyPreview(next ? URL.createObjectURL(next) : '');
  }

  async function sendReply(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!selected?.from) {
      setError('This message has no sender address to reply to.');
      return;
    }
    if (!replyBody.trim()) {
      setError('Write the reply message first.');
      return;
    }
    setSending(true);
    try {
      const form = new FormData();
      form.append('email', selected.from);
      form.append('subject', replySubject(selected));
      form.append('body', replyBody);
      if (selected.messageId) {
        form.append('inReplyTo', selected.messageId);
        form.append('references', selected.messageId);
      }
      if (replyFile) form.append('attachment', replyFile);
      const res = await apiUpload('admin/mail/send', form);
      setNotice(
        `Reply sent to ${res.to} with the mail template` +
          `${res.attachment ? ` and ${res.attachment}` : ''}.`
      );
      setReplyBody('');
      setReplyFile(null);
      setReplyPreview('');
      setReplyFileKey((k) => k + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  function dateLabel(message) {
    if (!message?.date) return '—';
    const parsed = new Date(message.date);
    return Number.isNaN(parsed.getTime()) ? message.date : parsed.toLocaleString();
  }

  return (
    <div className="fade-in">
      <p className="muted">
        Mail sent to {mailbox || 'support@volut.online'} appears here. Open a message to read it,
        then reply — the reply uses the same mail template as the Mailer page.
      </p>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      <div className="filters">
        <button type="button" onClick={load} disabled={loading}>
          {loading ? <><RefreshCw size={14} /> Loading…</> : <><RefreshCw size={14} /> Refresh inbox</>}
        </button>
        <span className="muted inbox-count">{unread > 0 ? `${unread} unread` : 'No unread mail'}</span>
      </div>
      {loading && <Skeleton height={120} />}
      {!loading && !selected && messages.length === 0 && (
        <div className="table-wrap"><p className="muted inbox-empty">No messages in the inbox yet.</p></div>
      )}
      {!selected && messages.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>From</th><th>Subject</th><th>Date</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <tr key={m.uid} className={m.unseen ? 'inbox-unread' : ''}>
                  <td>{m.fromName ? `${m.fromName} — ${m.from}` : m.from}</td>
                  <td>{m.subject}</td>
                  <td>{dateLabel(m)}</td>
                  <td>{m.unseen ? <span className="badge pending">Unread</span> : <span className="badge verified">Read</span>}</td>
                  <td className="actions">
                    <button type="button" onClick={() => openMessage(m)} disabled={reading}>
                      {reading ? 'Opening…' : <><Mail size={14} /> Read</>}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <div className="inbox-detail">
          <button type="button" className="btn-with-icon inbox-back" onClick={() => setSelected(null)}>
            <ArrowLeft size={16} /> Back to inbox
          </button>
          <div className="mailer-grid">
            <div className="mailer-card">
              <h3><Mail size={18} /> {selected.subject}</h3>
              <p className="muted">
                From {selected.fromName ? `${selected.fromName} — ${selected.from}` : selected.from} · {dateLabel(selected)}
              </p>
              {selected.attachments?.length > 0 && (
                <p className="muted">
                  Attachments: {selected.attachments.map((a) => a.name).join(', ')}
                </p>
              )}
              <div className="inbox-body">{selected.body || '(empty message)'}</div>
            </div>
            <form className="mailer-card" onSubmit={sendReply}>
              <h3><Reply size={18} /> Reply with the mail template</h3>
              <label htmlFor="reply-to">To</label>
              <input id="reply-to" type="text" value={selected.from || ''} readOnly />
              <label htmlFor="reply-subject">Subject</label>
              <input id="reply-subject" type="text" value={replySubject(selected)} readOnly />
              <label htmlFor="reply-body">Message</label>
              <textarea
                id="reply-body"
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Write the reply here…"
                required
              />
              <label htmlFor="reply-file">Image (optional)</label>
              <input id="reply-file" key={replyFileKey} type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={pickReplyFile} />
              {replyPreview && (
                <div className="mailer-preview">
                  <img src={replyPreview} alt="Selected reply attachment" />
                  <p className="muted">{replyFile?.name}</p>
                </div>
              )}
              <div className="mailer-actions">
                <button type="submit" className="btn-with-icon" disabled={sending || !selected.from}>
                  {sending ? <><RefreshCw size={16} /> Sending…</> : <><Send size={16} /> Send reply</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function SupportSettings() {
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await api('admin/support/settings');
      setPhone(data.phone || '');
      setWhatsapp(data.whatsapp || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await api('admin/support/settings', {
        method: 'POST',
        body: { phone: phone.trim(), whatsapp: whatsapp.trim() },
      });
      setPhone(data.phone || '');
      setWhatsapp(data.whatsapp || '');
      setNotice(`Saved. The app now shows ${data.phone} as the support number.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fade-in">
      <p className="muted">
        These numbers are shown in the app on the Support screen, in the support chat, and in the
        Cardholder Agreement. A change here is live in the app on its next fetch.
      </p>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      <form className="settings-grid" onSubmit={save}>
        <div className="settings-card">
          <h3><Phone size={18} /> Contact numbers</h3>
          <label htmlFor="support-phone">Support phone number</label>
          <input
            id="support-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+1 559 741 3428"
            disabled={loading}
          />
          <label htmlFor="support-whatsapp">WhatsApp number</label>
          <input
            id="support-whatsapp"
            type="tel"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="+1 559 741 3428"
            disabled={loading}
          />
          <div className="mailer-actions">
            <button type="submit" className="btn-with-icon" disabled={busy || loading}>
              {busy ? <><RefreshCw size={16} /> Saving…</> : <><CircleCheck size={16} /> Save numbers</>}
            </button>
          </div>
        </div>
        <div className="settings-card">
          <h3><MessageCircle size={18} /> Where it appears</h3>
          <p className="muted">Support screen — the number users tap to call.</p>
          <p className="muted">Support chat — appended to assistant replies and escalation messages.</p>
          <p className="muted">Cardholder Agreement — every “call …” instruction in the terms shown before creating a card.</p>
          <p className="muted">Leave a field empty to fall back to the built-in default number.</p>
        </div>
      </form>
    </div>
  );
}


function UserTable({ users, onRefresh, onDelete, loading }) {
  const [fundsUser, setFundsUser] = useState(null);
  const [editUser, setEditUser] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function openFunds(user) {
    setError('');
    setNotice('');
    setForm({
      currency: user.wallets?.[0]?.currency || 'USD',
      amount: '',
      direction: 'credit',
      note: '',
      source: '',
    });
    setFundsUser(user);
  }

  function openEdit(user) {
    setError('');
    setNotice('');
    setForm({
      name: user.name || '',
      email: user.email || '',
      phone: user.phone || '',
      revtag: user.revtag || '',
      tier: user.tier || 'Standard',
      kyc_status: user.kyc_status || 'unverified',
      password: '',
    });
    setEditUser(user);
  }

  async function submitFunds(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api('admin/wallet/adjust', {
        method: 'POST',
        body: {
          userId: fundsUser.id,
          currency: form.currency,
          amount: Number(form.amount),
          direction: form.direction,
          note: form.note,
          source: form.source,
        },
      });
      setNotice(
        `${form.direction === 'credit' ? 'Added' : 'Deducted'} ${res.amount} ${form.currency} — new ${form.currency} balance: ${res.wallet?.balance}`
      );
      setFundsUser(null);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = { userId: editUser.id };
      ['name', 'email', 'phone', 'revtag', 'tier', 'kyc_status'].forEach((f) => {
        body[f] = form[f];
      });
      if (form.password) body.password = form.password;
      await api('admin/user/update', { method: 'POST', body });
      setNotice(`Saved ${editUser.name}`);
      setEditUser(null);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleSuspend(user) {
    const suspended = (user.status || 'active') === 'suspended';
    let reason = '';
    if (!suspended) {
      reason = window.prompt(`Reason for suspending ${user.name}:`, 'Violation of terms');
      if (reason === null) return;
    }
    setError('');
    setNotice('');
    try {
      await api('admin/user/status', {
        method: 'POST',
        body: { userId: user.id, status: suspended ? 'active' : 'suspended', reason: reason || '' },
      });
      setNotice(`${user.name} is now ${suspended ? 'active' : 'suspended'}`);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="fade-in">
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Tag</th>
              <th>KYC</th>
              <th>Tier</th>
              <th>Role</th>
              <th>Wallets</th>
              <th>Status</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <tr key={`sk-${i}`}>
                {Array.from({ length: 10 }).map((__, j) => (
                  <td key={j}><Skeleton height={14} width="80%" /></td>
                ))}
              </tr>
            ))}
            {!loading && users.length === 0 && (
              <tr><td colSpan={10} className="muted" style={{ textAlign: 'center', padding: 24 }}>No users found.</td></tr>
            )}
            {!loading && users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.revtag}</td>
                <td>
                  <span className={`badge ${u.kyc_status}`}>{u.kyc_status}</span>
                </td>
                <td>{u.tier}</td>
                <td>
                  <span className={`badge ${u.is_admin ? 'verified' : 'pending'}`}>
                    {u.is_admin ? 'Admin' : 'User'}
                  </span>
                </td>
                <td>
                  {(u.wallets || [])
                    .map((w) => `${w.currency}: ${(w.balance_minor / 100).toFixed(2)}`)
                    .join(', ') || '—'}
                </td>
                <td>
                  <span className={`badge ${u.status === 'suspended' ? 'rejected' : 'verified'}`}>
                    {u.status || 'active'}
                  </span>
                </td>
                <td>{u.created_at}</td>
                <td className="actions">
                  <button onClick={() => openFunds(u)}><Wallet size={14} /> Funds</button>
                  <button onClick={() => openEdit(u)}><Pencil size={14} /> Edit</button>
                  <button
                    className={u.status === 'suspended' ? '' : 'danger'}
                    onClick={() => toggleSuspend(u)}
                  >
                    {u.status === 'suspended' ? <><CircleCheck size={14} /> Activate</> : <><Ban size={14} /> Suspend</>}
                  </button>
                  <button className="danger" onClick={() => onDelete(u.id, u.name)}>
                    <Trash2 size={14} /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {fundsUser && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={submitFunds}>
            <h3><Wallet size={18} /> Add / deduct funds</h3>
            <p className="muted">
              {fundsUser.name} · {fundsUser.email}
            </p>
            <label>Direction</label>
            <select
              value={form.direction}
              onChange={(e) => setForm((p) => ({ ...p, direction: e.target.value }))}
            >
              <option value="credit">Add funds (credit)</option>
              <option value="debit">Deduct funds (debit)</option>
            </select>
            <label>Currency</label>
            <select
              value={form.currency}
              onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
            >
              {['USD', 'GBP', 'EUR', 'CAD'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label>Amount</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
              required
            />
            <label>Note (visible to the user)</label>
            <input
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="Reason / reference"
            />
            <label>Source (where the funds are from)</label>
            <input
              value={form.source}
              onChange={(e) => setForm((p) => ({ ...p, source: e.target.value }))}
              placeholder="e.g. Bank transfer, Cash, Binance"
            />
            <div className="actions" style={{ marginTop: 12 }}>
              <button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Apply'}
              </button>
              <button type="button" className="danger" onClick={() => setFundsUser(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {editUser && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={submitEdit}>
            <h3><Pencil size={18} /> Edit user</h3>
            <label>Name</label>
            <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            <label>Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
            <label>Phone</label>
            <input value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
            <label>Tag</label>
            <input value={form.revtag} onChange={(e) => setForm((p) => ({ ...p, revtag: e.target.value }))} />
            <label>Tier</label>
            <input value={form.tier} onChange={(e) => setForm((p) => ({ ...p, tier: e.target.value }))} />
            <label>KYC status</label>
            <select value={form.kyc_status} onChange={(e) => setForm((p) => ({ ...p, kyc_status: e.target.value }))}>
              {['unverified', 'pending', 'verified', 'rejected'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <label>New password (leave blank to keep)</label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="min 6 characters"
            />
            <div className="actions" style={{ marginTop: 12 }}>
              <button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
              </button>
              <button type="button" className="danger" onClick={() => setEditUser(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function DepositTable() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('pending');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load(nextStatus = status) {
    setLoading(true);
    setError('');
    try {
      const query = nextStatus ? `?status=${encodeURIComponent(nextStatus)}` : '';
      const data = await api(`admin/deposits${query}`);
      setRows(data.deposits || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function decide(row, decision) {
    let note = '';
    let source = '';
    if (decision === 'reject') {
      note = window.prompt(`Reason for rejecting the ${row.asset} deposit of $${row.amount}?`, 'Transfer not found');
      if (note === null) return;
    } else {
      source = window.prompt(`Source of funds for the ${row.asset} deposit of $${row.amount} (optional)`, `${row.asset} crypto deposit`);
      if (source === null) return;
    }
    setError('');
    setNotice('');
    setBusyId(row.id);
    try {
      const res = await api('admin/deposit/decide', {
        method: 'POST',
        body: { depositId: row.id, decision, note, source },
      });
      setNotice(
        res.status === 'approved'
          ? `Approved $${res.amount} for ${row.userName || row.userEmail} — new USD balance ${res.wallet?.balance ?? '—'}`
          : `Rejected the ${row.asset} deposit of $${res.amount}`
      );
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fade-in">
      <p className="muted">
        Users send crypto to the fixed addresses below. Approving a request credits the amount to
        the user&apos;s USD wallet.
      </p>
      <div className="filters">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="">All</option>
        </select>
        <button onClick={() => load()}>Refresh</button>
      </div>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      {loading && <Skeleton height={120} />}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Coin</th>
              <th>Amount (USD)</th>
              <th>Transaction hash</th>
              <th>Address</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.createdAt}</td>
                <td>
                  {row.userName || row.userEmail || row.userId}
                  <div className="muted">{row.userEmail}</div>
                </td>
                <td>
                  {row.asset} · {row.network}
                </td>
                <td>{Number(row.amount).toFixed(2)}</td>
                <td className="mono">{row.txHash}</td>
                <td className="mono">{row.address}</td>
                <td>
                  <span className={`badge ${row.status}`}>{row.status}</span>
                </td>
                <td className="actions">
                  {row.status === 'pending' ? (
                    <>
                      <button disabled={busyId === row.id} onClick={() => decide(row, 'approve')}>
                        {busyId === row.id ? 'Saving…' : <><CircleCheck size={14} /> Approve</>}
                      </button>
                      <button
                        className="danger"
                        disabled={busyId === row.id}
                        onClick={() => decide(row, 'reject')}
                      >
                        <><CircleX size={14} /> Reject</>
                      </button>
                    </>
                  ) : (
                    <span className="muted">{row.note || row.status}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


function TransferTable() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await api('admin/transfers/pending');
      setRows(data.transfers || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function decide(row, decision) {
    setError('');
    setNotice('');
    setBusyId(row.transferUid);
    try {
      const res = await api('admin/transfers/decide', {
        method: 'POST',
        body: { transferId: row.transferUid, decision },
      });
      setNotice(`Transfer ${res.status || decision}`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fade-in">
      <p className="muted">Pending transfers between users. Approving credits the recipient; rejecting refunds the sender.</p>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      {loading && <p className="muted">Loading…</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>From</th>
              <th>To</th>
              <th>Asset</th>
              <th>Amount</th>
              <th>Type</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.transferUid}>
                <td>{row.senderTag}</td>
                <td>{row.recipientTag}</td>
                <td>{row.asset}</td>
                <td>{Number(row.amount).toFixed(row.isCrypto ? 8 : 2)}</td>
                <td>{row.isCrypto ? 'Crypto' : 'Currency'}</td>
                <td>{row.createdAt}</td>
                <td className="actions">
                  <button disabled={busyId === row.transferUid} onClick={() => decide(row, 'approve')}>
                    {busyId === row.transferUid ? 'Saving…' : <><CircleCheck size={14} /> Approve</>}
                  </button>
                  <button className="danger" disabled={busyId === row.transferUid} onClick={() => decide(row, 'reject')}>
                    <><CircleX size={14} /> Reject</>
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && !loading && (
              <tr><td colSpan={7} className="muted">No pending transfers.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}


function KycTable({ users, onDecide, loading }) {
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
          {loading && Array.from({ length: 5 }).map((_, i) => (
            <tr key={`sk-${i}`}>
              {Array.from({ length: 6 }).map((__, j) => (
                <td key={j}><Skeleton height={14} width="70%" /></td>
              ))}
            </tr>
          ))}
          {!loading && users.length === 0 && (
            <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>No KYC submissions.</td></tr>
          )}
          {!loading && users.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>
                <span className={`badge ${u.kyc_status}`}>{u.kyc_status}</span>
              </td>
              <td className="docs">
                {u.kyc_document_type ? (
                  <div className="doc-type">{u.kyc_document_type.replace('_', ' ')}</div>
                ) : null}
                <div className="doc-links">
                  {(u.kyc_document_front_url || u.kyc_document_url) ? (
                    <a href={u.kyc_document_front_url || u.kyc_document_url} target="_blank" rel="noreferrer">
                      Front
                    </a>
                  ) : null}
                  {u.kyc_document_back_url ? (
                    <a href={u.kyc_document_back_url} target="_blank" rel="noreferrer">
                      Back
                    </a>
                  ) : null}
                  {u.kyc_selfie_url ? (
                    <a href={u.kyc_selfie_url} target="_blank" rel="noreferrer">
                      Selfie
                    </a>
                  ) : null}
                  {!u.kyc_document_front_url && !u.kyc_document_back_url && !u.kyc_selfie_url && !u.kyc_document_url ? '—' : null}
                </div>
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
                  <><CircleCheck size={14} /> Approve</>
                </button>
                <button className="danger" onClick={() => onDecide(u.id, 'rejected', 'Standard')}>
                  <><CircleX size={14} /> Reject</>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TransactionTable({ rows, onReverse, editable, loading }) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [editRow, setEditRow] = useState(null);
  const [editValues, setEditValues] = useState({});
  const [saving, setSaving] = useState(false);

  async function reverse(row) {
    const note = window.prompt(
      `Reverse "${row.title}" for ${row.user_name || row.user_email || row.user_id}?\nOptional note:`,
      ''
    );
    if (note === null) return;
    setError('');
    setNotice('');
    setBusyId(row.id || row.transaction_uid);
    try {
      await api('admin/transaction/reverse', {
        method: 'POST',
        body: { transactionId: row.transaction_uid || String(row.id), note },
      });
      setNotice(`Reversed ${row.transaction_uid || row.id}`);
      if (onReverse) await onReverse();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function openEdit(row) {
    setEditRow(row);
    setEditValues({ ...row });
  }

  async function saveEdit() {
    if (!editRow) return;
    setSaving(true);
    setError('');
    try {
      await api('admin/table/update', {
        method: 'POST',
        body: {
          table: 'transactions',
          id: editRow.id,
          values: editValues,
        },
      });
      setNotice(`Updated transaction ${editRow.transaction_uid || editRow.id}`);
      setEditRow(null);
      if (onReverse) await onReverse();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteRow(row) {
    if (!window.confirm('Delete this transaction?')) return;
    setSaving(true);
    setError('');
    try {
      await api('admin/table/delete', {
        method: 'POST',
        body: { table: 'transactions', id: row.id },
      });
      setNotice(`Deleted transaction ${row.transaction_uid || row.id}`);
      if (onReverse) await onReverse();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fade-in">
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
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
              {(onReverse || editable) && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 6 }).map((_, i) => (
              <tr key={`sk-${i}`}>
                {Array.from({ length: 9 }).map((__, j) => (
                  <td key={j}><Skeleton height={14} width="70%" /></td>
                ))}
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 24 }}>No transactions found.</td></tr>
            )}
            {!loading && rows.map((t) => (
              <tr key={t.id || t.transaction_uid}>
                <td>{t.created_at}</td>
                <td>{t.user_name || t.user_email || t.user_id}</td>
                <td>{t.title}</td>
                <td>{t.category}</td>
                <td>{t.type}</td>
                <td>{t.status}</td>
                <td>{(t.amount_minor / 100).toFixed(2)}</td>
                <td>{t.currency}</td>
                {(onReverse || editable) && (
                  <td className="actions">
                    {editable && (
                      <>
                        <button onClick={() => openEdit(t)}><Pencil size={14} /> Edit</button>
                        <button className="danger" onClick={() => deleteRow(t)}>
                          <Trash2 size={14} /> Delete
                        </button>
                      </>
                    )}
                    {onReverse && t.status !== 'cancelled' && (
                      <button
                        className="danger"
                        disabled={busyId === (t.id || t.transaction_uid)}
                        onClick={() => reverse(t)}
                      >
                        {busyId === (t.id || t.transaction_uid) ? 'Reversing…' : <><Undo2 size={14} /> Reverse</>}
                      </button>
                    )}
                    {onReverse && t.status === 'cancelled' && (
                      <span className="muted">reversed</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editRow && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3><Pencil size={18} /> Edit transaction</h3>
            {Object.keys(editValues).map((c) => (
              <div key={c}>
                <label>{c}</label>
                <input
                  value={editValues[c] ?? ''}
                  onChange={(e) =>
                    setEditValues((prev) => ({ ...prev, [c]: e.target.value }))
                  }
                />
              </div>
            ))}
            <div className="actions" style={{ marginTop: 12 }}>
              <button onClick={saveEdit} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button className="danger" onClick={() => setEditRow(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LogTable({ rows, loading }) {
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
            <th>Device</th>
            <th>Country</th>
            <th>State</th>
            <th>City / exact place</th>
            <th>Latitude</th>
            <th>Longitude</th>
            <th>Street address</th>
          </tr>
        </thead>
        <tbody>
          {loading && Array.from({ length: 6 }).map((_, i) => (
            <tr key={`sk-${i}`}>
              {Array.from({ length: 13 }).map((__, j) => (
                <td key={j}><Skeleton height={14} width="70%" /></td>
              ))}
            </tr>
          ))}
          {!loading && rows.length === 0 && (
            <tr><td colSpan={13} className="muted" style={{ textAlign: 'center', padding: 24 }}>No log entries.</td></tr>
          )}
          {!loading && rows.map((e, i) => (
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
              <td>{[e.device || 'Unknown device', e.platform, e.osVersion].filter(Boolean).join(' · ')}</td>
              <td>{[e.country, e.countryCode ? `(${e.countryCode})` : ''].filter(Boolean).join(' ') || '—'}</td>
              <td>{e.state || '—'}</td>
              <td>{e.city || '—'}</td>
              <td>{e.latitude != null ? Number(e.latitude).toFixed(6) : '—'}</td>
              <td>{e.longitude != null ? Number(e.longitude).toFixed(6) : '—'}</td>
              <td>{[e.streetAddress, e.postalCode].filter(Boolean).join(' ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablesExplorer() {
  const [tables, setTables] = useState([]);
  const [selected, setSelected] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const [editRow, setEditRow] = useState(null);
  const [editValues, setEditValues] = useState({});
  const [addRow, setAddRow] = useState(null);
  const [saving, setSaving] = useState(false);

  async function loadTables() {
    setLoading(true);
    setError('');
    try {
      const res = await api('admin/tables');
      setTables(res.tables || []);
      if (!selected && res.tables && res.tables.length) {
        setSelected(res.tables[0]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadTable(name, newOffset = 0) {
    if (!name) return;
    setLoading(true);
    setError('');
    try {
      const res = await api(`admin/table?name=${encodeURIComponent(name)}&limit=50&offset=${newOffset}`);
      setData(res);
      setOffset(newOffset);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTables();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (selected) {
      loadTable(selected, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  }, [selected]);

  function openEdit(row) {
    setEditRow(row);
    setEditValues({ ...row });
  }

  async function saveEdit() {
    if (!editRow || !data) return;
    const pk = data.primaryKey;
    if (!pk) {
      setError('This table has no primary key; editing is disabled.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api('admin/table/update', {
        method: 'POST',
        body: {
          table: selected,
          id: editRow[pk],
          values: editValues,
        },
      });
      setEditRow(null);
      await loadTable(selected, offset);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function openAdd() {
    const init = {};
    (data?.columns || []).forEach((c) => {
      init[c] = '';
    });
    setAddRow(init);
  }

  async function saveAdd() {
    if (!addRow || !data) return;
    setSaving(true);
    setError('');
    try {
      const pk = data.primaryKey;
      const payload = { ...addRow };
      if (pk && payload[pk] === '') delete payload[pk];
      await api('admin/table/insert', {
        method: 'POST',
        body: { table: selected, data: payload },
      });
      setAddRow(null);
      await loadTable(selected, offset);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteRow(row) {
    if (!data?.primaryKey) return;
    const pk = data.primaryKey;
    if (!window.confirm('Delete this row?')) return;
    setSaving(true);
    setError('');
    try {
      await api('admin/table/delete', {
        method: 'POST',
        body: { table: selected, id: row[pk] },
      });
      await loadTable(selected, offset);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fade-in">
      <div className="filters">
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          {tables.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button onClick={() => loadTable(selected, offset)}>Refresh</button>
        {data?.primaryKey && <button onClick={openAdd}><Plus size={14} /> Add row</button>}
      </div>
      {error && <div className="error">{error}</div>}
      {loading && <Skeleton height={120} />}
      {data && (
        <div>
          <p className="muted">
            {data.total} rows · primary key: {data.primaryKey || 'none'}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {data.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={i}>
                    {data.columns.map((c) => (
                      <td key={c} className="mono">
                        {readableValue(c, r[c])}
                      </td>
                    ))}
                    <td className="actions">
                      {data.primaryKey && (
                        <>
                          <button onClick={() => openEdit(r)}><Pencil size={14} /> Edit</button>
                          <button className="danger" onClick={() => deleteRow(r)}>
                            <Trash2 size={14} /> Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="filters" style={{ marginTop: 12 }}>
            <button
              disabled={offset === 0}
              onClick={() => loadTable(selected, Math.max(0, offset - 50))}
            >
              Prev
            </button>
            <button
              disabled={offset + 50 >= data.total}
              onClick={() => loadTable(selected, offset + 50)}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {editRow && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3><Pencil size={18} /> Edit row</h3>
            {(data?.columns || []).map((c) => (
              <div key={c}>
                <label>{c}</label>
                <input
                  value={editValues[c] ?? ''}
                  onChange={(e) =>
                    setEditValues((prev) => ({ ...prev, [c]: e.target.value }))
                  }
                />
              </div>
            ))}
            <div className="actions" style={{ marginTop: 12 }}>
              <button onClick={saveEdit} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button className="danger" onClick={() => setEditRow(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {addRow && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3><Plus size={18} /> Add row</h3>
            {(data?.columns || []).map((c) => (
              <div key={c}>
                <label>{c}</label>
                <input
                  value={addRow[c] ?? ''}
                  onChange={(e) =>
                    setAddRow((prev) => ({ ...prev, [c]: e.target.value }))
                  }
                />
              </div>
            ))}
            <div className="actions" style={{ marginTop: 12 }}>
              <button onClick={saveAdd} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button className="danger" onClick={() => setAddRow(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricsView() {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await api('admin/metrics');
      setMetrics(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  return (
    <div className="fade-in">
      <button onClick={load} style={{ marginBottom: 12 }} className="btn-with-icon"><RefreshCw size={14} /> Refresh</button>
      {error && <div className="error">{error}</div>}
      {loading && <Skeleton height={80} />}
      {metrics && (
        <div>
          <div className="stats-grid">
            <StatCard label="Requests (24h)" value={metrics.requests24h} icon={<RadioTower size={24} />} accent />
            <StatCard label="Errors (24h)" value={metrics.errors24h} icon={<CircleAlert size={24} />} />
            {Object.entries(metrics.counts || {}).map(([k, v]) => (
              <StatCard key={k} label={k} value={v} icon={<Database size={24} />} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
