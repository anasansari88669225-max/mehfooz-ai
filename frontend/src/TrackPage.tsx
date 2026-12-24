import { useEffect, useState, type FormEvent } from 'react';
import { Radio, Search } from 'lucide-react';
import { api, errorMessage, type TrackReport } from './api';
import { formatStamp } from './presentation';
import { Loading, Notice, StatusBadge, SyntheticBadge, Timeline } from './ui';

export function TrackPage({ trackingId, onLookup }: { trackingId: string; onLookup: (id: string) => void }) {
  const [query, setQuery] = useState(trackingId);
  const [report, setReport] = useState<TrackReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(Boolean(trackingId));

  useEffect(() => {
    setQuery(trackingId);
    setReport(null);
    setError('');
    setBusy(Boolean(trackingId));
    if (!trackingId) return;
    let active = true;
    let checking = false;
    async function check() {
      if (checking) return;
      checking = true;
      try {
        const latest = await api.track(trackingId);
        if (active) {
          setReport(latest);
          setError('');
        }
      } catch (problem) {
        if (active) setError(errorMessage(problem));
      } finally {
        checking = false;
        if (active) setBusy(false);
      }
    }
    void check();
    const interval = window.setInterval(() => {
      if (!document.hidden) void check();
    }, 12_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [trackingId]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = query.trim();
    if (id) onLookup(id);
  }

  return (
    <section className="citizen-page track-page" aria-labelledby="track-title">
      <div className="page-heading"><div>
        <h1 id="track-title">Track a report</h1>
        <p>Use the tracking ID from your submission to see its status and history.</p>
      </div></div>
      <form className="panel lookup-form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="tracking-id">Tracking ID</label>
          <input id="tracking-id" value={query} onChange={(event) => setQuery(event.target.value)}
            autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={100} required />
        </div>
        <button className="button button-primary" type="submit"><Search size={17} /> Look up report</button>
      </form>
      {busy && <Loading label="Looking up the report…" />}
      {error && <Notice error>{error}</Notice>}
      {report && (
        <article className="panel track-result" aria-live="polite">
          <header className="track-result-header">
            <div>
              <div className="readout">{report.tracking_id}</div>
              <h2 dir="auto">{report.title}</h2>
              <p>Submitted {formatStamp(report.created_at)} PKT</p>
            </div>
            <div className="flex flex-wrap gap-2"><StatusBadge status={report.status} />{report.synthetic && <SyntheticBadge />}</div>
          </header>
          <div className="track-timeline">
            <header><h3>Status history</h3><span><Radio size={14} /> Refreshes automatically</span></header>
            <Timeline report={report} />
          </div>
        </article>
      )}
    </section>
  );
}
