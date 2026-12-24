import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, ChevronDown, ClipboardCheck, LocateFixed, MapPin, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { api, errorMessage, type Health, type Submission } from './api';
import { VoiceResponse, prepareVoice } from './VoiceResponse';
import { LiveVoice } from './LiveVoice';
import { CitizenMap } from './CitizenMap';
import { MediaPicker, VoiceRecorder } from './MediaInput';
import { Loading, ModeBadge, Notice, StatusBadge, SyntheticBadge } from './ui';

type Locale = 'en' | 'ur' | 'roman';
const copy = {
  en: {
    title: 'Report an incident', intro: 'Share what happened and where. An operator can review the report and update its status.',
    incident: 'Incident details', description: 'Describe the hazard', placeholder: 'What happened? Describe the hazard.',
    media: 'Supporting media', location: 'Incident location', locationLabel: 'Area or nearby landmark', submit: 'Submit report',
  },
  ur: {
    title: 'حفاظتی خطرے کی اطلاع دیں', intro: 'بتائیں کہ کیا ہوا اور کہاں۔ کمانڈ سینٹر کا عملہ رپورٹ کا جائزہ لے سکتا ہے اور اس کی صورتحال اپ ڈیٹ کر سکتا ہے۔',
    incident: 'واقعے کی تفصیلات', description: 'خطرے کی وضاحت کریں', placeholder: 'مثلاً بس اسٹاپ کے قریب بائیں لین میں گہرا گڑھا بن گیا ہے۔',
    media: 'تصویر یا آواز شامل کریں', location: 'واقعے کی جگہ', locationLabel: 'علاقہ یا قریبی نشان', submit: 'رپورٹ بھیجیں',
  },
  roman: {
    title: 'Khatre ki report karein', intro: 'Batayein kya hua aur kahan. Command center ka operator report dekh kar us ka status update kar sakta hai.',
    incident: 'Waqia ki tafseel', description: 'Khatre ki wazahat karein', placeholder: 'Misal ke taur par, bus stop ke paas baen lane mein gehra gaddha hai.',
    media: 'Tasveer ya audio shamil karein', location: 'Waqia ki jagah', locationLabel: 'Ilaqay ya qareebi nishan ka naam', submit: 'Report bhejein',
  },
};

