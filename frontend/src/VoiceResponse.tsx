import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import { api, type Submission } from './api';
import responses from './responses.json';

type Locale = 'en' | 'ur' | 'roman';
type Playback = 'ready' | 'loading' | 'speaking' | 'blocked' | 'unavailable';
let context: AudioContext | undefined;

// Resume on the user's submit gesture, before waiting for the report API.
export function prepareVoice() {
  // Let browsers populate installed voices while the report is being saved.
  window.speechSynthesis?.getVoices();
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => {});
  } catch {
    // SpeechSynthesis can work independently of Web Audio.
  }
}

function responseLocale(report: Submission, locale: Locale, description: string): Locale {
  if (report.language === 'urdu') return 'ur';
  if (report.language === 'roman_urdu') return 'roman';
  if (report.language === 'english') return 'en';
  if (/[؀-ۿ]/.test(description)) return 'ur';
  return locale;
}

function preference(key: string, fallback: number) {
  try {
    const value = Number(localStorage.getItem(key) ?? fallback);
    return value >= 0 && value <= 1 ? value : fallback;
  } catch {
    return fallback;
  }
}

function remember(key: string, value: number) {
  try { localStorage.setItem(key, String(value)); } catch { /* Private browsing */ }
}

export function VoiceResponse({ report, locale, description }: {
  report: Submission;
  locale: Locale;
  description: string;
}) {
  const language = responseLocale(report, locale, description);
  const spoken = language === 'en' ? 'en' : 'ur';
  const category = report.category ?? 'other';
  const message = responses[category];
  const [state, setState] = useState<Playback>('ready');
  const [muted, setMuted] = useState(() => Boolean(preference('mehfooz.muted', 0)));
  const [volume, setVolume] = useState(() => preference('mehfooz.volume', 0.85));
  const [browserVoice, setBrowserVoice] = useState(false);
  const gain = useRef<GainNode>();
  const source = useRef<AudioBufferSourceNode>();
  const buffer = useRef<AudioBuffer>();
  const speechTimer = useRef<number>();
  const utterance = useRef<SpeechSynthesisUtterance>();
  const request = useRef<AbortController>();
  const wave = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const level = useRef(muted ? 0 : volume);

  function release() {
    request.current?.abort();
    cancelAnimationFrame(frame.current);
    clearTimeout(speechTimer.current);
    if (source.current) {
      source.current.onended = null;
      source.current.stop();
      source.current.disconnect();
      source.current = undefined;
    }
    gain.current?.disconnect();
    gain.current = undefined;
    if (utterance.current) {
      utterance.current.onstart = utterance.current.onend = utterance.current.onerror = null;
      speechSynthesis.cancel();
      utterance.current = undefined;
    }
  }

  function stop() {
    release();
    setState('ready');
  }

  function speakLocally() {
    const engine = window.speechSynthesis;
    const voice = engine?.getVoices().find(item =>
      item.localService && item.lang.toLowerCase().split(/[-_]/)[0] === spoken);
    if (!engine || !voice) {
      setState('unavailable');
      return;
    }
    const line = new SpeechSynthesisUtterance(message[spoken]);
    line.voice = voice;
    line.lang = voice.lang;
    line.volume = level.current;
    line.onstart = () => {
      clearTimeout(speechTimer.current);
      setState('speaking');
    };
    line.onend = () => stop();
    line.onerror = event => {
      release();
      setState(event.error === 'not-allowed' ? 'blocked' : 'unavailable');
    };
    utterance.current = line;
    setBrowserVoice(true);
    speechTimer.current = window.setTimeout(() => {
      release();
      setState('unavailable');
    }, 3000);
    engine.speak(line);
  }

  async function play() {
    release();
    setBrowserVoice(false);
    if (!context) return speakLocally();
    const audio = context;
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    try {
      if (!buffer.current) {
        const attempts = [
          ...(report.analysis_source === 'gemini' ? [
            (signal: AbortSignal) => api.confirmationVoice('flash', spoken, category, signal),
            (signal: AbortSignal) => api.confirmationVoice('lite', spoken, category, signal),
          ] : []),
          (signal: AbortSignal) => fetch(`/voice/${spoken}-${category}.mp3`, { signal }),
        ];
        for (const fetchAudio of attempts) {
          if (controller.signal.aborted) return;
          try {
            const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
            const result = await fetchAudio(signal);
            if (!result.ok || result.status === 204) continue;
            const decoded = await audio.decodeAudioData(await result.arrayBuffer());
            if (controller.signal.aborted) return;
            if (!decoded.length || !decoded.getChannelData(0).some(sample => Math.abs(sample) > 0.0001)) continue;
            buffer.current = decoded;
            break;
          } catch {
            // The next source has its own deadline.
          }
        }
      }
      if (controller.signal.aborted) return;
      if (!buffer.current) return speakLocally();
      if (audio.state !== 'running') {
        setState('blocked');
        return;
      }
      const player = audio.createBufferSource();
      player.buffer = buffer.current;
      const meter = audio.createAnalyser();
      meter.fftSize = 256;
      const output = audio.createGain();
      output.gain.value = level.current;
      gain.current = output;
      source.current = player;
      player.connect(meter).connect(output).connect(audio.destination);
      const bins = new Uint8Array(meter.frequencyBinCount);
      const bars = Array.from(wave.current?.children ?? []) as HTMLElement[];
      function animate() {
        meter.getByteFrequencyData(bins);
        bars.forEach((bar, index) => {
          const strength = bins[Math.abs(index - 19) * 2] / 255;
          bar.style.height = `${3 + 28 * strength}px`;
        });
        frame.current = requestAnimationFrame(animate);
      }
      player.onended = stop;
      player.start();
      setState('speaking');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) animate();
    } catch {
      if (!controller.signal.aborted) speakLocally();
    }
  }

  useEffect(() => {
    if (level.current > 0) void play();
    return release;
  }, [report.tracking_id]);

  function adjust(nextVolume: number, silent: boolean) {
    level.current = silent ? 0 : nextVolume;
    setMuted(silent);
    setVolume(nextVolume);
    remember('mehfooz.volume', nextVolume);
    remember('mehfooz.muted', Number(silent));
    if (gain.current) gain.current.gain.value = level.current;
    if (silent && utterance.current) stop();
  }

  const playing = state === 'speaking';
  const silent = muted || volume === 0;
  const status = {
    ready: 'Voice response', loading: 'Preparing audio…', speaking: 'Speaking',
    blocked: 'Press replay to listen', unavailable: 'Written confirmation',
  }[state];
  return (
    <section className="voice" aria-label="Spoken confirmation">
      <p lang={language === 'roman' ? 'ur-Latn' : language} dir={language === 'ur' ? 'rtl' : 'ltr'}>{message[language]}</p>
      <div className="voice-panel">
        <div className="voice-state">
          <span role="status">{silent ? 'Muted' : status}</span>
          <span>{spoken === 'en' ? 'English' : 'Urdu'} · {browserVoice ? 'Device voice' : 'Gemini voice'}</span>
        </div>
        <div ref={wave} className={`wave ${playing && !silent ? 'active' : ''} ${browserVoice ? 'device' : ''}`} aria-hidden="true">
          {Array.from({ length: 39 }, (_, i) => <i key={i} style={{ animationDelay: `${-i * 83}ms` }}/>)}
        </div>
        <div className="voice-actions">
          <button type="button" aria-label="Replay response" title="Replay" onClick={() => {
            prepareVoice();
            if (silent) adjust(volume || 0.85, false);
            void play();
          }}><RotateCcw size={17}/></button>
          <button type="button" aria-label="Stop response" title="Stop" disabled={!playing && state !== 'loading'} onClick={stop}><Square size={14} fill="currentColor"/></button>
          <button type="button" aria-label={silent ? 'Unmute response' : 'Mute response'} onClick={() => adjust(volume || 0.85, !silent)}>
            {silent ? <VolumeX size={19}/> : <Volume2 size={19}/>}
          </button>
          <input type="range" aria-label="Response volume" min="0" max="1" step="0.05" value={silent ? 0 : volume}
            onChange={event => adjust(Number(event.target.value), false)}/>
        </div>
      </div>
    </section>
  );
}
