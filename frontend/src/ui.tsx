import type { ReactNode } from 'react';
import { Check, ClipboardList, Search, Wrench, AlertCircle, CircleDot, FlaskConical, LoaderCircle, Sparkles } from 'lucide-react';
import type { Health, Severity, Status, TrackReport } from './api';
import { formatStamp, severities, statuses } from './presentation';

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`badge severity-${severity}`}><CircleDot size={12} />{severities[severity].label}</span>;
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge status-${status}`}><span className="status-dot" />{statuses[status]}</span>;
}

export function SyntheticBadge() {
  return <span className="badge synthetic-badge"><FlaskConical size={12} /> Synthetic</span>;
}

export function ModeBadge({ health }: { health: Health | null }) {
  if (!health) return <span className="badge mode-unavailable"><span className="status-dot" /> Service pending</span>;
  if (health.mode === 'offline') {
    return <span className="badge mode-offline"><FlaskConical size={13} /> Offline demo</span>;
  }
  return <span className="badge mode-gemini" title={health.model ?? undefined}><Sparkles size={13} /> Gemini enabled</span>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <div className={`notice${error ? ' notice-error' : ''}`} role={error ? 'alert' : 'status'}>
      <AlertCircle size={17} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return <div className="loading" role="status"><LoaderCircle size={20} className="animate-spin" /> {label}</div>;
}

export function Timeline({ report }: { report: Pick<TrackReport, 'timeline'> }) {
  const icons = { reported: ClipboardList, under_review: Search, in_progress: Wrench, resolved: Check };
  const events = [...report.timeline].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <ol className="timeline">
      {events.map((entry, index) => {
        const EventIcon = icons[entry.status];
        return (
          <li key={`${entry.created_at}-${index}`}>
            <div className={`timeline-dot timeline-${entry.status}`}><EventIcon size={16}/></div>
            <div className="timeline-item">
              <div className="timeline-header"><strong>{statuses[entry.status]}</strong><time dateTime={entry.created_at}>{formatStamp(entry.created_at)} PKT</time></div>
              {entry.note && <p dir="auto">{entry.note}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
