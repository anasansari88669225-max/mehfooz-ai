import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AudioLines, Camera, Building2, Check, GitCompareArrows, MapPin, Sparkles, X } from 'lucide-react';
import { api, errorMessage, type DuplicateDecision, type Incident, type Status } from './api';
import { categories, formatStamp, languages, statuses } from './presentation';
import { Loading, Notice, SeverityBadge, StatusBadge, SyntheticBadge, Timeline } from './ui';

const transitions: Record<Status, Status[]> = {
  reported: ['under_review', 'in_progress', 'resolved'],
  under_review: ['in_progress', 'resolved'],
  in_progress: ['under_review', 'resolved'],
  resolved: ['under_review'],
};

const analysisSources = { gemini: 'Gemini analysis', offline: 'Offline heuristic', synthetic: 'Synthetic sample' };

export function IncidentDrawer({ incident, error, token, onClose, onUpdated, onRelated }: {
  incident: Incident | null;
  error: string;
  token: string;
  onClose: () => void;
  onUpdated: (incident: Incident) => void;
  onRelated: (trackingId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [nextStatus, setNextStatus] = useState<Status | ''>('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState('');
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!incident || !nextStatus || pending) return;
    setPending('status');
    setProblem('');
    setSaved('');
    try {
      const updated = await api.status(token, incident.tracking_id, nextStatus, note.trim());
      onUpdated(updated);
      setNextStatus('');
      setNote('');
      setSaved('Incident status updated.');
    } catch (cause) {
      setProblem(errorMessage(cause));
    } finally {
      setPending('');
    }
  }

  async function saveMatch(candidateId: string, decision: Exclude<DuplicateDecision, 'pending'>) {
    if (!incident || pending) return;
    setPending(candidateId);
    setProblem('');
    setSaved('');
    try {
      onUpdated(await api.duplicate(token, incident.tracking_id, candidateId, decision));
      setSaved(decision === 'confirmed' ? 'Related reports confirmed.' : 'Potential match dismissed.');
    } catch (cause) {
      setProblem(errorMessage(cause));
    } finally {
      setPending('');
    }
  }

  return (
    <dialog className="incident-drawer" ref={dialog} aria-labelledby="incident-title" onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}>
      <header className="drawer-header">
        <div><div className="readout">{incident?.tracking_id ?? 'INCIDENT REVIEW'}</div>
          <h2 id="incident-title" dir="auto">{incident?.title ?? 'Incident details'}</h2></div>
        <button autoFocus type="button" className="icon-button" aria-label="Close incident review" onClick={onClose}><X size={20} /></button>
      </header>
      <div className="drawer-body">
        {error && <Notice error>{error}</Notice>}
        {!incident && !error && <Loading label="Loading incident details…" />}
        {incident && <>
          <div className="drawer-meta">
            <div className="flex flex-wrap gap-2"><SeverityBadge severity={incident.analysis.severity} /><StatusBadge status={incident.status} />{incident.synthetic && <SyntheticBadge />}</div>
            <p><MapPin size={15} /><span dir="auto">{incident.location_label || 'Location unspecified'}</span><span>·</span>{formatStamp(incident.created_at)} PKT</p>
            <div className="metadata-tags"><span>{categories[incident.analysis.category]}</span><span>{languages[incident.analysis.language]}</span>
              {incident.modalities.map((modality) => <span key={modality}>{modality}</span>)}
            </div>
          </div>
          <section className="drawer-section">
            <h3><Sparkles size={17} /> {analysisSources[incident.analysis_source]}</h3>
            <p dir="auto">{incident.analysis.summary}</p>
            <div className="risk-rationale"><strong>Why this risk level?</strong><p dir="auto">{incident.analysis.risk_reason}</p></div>
            {incident.analysis.visual_findings.length > 0 && <div className="media-findings">
              <h4><Camera size={16}/>Image observations</h4><ul>{incident.analysis.visual_findings.map((finding, index) => <li dir="auto" key={index}>{finding}</li>)}</ul>
            </div>}
            {incident.analysis.audio_summary && <div className="media-findings"><h4><AudioLines size={16}/>Audio observations</h4><p dir="auto">{incident.analysis.audio_summary}</p></div>}
            <div className="routing-box"><Building2 size={18} /><div><small>Suggested department · simulation</small><strong>{incident.analysis.department}</strong></div></div>
            {incident.description && <details className="original-report"><summary>Submitted description</summary><p dir="auto">{incident.description}</p></details>}
          </section>
          <section className="drawer-section">
            <h3><GitCompareArrows size={18} /> Potential matches <span className="pill-count">{incident.duplicates.filter((match) => match.decision === 'pending').length}</span></h3>
            {incident.duplicates.length === 0 && <p>No related reports found in the comparison window.</p>}
            {incident.duplicates.map((match) => (
              <article className="duplicate-card" key={match.tracking_id}>
                <div className="duplicate-top">
                  <button type="button" className="text-button" onClick={() => onRelated(match.tracking_id)}>{match.title}</button>
                  <span className={`badge match-${match.decision}`}>{match.decision}</span>
                </div>
                <p className="duplicate-distance">
                  {match.distance_m !== null ? `${Math.round(match.distance_m)} m apart` : 'Distance unavailable'}
                  {' · '}{Math.round(match.minutes_apart)} min apart
                </p>
                <p dir="auto">{match.rationale}</p>
                {match.shared_tags.length > 0 && <div className="metadata-tags">{match.shared_tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
                {match.decision === 'pending' && <div className="duplicate-actions">
                  <button className="button button-primary button-small" type="button" disabled={Boolean(pending)}
                    onClick={() => void saveMatch(match.tracking_id, 'confirmed')}><Check size={15} /> Confirm match</button>
                  <button className="button button-quiet button-small" type="button" disabled={Boolean(pending)}
                    onClick={() => void saveMatch(match.tracking_id, 'dismissed')}>Dismiss</button>
                </div>}
              </article>
            ))}
          </section>
          <section className="drawer-section">
            <h3>Update incident status</h3>
            <form className="status-form" onSubmit={saveStatus}>
              <div className="field">
                <label htmlFor="new-status">New status</label>
                <select id="new-status" value={nextStatus} onChange={(event) => setNextStatus(event.target.value as Status | '')} required>
                  <option value="">Choose a status</option>
                  {transitions[incident.status].map((status) => <option key={status} value={status}>{statuses[status]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="status-note">Public status note <small>Optional</small></label>
                <textarea id="status-note" value={note} dir="auto" onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} />
              </div>
              <button className="button button-primary" type="submit" disabled={!nextStatus || Boolean(pending)}>
                {pending === 'status' ? 'Saving…' : 'Save status'}
              </button>
            </form>
            {problem && <Notice error>{problem}</Notice>}
            {saved && <div className="saved-message" role="status"><Check size={15} /> {saved}</div>}
          </section>
          <section className="drawer-section"><h3>Resolution timeline</h3><Timeline report={incident} /></section>
        </>}
      </div>
    </dialog>
  );
}
