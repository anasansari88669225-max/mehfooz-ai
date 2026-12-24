import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, RefreshCw, Sparkles } from 'lucide-react';
import { api, errorMessage, type Intelligence } from './api';
import { formatDay, formatStamp, severities, severityOrder } from './presentation';
import { Loading, Notice } from './ui';

export function IntelligencePage({ token }: { token: string }) {
  const [brief, setBrief] = useState<Intelligence | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const request = useCallback(async (refresh = false) => {
    const latest = ++requestId.current;
    setBusy(true);
    setError('');
    try {
      const next = await api.intelligence(token, refresh);
      if (latest === requestId.current) setBrief(next);
    } catch (problem) {
      if (latest === requestId.current) setError(errorMessage(problem));
    } finally {
      if (latest === requestId.current) setBusy(false);
    }
  }, [token]);

  useEffect(() => {
    void request();
    return () => { requestId.current++; };
  }, [request]);

  return (
    <div className="intelligence-page">
      {error && <Notice error>{error}</Notice>}
      {!brief && busy && <Loading label="Loading the daily safety brief…" />}
      {brief && <article className="panel safety-brief">
        <header className="panel-heading">
          <div className="panel-title"><span className="panel-symbol"><CalendarDays size={17} /></span><h2>Daily brief · {formatDay(brief.date)}</h2></div>
          <button className="button button-secondary button-small" type="button" onClick={() => void request(true)} disabled={busy}>
            <RefreshCw size={15} className={busy ? 'animate-spin' : ''} /> {busy ? 'Refreshing…' : 'Refresh brief'}
          </button>
        </header>
        <div className="brief-body">
          <div className="brief-source"><Sparkles size={16} /> {brief.source === 'gemini' ? 'Gemini-generated summary' : 'Local report rollup'}
            <time dateTime={brief.generated_at}>Updated {formatStamp(brief.generated_at)} PKT</time>
          </div>
          <p className="brief-summary" dir="auto">{brief.summary}</p>
          <div className="brief-stats">
            <div><strong>{brief.incident_count}</strong><span>Reports today</span></div>
            <div><strong>{brief.active_count}</strong><span>Active</span></div>
            <div><strong>{brief.pending_duplicates}</strong><span>Potential matches</span></div>
          </div>
          {brief.highlights.length > 0 && <div className="brief-highlights">
            <h3>Highlights</h3><ul>{brief.highlights.map((highlight, index) => <li key={index} dir="auto">{highlight}</li>)}</ul>
          </div>}
          <div className="brief-breakdown">
            <section><h3>Risk levels</h3><ul>{severityOrder.map((severity) => (
              <li key={severity}><span>{severities[severity].label}</span><strong>{brief.severity_counts[severity] ?? 0}</strong></li>
            ))}</ul></section>
            <section><h3>Recommended departments</h3><ul>{Object.entries(brief.department_counts).map(([department, count]) => (
              <li key={department}><span>{department}</span><strong>{count}</strong></li>
            ))}</ul></section>
          </div>
        </div>
      </article>}
      {!brief && !busy && <button className="button button-secondary" type="button" onClick={() => void request()}>Retry daily brief</button>}
    </div>
  );
}
