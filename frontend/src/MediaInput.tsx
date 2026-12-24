import { useEffect, useRef, useState } from 'react';
import { AudioLines, Camera, Mic, Square, Upload, X } from 'lucide-react';

const imageFormats = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const audioFormats = '.wav,.mp3,.webm,.ogg,.m4a,.mp4,.flac,audio/wav,audio/mpeg,audio/webm,audio/ogg,audio/mp4,audio/flac';

function fileSize(file: File) {
  return file.size < 1024 * 1024 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`;
}

export function MediaPicker({ type, file, onChange, onError }: {
  type: 'image' | 'audio';
  file: File | null;
  onChange: (file: File | null) => void;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const Icon = type === 'image' ? Camera : AudioLines;
  const limits = type === 'image' ? 'JPG, PNG, WebP · 5 MB' : 'WAV, MP3, WebM, Ogg, M4A, FLAC · 8 MB';
  return (
    <div className={`media-picker${file ? ' media-picked' : ''}`}>
      <input className="visually-hidden" tabIndex={-1} ref={input} type="file"
        aria-label={type === 'image' ? 'Choose hazard image' : 'Choose audio recording'}
        accept={type === 'image' ? imageFormats : audioFormats}
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!selected) return;
          const limit = type === 'image' ? 5 : 8;
          if (!selected.size || selected.size > limit * 1024 * 1024) {
            onError(`Choose a nonempty ${type} file of ${limit} MB or less.`);
            return;
          }
          onError('');
          onChange(selected);
        }}
      />
      {file ? (
        <>
          <span className="media-icon"><Icon size={19} /></span>
          <span className="media-copy"><strong title={file.name}>{file.name}</strong><small>{fileSize(file)}</small></span>
          <button className="icon-button small" type="button" aria-label={`Remove ${type}`} onClick={() => onChange(null)}><X size={16} /></button>
        </>
      ) : (
        <button className="media-action" title={limits} type="button" onClick={() => input.current?.click()}>
          <span className="media-icon"><Icon size={19} /></span>
          <span className="media-copy"><strong>{type === 'image' ? 'Add photo' : 'Add audio'}</strong><small>{limits}</small></span>
          <Upload size={17} className="media-end" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function VoiceRecorder({ onFile, onError, onActive }: {
  onFile: (file: File) => void;
  onError: (message: string) => void;
  onActive: (active: boolean) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number>();
  const mounted = useRef(false);
  const supported = typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined';

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function start() {
    setStarting(true);
    onActive(true);
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = input;
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type));
      const recordingInstance = new MediaRecorder(input, mime ? { mimeType: mime } : {});
      recorder.current = recordingInstance;
      const chunks: Blob[] = [];
      recordingInstance.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recordingInstance.onstop = () => {
        window.clearTimeout(timer.current);
        input.getTracks().forEach((track) => track.stop());
        if (!mounted.current) return;
        setRecording(false);
        onActive(false);
        const mimeType = recordingInstance.mimeType.split(';')[0] || 'audio/webm';
        const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const file = new File(chunks, `hazard-recording.${extension}`, { type: mimeType });
        if (file.size) onFile(file);
        else onError('The recording is empty. Try again or upload an audio file.');
      };
      recordingInstance.start();
      setRecording(true);
      onError('');
      timer.current = window.setTimeout(() => {
        if (recordingInstance.state === 'recording') recordingInstance.stop();
      }, 45_000);
    } catch {
      stream.current?.getTracks().forEach((track) => track.stop());
      if (mounted.current) {
        onActive(false);
        onError('Microphone access is unavailable. You can upload an audio file instead.');
      }
    } finally {
      if (mounted.current) setStarting(false);
    }
  }

  if (!supported) return null;
  return (
    <button id="record-voice" type="button" className={`button button-quiet record-button${recording ? ' recording' : ''}`}
      onClick={() => recording ? recorder.current?.stop() : void start()} disabled={starting}>
      {recording ? <Square size={14} fill="currentColor" /> : <Mic size={16} />}
      {starting ? 'Requesting microphone…' : recording ? 'Stop recording' : 'Record voice · 45s max'}
    </button>
  );
}
