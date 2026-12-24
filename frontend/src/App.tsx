import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Activity, ArrowUpRight, ClipboardList, Clock3, Crosshair, FilePlus2, FileText, KeyRound, LogOut, MapPin, Plus, RefreshCw, Search,
} from 'lucide-react';
import { api, ApiError, errorMessage, getOperatorToken, setOperatorToken, type Health, type Incident } from './api';
import { Dashboard, IncidentList } from './Dashboard';
import { IncidentDrawer } from './IncidentDrawer';
import { IntelligencePage } from './IntelligencePage';
import { currentDate, currentTime } from './presentation';
import { ReportPage } from './ReportPage';
import { TrackPage } from './TrackPage';
import { Loading, ModeBadge, Notice } from './ui';

type Page = 'command' | 'incidents' | 'intelligence' | 'report' | 'track';

const links = [
  { page: 'command', label: 'Command center', icon: Crosshair },
  { page: 'incidents', label: 'Incidents', icon: ClipboardList },
  { page: 'intelligence', label: 'Safety intelligence', icon: FileText },
  { page: 'report', label: 'Report an incident', icon: FilePlus2 },
  { page: 'track', label: 'Track a report', icon: Search },
] as const;

function route() {
  const [path, query] = window.location.hash.slice(1).split('?');
  const page: Page = links.find((link) => link.page === path)?.page || 'report';
  return { page, trackingId: new URLSearchParams(query).get('report') ?? '' };
}

function navigate(page: Page, reportId = '') {
  window.location.hash = reportId ? `${page}?report=${encodeURIComponent(reportId)}` : page;
}

function Login({ health, error, busy, onLogin }: {
  health: Health | null;
  error: string;
  busy: boolean;
  onLogin: (token: string) => void;
}) {
  const [value, setValue] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (value.trim()) onLogin(value.trim());
  }
  return (
    <section className="panel login-card">
      <span className="confirmation-icon"><KeyRound size={24} /></span>
      <h2>Operator access</h2>
      <p>Enter the command center token configured on this server.</p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="operator-token">Operator token</label>
          <input id="operator-token" autoComplete="current-password" type="password" value={value}
            onChange={(event) => setValue(event.target.value)} required />
        </div>
        <button className="button button-primary" type="submit" disabled={busy || !health}>{busy ? 'Connecting…' : 'Open command center'}</button>
      </form>
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}

