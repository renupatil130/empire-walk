import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, isSignedIn, login, signOut } from './api';
import { Audit, Challenges, Cities, Groups, Overview, Reports, Suspicious, Territory, Users } from './pages';
import { ChatModeration, CoinSpots, Economy, Offers, Payouts } from './economy';
import './styles.css';

const PAGES = {
  overview: ['Overview', Overview],
  cities: ['Cities', Cities],
  users: ['Users', Users],
  groups: ['Groups', Groups],
  suspicious: ['Suspicious GPS', Suspicious],
  reports: ['Reports & complaints', Reports],
  economy: ['Treasury & economy', Economy],
  payouts: ['Cash-outs & KYC', Payouts],
  spots: ['Coin spots', CoinSpots],
  offers: ['Partners & offers', Offers],
  chat: ['Chat reports', ChatModeration],
  challenges: ['Challenges & battles', Challenges],
  territory: ['Territory rules', Territory],
  audit: ['Audit log', Audit],
} as const;
type PageKey = keyof typeof PAGES;

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  return (
    <form className="card login" onSubmit={async (e) => {
      e.preventDefault();
      try { await login(email, password); onDone(); } catch (err: any) { setError(err.message); }
    }}>
      <div className="brand" style={{ color: 'var(--accent)', fontSize: 18 }}>IMPERIAL COMMAND</div>
      <input placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
      <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      {error && <div className="error">{error}</div>}
      <button className="btn solid" type="submit">Sign in</button>
    </form>
  );
}

function App() {
  const [signedIn, setSignedIn] = useState(isSignedIn());
  const [page, setPage] = useState<PageKey>((location.hash.slice(1) as PageKey) in PAGES ? (location.hash.slice(1) as PageKey) : 'overview');
  const [counts, setCounts] = useState<{ pending_reviews: number; open_reports: number; cash_pending?: number } | null>(null);

  useEffect(() => { location.hash = page; }, [page]);
  useEffect(() => {
    if (!signedIn) return;
    Promise.all([api('/admin/overview'), api('/admin/economy')])
      .then(([o, e]) => setCounts({ ...o, cash_pending: e.redemptions.cash_pending + e.kycPending })).catch(() => {});
  }, [signedIn, page]);

  if (!signedIn) return <Login onDone={() => setSignedIn(true)} />;
  const Page = PAGES[page][1];
  const badge = (k: PageKey) => (k === 'suspicious' ? counts?.pending_reviews : k === 'reports' ? counts?.open_reports : k === 'payouts' ? counts?.cash_pending : 0);

  return (
    <div className="layout">
      <nav className="nav">
        <div className="brand">EMPIRE WALK<br /><span className="muted" style={{ fontSize: 10 }}>IMPERIAL COMMAND</span></div>
        {(Object.keys(PAGES) as PageKey[]).map((k) => (
          <button key={k} className={page === k ? 'active' : ''} onClick={() => setPage(k)}>
            {PAGES[k][0]}{badge(k) ? <span className="badge">{badge(k)}</span> : null}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <button onClick={() => { signOut(); setSignedIn(false); }}>Sign out</button>
      </nav>
      <main><Page /></main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
