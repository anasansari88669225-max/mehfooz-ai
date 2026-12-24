import { lazy, Suspense, useMemo, useState } from 'react';
import { Activity, ArrowRight, BellRing, ChevronRight, ClipboardList, GitCompareArrows, Layers, MapPin, Search } from 'lucide-react';
import type { Incident, Severity, Status } from './api';
import { categories, relativeTime, severities, severityOrder, statuses } from './presentation';
import { Loading, SeverityBadge, StatusBadge, SyntheticBadge } from './ui';

const IncidentMap = lazy(() => import('./IncidentMap').then((module) => ({ default: module.IncidentMap })));
const Charts = lazy(() => import('./DashboardCharts').then((module) => ({ default: module.DashboardCharts })));

export function pendingMatches(incidents: Incident[]) {
  const matches = incidents.flatMap((incident) => incident.duplicates
    .filter((candidate) => candidate.decision === 'pending')
    .map((candidate) => [incident.tracking_id, candidate.tracking_id].sort().join('|')));
  return new Set(matches).size;
}

function IncidentRows({ incidents, onSelect, expanded = false }: {
  incidents: Incident[];
  onSelect: (id: string) => void;
  expanded?: boolean;
}) {
  if (!incidents.length) return <div className="empty-state"><ClipboardList size={25} /><p>No reports in this view.</p></div>;
  return (
    <ul className={`incident-rows${expanded ? ' incident-rows-expanded' : ''}`}>
      {incidents.map((incident) => (
        <li key={incident.tracking_id}>
          <button className="incident-row" type="button" onClick={() => onSelect(incident.tracking_id)}
            aria-label={`Review ${incident.title} (${incident.tracking_id})`}>
            <i className="incident-signal" aria-hidden="true" style={{ background: severities[incident.analysis.severity].color }} />
            <div className="incident-row-main">
              <strong dir="auto">{incident.title}</strong>
              <span className="incident-location"><MapPin size={12} /> <span dir="auto">{incident.location_label || 'Location unspecified'}</span></span>
            </div>
            {expanded && <span className="incident-category">{categories[incident.analysis.category]}</span>}
            <div className="incident-row-meta">
              <SeverityBadge severity={incident.analysis.severity} />
              <span className="incident-time">{relativeTime(incident.created_at)}</span>
            </div>
            {expanded && <div className="row-status"><StatusBadge status={incident.status} /></div>}
            {expanded && <div className="row-synthetic">{incident.synthetic && <SyntheticBadge />}</div>}
            <ChevronRight className="row-arrow" size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function SeveritySelect({ severity, onChange }: { severity: Severity | 'all'; onChange: (severity: Severity | 'all') => void }) {
  return (
    <select className="filter-select" aria-label="Filter by risk" value={severity}
      onChange={(event) => onChange(event.target.value as Severity | 'all')}>
      <option value="all">All risk levels</option>
      {severityOrder.map((level) => <option key={level} value={level}>{severities[level].label}</option>)}
    </select>
  );
}

export function Dashboard({ incidents, onSelect, onAll }: {
  incidents: Incident[];
  onSelect: (id: string) => void;
  onAll: () => void;
}) {
  const [severity, setSeverity] = useState<Severity | 'all'>('all');
  const shown = useMemo(() => incidents.filter((incident) => severity === 'all' || incident.analysis.severity === severity), [incidents, severity]);
  const metrics = [
    { label: 'Total reports', value: incidents.length, icon: Layers, tone: 'mint' },
    { label: 'Active incidents', value: incidents.filter((incident) => incident.status !== 'resolved').length, icon: Activity, tone: 'blue' },
    { label: 'Critical & high', value: incidents.filter((incident) =>
      incident.status !== 'resolved' && ['critical', 'high'].includes(incident.analysis.severity)).length, icon: BellRing, tone: 'red' },
    { label: 'Potential matches', value: pendingMatches(incidents), icon: GitCompareArrows, tone: 'amber' },
  ];
  return (
    <>
      <div className="metrics" aria-label="Incident overview">
        {metrics.map(({ label, value, icon: Icon, tone }) => (
          <div className="panel metric" key={label}>
            <div><div className="metric-label">{label}</div><div className="metric-value">{value.toLocaleString()}</div></div>
            <span className={`metric-icon tone-${tone}`}><Icon size={20} aria-hidden="true" /></span>
          </div>
        ))}
      </div>
      <div className="operations-grid">
        <Suspense fallback={<div className="panel"><Loading label="Loading the map…" /></div>}>
          <IncidentMap incidents={shown} onSelect={onSelect} />
        </Suspense>
        <section className="panel feed-panel" aria-labelledby="feed-title">
          <header className="panel-heading">
            <div className="panel-title"><span className="panel-symbol"><Activity size={17} /></span><h2 id="feed-title">Incident feed</h2></div>
            <SeveritySelect severity={severity} onChange={setSeverity} />
          </header>
          <div className="feed-scroll"><IncidentRows incidents={shown} onSelect={onSelect} /></div>
          <footer className="feed-footer"><button className="button button-quiet" type="button" onClick={onAll}>View all incidents <ArrowRight size={16} /></button></footer>
        </section>
      </div>
      <Suspense fallback={<Loading label="Loading incident charts…" />}><Charts incidents={incidents} /></Suspense>
    </>
  );
}

export function IncidentList({ incidents, onSelect }: { incidents: Incident[]; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [severity, setSeverity] = useState<Severity | 'all'>('all');
  const [status, setStatus] = useState<Status | 'all'>('all');
  const needle = query.trim().toLocaleLowerCase();
  const filtered = incidents.filter((incident) => {
    const matches = [incident.title, incident.location_label, incident.tracking_id].join(' ').toLocaleLowerCase().includes(needle);
    return matches && (severity === 'all' || incident.analysis.severity === severity) && (status === 'all' || incident.status === status);
  });
  return (
    <section className="panel list-panel" aria-label="Incident registry">
      <div className="list-toolbar">
        <label className="search-field"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Search incidents" placeholder="Search title, area, or tracking ID" value={query}
            onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="list-filters">
          <SeveritySelect severity={severity} onChange={setSeverity} />
          <select className="filter-select" aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value as Status | 'all')}>
            <option value="all">All statuses</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="list-count">{filtered.length} reports</div>
      <IncidentRows incidents={filtered} onSelect={onSelect} expanded />
    </section>
  );
}