function App() {
  const [location, setLocation] = useState(route);
  const [lookup, setLookup] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState('');
  const [token, setToken] = useState(() => getOperatorToken(null));
  const [storedToken, setStoredToken] = useState(() => Boolean(getOperatorToken(null)));
  const [authorized, setAuthorized] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [feedError, setFeedError] = useState('');
  const [feedBusy, setFeedBusy] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [selected, setSelected] = useState('');
  const currentSelection = useRef('');
  const [detail, setDetail] = useState<Incident | null>(null);
  const [detailError, setDetailError] = useState('');
  const feedId = useRef(0);
  const detailId = useRef(0);
  const healthId = useRef(0);
  const demoBlocked = useRef(false);
  const operatorPage = location.page !== 'report' && location.page !== 'track';

  const checkHealth = useCallback(async () => {
    const current = ++healthId.current;
    try {
      const result = await api.health();
      if (current !== healthId.current) return;
      setHealth(result);
      setHealthError('');
      if (!demoBlocked.current) setToken((previous) => previous || getOperatorToken(result));
    } catch (problem) {
      if (current === healthId.current) setHealthError(errorMessage(problem));
    }
  }, []);

  const fetchFeed = useCallback(async (operatorToken: string, showProgress = false) => {
    const current = ++feedId.current;
    if (showProgress) setFeedBusy(true);
    try {
      const result = await api.incidents(operatorToken);
      if (current !== feedId.current) return;
      setIncidents(result.incidents);
      setLastSync(new Date());
      setAuthorized(true);
      setFeedError('');
      setLoginError('');
    } catch (problem) {
      if (current !== feedId.current) return;
      if (problem instanceof ApiError && [401, 403].includes(problem.status)) {
        demoBlocked.current = true;
        setOperatorToken('');
        setStoredToken(false);
        setToken('');
        setAuthorized(false);
        currentSelection.current = '';
        setSelected('');
        setIncidents([]);
        setLoginError('Enter a valid operator token.');
      } else {
        setFeedError(errorMessage(problem));
      }
    } finally {
      if (current === feedId.current) setFeedBusy(false);
    }
  }, []);

  useEffect(() => {
    const onRoute = () => {
      setLocation(route());
      currentSelection.current = '';
      setSelected('');
      detailId.current++;
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onRoute);
    const ticker = window.setInterval(() => setClock(new Date()), 15_000);
    void checkHealth();
    const healthTicker = window.setInterval(() => {
      if (!document.hidden) void checkHealth();
    }, 30_000);
    return () => {
      window.removeEventListener('hashchange', onRoute);
      window.clearInterval(ticker);
      window.clearInterval(healthTicker);
      healthId.current++;
    };
  }, [checkHealth]);

  useEffect(() => {
    if (!token || !operatorPage) return;
    void fetchFeed(token, true);
    const ticker = window.setInterval(() => {
      if (!document.hidden) void fetchFeed(token);
    }, 15_000);
    return () => {
      window.clearInterval(ticker);
      feedId.current++;
    };
  }, [token, operatorPage, fetchFeed]);

  async function login(value: string) {
    setLoginBusy(true);
    setLoginError('');
    try {
      const result = await api.incidents(value);
      setOperatorToken(value);
      setStoredToken(true);
      setToken(value);
      setIncidents(result.incidents);
      setLastSync(new Date());
      setAuthorized(true);
      setFeedError('');
    } catch (problem) {
      setLoginError(errorMessage(problem));
    } finally {
      setLoginBusy(false);
    }
  }

  function logout() {
    demoBlocked.current = true;
    setOperatorToken('');
    setToken('');
    setStoredToken(false);
    setAuthorized(false);
    setIncidents([]);
    currentSelection.current = '';
    setSelected('');
    detailId.current++;
    feedId.current++;
  }

  function openIncident(id: string) {
    const current = ++detailId.current;
    currentSelection.current = id;
    setSelected(id);
    setDetail(incidents.find((incident) => incident.tracking_id === id) ?? null);
    setDetailError('');
    void api.detail(token, id).then(
      (record) => { if (current === detailId.current) setDetail(record); },
      (problem) => { if (current === detailId.current) setDetailError(errorMessage(problem)); },
    );
  }

  function updateIncident(incident: Incident) {
    if (currentSelection.current === incident.tracking_id) {
      detailId.current++;
      setDetail(incident);
    }
    setIncidents((previous) => previous.map((row) => row.tracking_id === incident.tracking_id ? incident : row));
    void fetchFeed(token);
  }

  function lookupReport(id: string) {
    if (location.trackingId === id && location.page === 'track') setLookup((version) => version + 1);
    else navigate('track', id);
  }

  return (
    <div className={operatorPage ? 'app-shell' : 'portal'}>
      {!operatorPage && <header className="mast">
        <a href="#report" className="identity"><img src="/mehfooz.svg" alt="" />Mehfooz AI</a>
        <nav aria-label="Citizen portal">
          <a href="#report" aria-current={location.page === 'report' ? 'page' : undefined}>Report</a>
          <a href="#track" aria-current={location.page === 'track' ? 'page' : undefined}>Track</a>
        </nav>
        <a aria-label="Command center" className="operator-link" href="#command"><span>Command center</span><ArrowUpRight size={18}/></a>
      </header>}
      <a href="#main" className="skip-link" onClick={(event) => {
        event.preventDefault();
        document.getElementById('main')?.focus();
      }}>Skip to content</a>
      {operatorPage && <aside className="sidebar">
        <a href="#command" className="brand">
          <img src="/mehfooz.svg" width={42} height={42} alt="" />
          <div><strong>Mehfooz AI</strong><small>Karachi Safety Network</small></div>
        </a>
        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="nav-section">
            <span className="nav-label">Operations</span>
            {links.slice(0, 3).map(({ page, label, icon: Icon }) => (
              <a key={page} href={`#${page}`} aria-current={location.page === page ? 'page' : undefined}><Icon size={18} /> {label}</a>
            ))}
          </div>
          <div className="nav-section">
            <span className="nav-label">Citizen portal</span>
            {links.slice(3).map(({ page, label, icon: Icon }) => (
              <a key={page} href={`#${page}`} aria-current={location.page === page ? 'page' : undefined}><Icon size={18} /> {label}</a>
            ))}
          </div>
        </nav>
        <div className="sidebar-foot">
          <span><Activity size={16} /> Simulated operations</span>
          <p>Department routing and incident updates stay inside this exercise.</p>
          {storedToken && <button type="button" className="button button-quiet" onClick={logout}><LogOut size={15} /> Lock command center</button>}
        </div>
      </aside>}
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-place"><MapPin size={16} aria-hidden="true" /><span>Karachi, Pakistan</span></div>
          <div className="topbar-tools">
            <time className="pkt-clock" aria-label="Current time in Pakistan"><Clock3 size={14} /> {currentTime(clock)} PKT</time>
            <ModeBadge health={health} />
          </div>
        </header>
        <main id="main" tabIndex={-1} className={`main-content${operatorPage ? '' : ' main-citizen'}`}>
          {healthError && <Notice error>{healthError} <button type="button" className="text-button" onClick={() => void checkHealth()}>Retry service</button></Notice>}
          {operatorPage && <>
            <div className="page-heading">
              <div>
                {location.page === 'command' && <div className="operational-date"><span className="status-dot" />{currentDate(clock)}</div>}
                <h1>{links.find((link) => link.page === location.page)?.label}</h1>
                {location.page === 'command' && <p>Review city reports and coordinate simulated response.</p>}
                {location.page === 'incidents' && <p>Investigate reports, compare potential matches, and update status.</p>}
                {location.page === 'intelligence' && <p>Review risk patterns from today’s Karachi reports.</p>}
              </div>
              <div className="heading-actions">
                {authorized && location.page !== 'intelligence' && <button type="button" className="icon-button" aria-label="Refresh incidents"
                  title={lastSync ? `Last updated at ${currentTime(lastSync)} PKT` : 'Refresh incidents'}
                  onClick={() => void fetchFeed(token, true)} disabled={feedBusy}><RefreshCw size={17} className={feedBusy ? 'animate-spin' : ''} /></button>}
                <a href="#report" className="button button-primary"><Plus size={19} /> New report</a>
              </div>
            </div>
            {feedError && <Notice error>{feedError} <button className="text-button" type="button" onClick={() => void fetchFeed(token, true)}>Retry incidents</button></Notice>}
            {!authorized && token && !feedError && <Loading label="Connecting to the command center…" />}
            {!authorized && !token && <Login health={health} error={loginError} busy={loginBusy} onLogin={(value) => void login(value)} />}
            {authorized && location.page === 'command' && <Dashboard incidents={incidents} onSelect={openIncident} onAll={() => navigate('incidents')} />}
            {authorized && location.page === 'incidents' && <IncidentList incidents={incidents} onSelect={openIncident} />}
            {authorized && location.page === 'intelligence' && <IntelligencePage token={token} />}
          </>}
          {location.page === 'report' && <ReportPage health={health} onTrack={lookupReport}
            onReported={() => { if (token) void fetchFeed(token); }} />}
          {location.page === 'track' && <TrackPage key={lookup} trackingId={location.trackingId} onLookup={lookupReport} />}
          <footer className="main-footer"><span>Mehfooz AI · Codestorm Karachi</span><span>Simulated public safety network</span></footer>
        </main>
      </div>
      {authorized && selected && <IncidentDrawer key={selected} incident={detail} error={detailError} token={token}
        onClose={() => { detailId.current++; currentSelection.current = ''; setSelected(''); }} onUpdated={updateIncident} onRelated={openIncident} />}
    </div>
  );
}

export default App;