export function ReportPage({ health, onTrack, onReported }: {
  health: Health | null;
  onTrack: (id: string) => void;
  onReported: () => void;
}) {
  const [locale, setLocale] = useState<Locale>('en');
  const [description, setDescription] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [coordinateFields, setCoordinateFields] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [audio, setAudio] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [consent, setConsent] = useState(false);
  const [synthetic, setSynthetic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [locationError, setLocationError] = useState('');
  const [report, setReport] = useState<Submission | null>(null);
  const [copied, setCopied] = useState(false);
  const [review, setReview] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const dragStart = useRef(0);
  const sheet = useRef<HTMLElement>(null);
  const labels = copy[locale];
  const live = health?.mode === 'gemini';
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (review) sheet.current?.querySelector('h1')?.focus();
  }, [review]);
  useEffect(() => { if (report) resultHeading.current?.focus(); }, [report]);
  useEffect(() => {
    if (!image) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function useGps() {
    if (!navigator.geolocation) {
      setLocationError('This browser does not provide location access.');
      return;
    }
    setGpsBusy(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLatitude(coords.latitude.toFixed(5));
        setLongitude(coords.longitude.toFixed(5));
        setCoordinateFields(true);
        setGpsBusy(false);
      },
      () => {
        setLocationError('Location access is unavailable. Enter a nearby landmark or coordinates.');
        setGpsBusy(false);
      },
      { enableHighAccuracy: false, timeout: 9000, maximumAge: 60_000 },
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!description.trim() && !image && !audio) {
      sheet.current?.querySelector('textarea')?.focus();
      setError('Add a description, image, or audio recording before submitting.');
      return;
    }
    if (Boolean(latitude) !== Boolean(longitude)) {
      setError('Enter both latitude and longitude, or leave both blank.');
      return;
    }
    if (!review) {
      setReview(true);
      sheet.current?.scrollTo(0, 0);
      return;
    }
    const body = new FormData();
    body.set('description', description.trim());
    if (locationLabel.trim()) body.set('location_label', locationLabel.trim());
    if (latitude && longitude) {
      body.set('latitude', latitude);
      body.set('longitude', longitude);
    }
    if (image) body.set('image', image, image.name);
    if (audio) body.set('audio', audio, audio.name);
    if (consent) body.set('consent', 'true');
    if (synthetic) body.set('synthetic', 'true');
    if (!live) prepareVoice();
    setBusy(true);
    try {
      setReport(await api.report(body));
      onReported();
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setReport(null);
    setReview(false);
    setCopied(false);
    setDescription('');
    setLocationLabel('');
    setLatitude('');
    setLongitude('');
    setImage(null);
    setAudio(null);
    setCoordinateFields(false);
    setConsent(false);
    setSynthetic(false);
    setError('');
    setLocationError('');
    setMediaError('');
  }

  const map = <CitizenMap latitude={latitude} longitude={longitude} locked={review || Boolean(report)}
    onPick={(lat, lng) => {
      setLatitude(lat.toFixed(5));
      setLongitude(lng.toFixed(5));
      setLocationError('');
    }} />;

  if (report) {
    return (
      <>{map}<section className="citizen-page citizen-result" aria-labelledby="result-title">
        <motion.div className="panel report-result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <span className="confirmation-icon"><ClipboardCheck size={30} /></span>
          <h1 id="result-title" tabIndex={-1} ref={resultHeading}>Report submitted</h1>
          {report.analysis_source === 'offline'
            ? <VoiceResponse report={report} locale={locale} description={description} />
            : <p role="status">Your report was saved. Emergency services were not contacted or dispatched.</p>}
          <p>Keep your tracking ID to check for updates.</p>
          <div className="tracking-id">
            <span>{report.tracking_id}</span>
            <button type="button" className="button button-quiet" onClick={async () => {
              try {
                await navigator.clipboard.writeText(report.tracking_id);
                setCopied(true);
              } catch {
                setError('Select and copy the tracking ID.');
              }
            }}>{copied ? <><Check size={15} /> Copied</> : 'Copy ID'}</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={report.status} />{report.synthetic && <SyntheticBadge />}
          </div>
          {error && <Notice error>{error}</Notice>}
          <div className="result-actions">
            <button className="button button-primary" type="button" onClick={() => onTrack(report.tracking_id)}>Track this report <ArrowRight size={17} /></button>
            <button className="button button-secondary" type="button" onClick={reset}>Submit another report</button>
          </div>
        </motion.div>
      </section></>
    );
  }

  return (
    <>{map}
    <section ref={sheet} className={`citizen-page sheet${collapsed ? ' compact' : ''}`} aria-labelledby="report-title">
      <button type="button" className="handle" aria-expanded={!collapsed} aria-label={collapsed ? 'Expand report' : 'Collapse report'}
        onPointerDown={event => {
          dragStart.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={event => {
          const distance = event.clientY - dragStart.current;
          if (Math.abs(distance) > 24) {
            sheet.current?.scrollTo(0, 0);
            setCollapsed(distance > 0);
          }
        }}
        onClick={event => {
          if (event.detail && Math.abs(event.clientY - dragStart.current) > 24) return;
          sheet.current?.scrollTo(0, 0); setCollapsed(!collapsed); }}><span/></button>
      <div hidden={collapsed}>
      <div className="sheet-meta"><ModeBadge health={health}/><span>Simulation</span></div>
      <div className="page-heading citizen-heading">
        <div lang={locale === 'ur' ? 'ur' : 'en'} dir={locale === 'ur' ? 'rtl' : 'ltr'}>
          <h1 id="report-title" tabIndex={-1}>{review ? (locale === 'ur' ? 'رپورٹ کا جائزہ' : 'Review report') : labels.title}</h1>
        </div>
        <div hidden={review} className="language-control" role="group" aria-label="Report language">
          <button type="button" aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>English</button>
          <button type="button" aria-pressed={locale === 'ur'} onClick={() => setLocale('ur')} lang="ur">اردو</button>
          <button type="button" aria-pressed={locale === 'roman'} onClick={() => setLocale('roman')}>Roman Urdu</button>
        </div>
      </div>
      <form className={review ? "report-grid reviewing" : "report-grid"} onSubmit={submit}>
        <div hidden={review} className="report-side">
          <div className="panel form-panel">
            <div className="location-head"><span>{labels.location}</span>
              <button type="button" className="gps-button" onClick={useGps} disabled={gpsBusy}>
                <LocateFixed size={16} /> {gpsBusy ? 'Getting location…' : 'Use GPS'}
              </button>
            </div>
            <div className="field">
              <label className="visually-hidden" htmlFor="location">{labels.locationLabel}</label>
              <MapPin size={18}/><input id="location" dir="auto" value={locationLabel} onChange={(event) => setLocationLabel(event.target.value)}
                placeholder="Enter a landmark or drop a pin" maxLength={120} />
            </div>
            <button type="button" className="coordinate-toggle" aria-expanded={coordinateFields} aria-controls="coordinate-fields"
              onClick={() => setCoordinateFields(!coordinateFields)}>
              <ChevronDown size={16} className={coordinateFields ? 'rotate-180' : ''} /> {latitude && longitude ? `${latitude}, ${longitude}` : 'Coordinates'}
              {latitude && longitude && <Check size={15} className="text-mint" />}
            </button>
            <div id="coordinate-fields" hidden={!coordinateFields} className="coordinate-grid">
              <div className="field"><label htmlFor="latitude">Latitude</label>
                <input inputMode="decimal" id="latitude" type="number" min="-90" max="90" step="any" value={latitude}
                  onChange={(event) => setLatitude(event.target.value)} placeholder="24.92665" />
              </div>
              <div className="field"><label htmlFor="longitude">Longitude</label>
                <input inputMode="decimal" id="longitude" type="number" min="-180" max="180" step="any" value={longitude}
                  onChange={(event) => setLongitude(event.target.value)} placeholder="67.10741" />
              </div>
            </div>
            {locationError && <Notice error>{locationError}</Notice>}
          </div>
        </div>
        <div hidden={review} className="panel form-panel report-details">
          <div className="field">
            <label htmlFor="description">{labels.description}</label>
            <textarea id="description" dir="auto" value={description} maxLength={2000} rows={3}
              onChange={(event) => setDescription(event.target.value)} placeholder={labels.placeholder} />
            <small className="field-count">{description.length} / 2000</small>
          </div>
          {live && !review && !recording && <LiveVoice onDraft={text => setDescription(current =>
            [current.trim(), text].filter(Boolean).join(' ').slice(0, 2000))} />}
          <div className="field">
            <div className="field-label">{labels.media}</div>
            <div className="media-grid">
              <MediaPicker type="image" file={image} onChange={setImage} onError={setMediaError} />
              <MediaPicker type="audio" file={audio} onChange={setAudio} onError={setMediaError} />
            </div>
            {image && preview && <div className="media-preview"><img src={preview} alt="Attached hazard image preview" /></div>}
            <VoiceRecorder onFile={setAudio} onError={setMediaError} onActive={setRecording} />
            {mediaError && <Notice error>{mediaError}</Notice>}
          </div>
        </div>
        {review && <div className="review">
          <button type="button" className="text-button" onClick={() => { setReview(false); setConsent(false); }} disabled={busy}>Edit details</button>
          {description && <p dir="auto">{description}</p>}
          <div><MapPin size={17}/>{[locationLabel, latitude, longitude].filter(Boolean).join(', ') || 'Location omitted'}</div>
          {preview && <img src={preview} alt="Report attachment"/>}
          {audio && <p>{audio.name}</p>}
          <div className="privacy-note">
            <ShieldCheck size={19} aria-hidden="true" />
            <p>Use synthetic or sanitized material. Remove personal details, visible faces, plates and exact addresses. Only operators can view submitted coordinates.</p>
          </div>
        </div>}
        <div className="panel form-panel report-submit">
          <div hidden={!review} className="form-checkboxes">
            {live && <label className="check-label">
              <input type="checkbox" checked={synthetic} onChange={(event) => setSynthetic(event.target.checked)} />
              <span>This is a synthetic test report.</span>
            </label>}
            {live && <label className="check-label">
              <input type="checkbox" disabled={!review} checked={consent} onChange={(event) => setConsent(event.target.checked)} required />
              <span>My report is synthetic or sanitized. I agree to send the description and attachments to Google Gemini for analysis.</span>
            </label>}
            {health?.mode === 'offline' && <div className="offline-hint">Offline demo reports are marked synthetic and processed locally.</div>}
          </div>
          {review && <small className="voice-consent">This simulation does not contact emergency services.</small>}
          <div className="submit-action">
            <button type="submit" className="button button-primary" disabled={busy || recording || gpsBusy || !health}>
              {busy ? 'Processing report…' : review ? labels.submit : locale === 'ur' ? 'آگے بڑھیں' : 'Continue'} <ArrowRight size={18} />
            </button>
          </div>
          {busy && <Loading label={live ? 'Gemini is analyzing the submission…' : 'Saving the demo report…'} />}
          {error && <Notice error>{error}</Notice>}
        </div>
      </form>
      </div>
      {collapsed && <button className="expand" type="button" onClick={() => setCollapsed(false)}>{labels.title} ↑</button>}
    </section></>
  );
}
