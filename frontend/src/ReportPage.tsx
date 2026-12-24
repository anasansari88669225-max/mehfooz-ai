import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, ChevronDown, ClipboardCheck, LocateFixed, MapPin, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { api, errorMessage, type Health, type TrackReport } from './api';
import { MediaPicker, VoiceRecorder } from './MediaInput';
import { Loading, Notice, StatusBadge, SyntheticBadge } from './ui';

type Locale = 'en' | 'ur' | 'roman';
const copy = {
  en: {
    title: 'Report a safety hazard', intro: 'Share what happened and where. An operator can review the report and update its status.',
    incident: 'Incident details', description: 'Describe the hazard', placeholder: 'For example, a deep pothole has opened in the left lane near the bus stop.',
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
  const [report, setReport] = useState<TrackReport | null>(null);
  const [copied, setCopied] = useState(false);
  const labels = copy[locale];
  const live = health?.mode === 'gemini';
  const resultHeading = useRef<HTMLHeadingElement>(null);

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
      setError('Add a description, image, or audio recording before submitting.');
      return;
    }
    if (Boolean(latitude) !== Boolean(longitude)) {
      setError('Enter both latitude and longitude, or leave both blank.');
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

  if (report) {
    return (
      <section className="citizen-page citizen-result" aria-labelledby="result-title">
        <motion.div className="panel report-result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <span className="confirmation-icon"><ClipboardCheck size={30} /></span>
          <h1 id="result-title" tabIndex={-1} ref={resultHeading}>Report submitted</h1>
          <p>Save this tracking ID to check the status and view updates.</p>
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
      </section>
    );
  }

  return (
    <section className="citizen-page" aria-labelledby="report-title">
      <div className="page-heading citizen-heading">
        <div lang={locale === 'ur' ? 'ur' : 'en'} dir={locale === 'ur' ? 'rtl' : 'ltr'}>
          <h1 id="report-title">{labels.title}</h1><p>{labels.intro}</p>
        </div>
        <div className="language-control" role="group" aria-label="Report language">
          <button type="button" aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>English</button>
          <button type="button" aria-pressed={locale === 'ur'} onClick={() => setLocale('ur')} lang="ur">اردو</button>
          <button type="button" aria-pressed={locale === 'roman'} onClick={() => setLocale('roman')}>Roman Urdu</button>
        </div>
      </div>
      <form className="report-grid" onSubmit={submit}>
        <div className="panel form-panel report-details">
          <header className="form-panel-heading"><h2>{labels.incident}</h2></header>
          <div className="field">
            <label htmlFor="description">{labels.description}</label>
            <textarea id="description" dir="auto" value={description} maxLength={2000} rows={5}
              onChange={(event) => setDescription(event.target.value)} placeholder={labels.placeholder} />
            <small className="field-count">{description.length} / 2000</small>
          </div>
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
        <div className="report-side">
          <div className="panel form-panel">
            <header className="form-panel-heading">
              <span className="form-panel-icon"><MapPin size={17} /></span><h2>{labels.location}</h2><small>Optional</small>
            </header>
            <div className="field">
              <label htmlFor="location">{labels.locationLabel}</label>
              <input id="location" dir="auto" value={locationLabel} onChange={(event) => setLocationLabel(event.target.value)}
                placeholder="e.g. Gulshan-e-Iqbal" maxLength={120} />
            </div>
            <button type="button" className="button button-secondary gps-button" onClick={useGps} disabled={gpsBusy}>
              <LocateFixed size={17} /> {gpsBusy ? 'Getting location…' : 'Use GPS'}
            </button>
            <button type="button" className="coordinate-toggle" aria-expanded={coordinateFields} aria-controls="coordinate-fields"
              onClick={() => setCoordinateFields(!coordinateFields)}>
              <ChevronDown size={16} className={coordinateFields ? 'rotate-180' : ''} /> Coordinates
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
          <div className="privacy-note">
            <ShieldCheck size={19} aria-hidden="true" />
            <p>Use synthetic or sanitized material. Remove personal details, visible faces, plates and exact addresses. Only operators can view submitted coordinates.</p>
          </div>
        </div>
        <div className="panel form-panel report-submit">
          <div className="form-checkboxes">
            {live && <label className="check-label">
              <input type="checkbox" checked={synthetic} onChange={(event) => setSynthetic(event.target.checked)} />
              <span>This is a synthetic test report.</span>
            </label>}
            {live && <label className="check-label">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required />
              <span>My report is synthetic or sanitized. I agree to send the description and attachments to Google Gemini for analysis.</span>
            </label>}
            {health?.mode === 'offline' && <div className="offline-hint">Offline demo reports are marked synthetic and processed locally.</div>}
          </div>
          <div className="submit-action">
            <button type="submit" className="button button-primary" disabled={busy || recording || gpsBusy || !health}>
              {busy ? 'Processing report…' : labels.submit} <ArrowRight size={18} />
            </button>
          </div>
          {busy && <Loading label={live ? 'Gemini is analyzing the submission…' : 'Saving the demo report…'} />}
          {error && <Notice error>{error}</Notice>}
        </div>
      </form>
    </section>
  );
}
