import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Square, Volume2, VolumeX } from 'lucide-react';
import { api, errorMessage } from './api';

const labels = { idle: 'Live voice', connecting: 'Connecting', listening: 'Listening',
  thinking: 'Thinking', speaking: 'Speaking', paused: 'Microphone off' } as const;
type Phase = keyof typeof labels;
type Session = {
  controller: AbortController;
  audio: AudioContext;
  peer?: RTCPeerConnection;
  events?: RTCDataChannel;
  mic?: MediaStream;
  frame?: number;
  timer?: number;
};

function waitForIce(peer: RTCPeerConnection, signal: AbortSignal) {
  if (peer.iceGatheringState === 'complete' || signal.aborted) return Promise.resolve();
  return new Promise<void>(resolve => {
    const timer = window.setTimeout(finish, 2500);
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      peer.removeEventListener('icegatheringstatechange', check);
      resolve();
    }
    function check() {
      if (peer.iceGatheringState === 'complete') finish();
    }
    signal.addEventListener('abort', finish, { once: true });
    peer.addEventListener('icegatheringstatechange', check);
  });
}

function measure(analyser: AnalyserNode, samples: Float32Array<ArrayBuffer>) {
  analyser.getFloatTimeDomainData(samples);
  return Math.sqrt(samples.reduce((total, value) => total + value * value, 0) / samples.length);
}

const needsLatinScript = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\u0900-\u097f]/;

function useRomanUrduTranscript(raw: string, enabled: boolean) {
  const [converted, setConverted] = useState({ raw: '', text: '' });
  const [failed, setFailed] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const needsConversion = enabled && needsLatinScript.test(raw);
  const ready = !needsConversion || converted.raw === raw;
  useEffect(() => {
    if (ready) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const { text } = await api.romanUrduTranscript(raw, controller.signal);
        if (!controller.signal.aborted) setConverted({ raw, text });
      } catch {
        if (!controller.signal.aborted) setFailed(raw);
      }
    }, 1000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [raw, ready, attempt]);
  return {
    text: ready && needsConversion ? converted.text : raw,
    pending: !ready && failed !== raw,
    failed: !ready && failed === raw,
    retry: () => { setFailed(undefined); setAttempt(value => value + 1); },
  };
}

export function LiveVoice({ onDraft, romanUrdu }: { onDraft: (text: string) => void; romanUrdu: boolean }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [micMuted, setMicMuted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState('');
  const draftView = useRomanUrduTranscript(draft.trim(), romanUrdu);
  const replyView = useRomanUrduTranscript(reply.trim(), romanUrdu);
  const session = useRef<Session>();
  const speaker = useRef<HTMLAudioElement>(null);
  const wave = useRef<HTMLDivElement>(null);

  function release() {
    const current = session.current;
    if (!current) return;
    session.current = undefined;
    current.controller.abort();
    clearTimeout(current.timer);
    cancelAnimationFrame(current.frame ?? 0);
    current.mic?.getTracks().forEach(track => track.stop());
    if (current.events?.readyState === 'open') {
      current.events.send(JSON.stringify({ event_type: 'interaction.cancel' }));
      // Give SCTP a moment to deliver cancellation after capture and playback have stopped.
      window.setTimeout(() => current.peer?.close(), 300);
    } else current.peer?.close();
    void current.audio.close().catch(() => {});
    if (speaker.current) speaker.current.srcObject = null;
  }

  useEffect(() => release, []);

  async function start() {
    if (session.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection || !speaker.current) {
      setError('Live voice requires a supported browser and microphone permission.');
      return;
    }
    const output = speaker.current;
    let current: Session | undefined;
    try {
      const audio = new AudioContext();
      current = { audio, controller: new AbortController() };
      session.current = current;
      const { signal } = current.controller;
      setPhase('connecting');
      setDraft('');
      setReply('');
      setError('');
      setMicMuted(false);
      void audio.resume().catch(() => {});
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false,
      });
      if (signal.aborted) {
        mic.getTracks().forEach(track => track.stop());
        return;
      }
      current.mic = mic;
      const peer = new RTCPeerConnection();
      current.peer = peer;
      const connection = current;
      const events = peer.createDataChannel('events');
      current.events = events;
      const transcripts = new Map<string, 'user' | 'model'>();
      function handleMessage(event: MessageEvent) {
        if (signal.aborted) return;
        let update;
        try { update = JSON.parse(typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data)); } catch { return; }
        if (update.event_type === 'output.transcript.start') {
          const source = update.source === 'user' ? 'user' : 'model';
          transcripts.set(update.transcript_id, source);
          if (source === 'model') setReply('');
        } else if (update.event_type === 'output.transcript.delta' &&
            update.transcription_type !== 'interim' && typeof update.text === 'string') {
          const source = transcripts.get(update.transcript_id);
          if (source === 'user') setDraft(text => (text + update.text).slice(0, 2000));
          if (source === 'model') setReply(text => (text + update.text).slice(-1200));
        } else if (update.event_type === 'output.transcript.stop') {
          if (transcripts.get(update.transcript_id) === 'user') setDraft(text => text.trimEnd() + ' ');
          transcripts.delete(update.transcript_id);
        } else if (update.event_type === 'interaction.completed' || update.event_type === 'error' ||
            update.event_type === 'interaction.requires_reconnection') {
          release();
          setPhase('idle');
          setError('Live voice ended. You can review the draft or start a new session.');
        }
      };
      function bindEvents(channel: RTCDataChannel) {
        channel.binaryType = 'arraybuffer';
        channel.onmessage = handleMessage;
        channel.onopen = () => { connection.events = channel; };
      }
      bindEvents(events);
      peer.ondatachannel = event => {
        if (event.channel.label === 'events' || !event.channel.label) bindEvents(event.channel);
      };
      const inputLevel = audio.createAnalyser();
      const outputLevel = audio.createAnalyser();
      audio.createMediaStreamSource(mic).connect(inputLevel);
      mic.getAudioTracks().forEach(track => peer.addTrack(track, mic));
      peer.ontrack = ({ track, streams }) => {
        if (signal.aborted || track.kind !== 'audio') return;
        const stream = streams[0] ?? new MediaStream([track]);
        output.srcObject = stream;
        audio.createMediaStreamSource(stream).connect(outputLevel);
        void output.play().catch(() => setError('Select Enable speakers to hear Gemini.'));
      };
      peer.onconnectionstatechange = () => {
        if (signal.aborted) return;
        if (peer.connectionState === 'failed' || peer.connectionState === 'disconnected') {
          release();
          setPhase('idle');
          setError('The live voice connection dropped. Your draft is still here.');
        }
      };
      await peer.setLocalDescription(await peer.createOffer());
      await waitForIce(peer, signal);
      if (signal.aborted) return;
      const offer = peer.localDescription?.sdp;
      if (!offer) throw new Error('Could not prepare the microphone connection.');
      const { answer_sdp } = await api.liveVoice(offer, signal);
      if (signal.aborted) return;
      await peer.setRemoteDescription({ type: 'answer', sdp: answer_sdp });

      const samples = new Float32Array(inputLevel.fftSize);
      let lastVoice = 0;
      let lastOutput = 0;
      const started = performance.now();
      function updateWave(now: number) {
        if (signal.aborted) return;
        const enabled = mic.getAudioTracks().some(track => track.enabled);
        const input = enabled ? measure(inputLevel, samples) : 0;
        const reply = measure(outputLevel, samples);
        if (input > 0.018) lastVoice = now;
        if (reply > 0.012) lastOutput = now;
        setPhase(peer.connectionState !== 'connected' ? 'connecting' :
          lastOutput && now - lastOutput < 280 ? 'speaking' :
          !enabled ? 'paused' : lastVoice > lastOutput && now - lastVoice > 300 &&
          now - lastVoice < 2600 ? 'thinking' : 'listening');
        const amplitude = Math.max(input, reply);
        wave.current?.style.setProperty('--voice-level', String(Math.min(amplitude * 9, 1)));
        if (peer.connectionState !== 'connected' && now - started > 14000) {
          release();
          setPhase('idle');
          setError('The voice connection timed out. You can try again.');
          return;
        }
        connection.frame = requestAnimationFrame(updateWave);
      }
      current.frame = requestAnimationFrame(updateWave);
      current.timer = window.setTimeout(() => {
        release();
        setPhase('idle');
        setError('The live voice session ended after three minutes. Your draft is still here.');
      }, 180000);
    } catch (problem) {
      if (current?.controller.signal.aborted) return;
      release();
      setPhase('idle');
      setError(errorMessage(problem));
    }
  }

  return <section className="voice-panel live-voice" aria-label="Live voice assistant">
    <audio ref={speaker} autoPlay muted={muted} />
    <div className="voice-state" role="status">{labels[phase]}</div>
    {phase === 'idle' ? <>
      <p>Start to share your microphone with Gemini and draft a report in English or Urdu.</p>
      <button type="button" onClick={() => void start()}><Mic size={16}/> Start live voice</button>
    </> : <>
      <div className="live-wave" ref={wave} data-phase={phase} aria-hidden="true">
        {Array.from({ length: 23 }, (_, index) => <i key={index} style={{
          height: `calc(3px + var(--voice-level, 0) * ${10 + 15 * Math.sin(index / 22 * Math.PI)}px)`,
        }}/>)}
      </div>
      <div className="live-controls">
        <button type="button" aria-pressed={micMuted} onClick={() => {
          session.current?.mic?.getAudioTracks().forEach(track => { track.enabled = micMuted; });
          setMicMuted(!micMuted);
        }} disabled={phase === 'connecting'}>{micMuted ? <MicOff size={16}/> : <Mic size={16}/>} Mic</button>
        <button type="button" aria-pressed={muted} onClick={() => setMuted(!muted)}>
          {muted ? <VolumeX size={16}/> : <Volume2 size={16}/>} Speakers</button>
        <button type="button" onClick={() => { release(); setPhase('idle'); }}><Square size={14}/> Stop</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
    {error && phase === 'idle' && <a className="live-record-link" href="#record-voice" onClick={event => {
      event.preventDefault();
      const record = document.getElementById('record-voice');
      if (record) record.focus();
      else document.querySelector<HTMLButtonElement>('.media-picker:has(input[aria-label="Choose audio recording"]) button')?.focus();
    }}>Go to voice recording</a>}
    {phase !== 'idle' && error.startsWith('Select Enable') && <button type="button"
      onClick={() => void speaker.current?.play().then(() => setError('')).catch(() => {})}>Enable speakers</button>}
    {reply && <p dir="auto">{replyView.pending ? 'Converting reply to Roman Urdu…' : replyView.text}</p>}
    {replyView.failed && <button type="button" onClick={replyView.retry}>Retry Roman Urdu reply</button>}
    {draft.trim() && <div className="live-draft">
      <p dir="auto">{draftView.pending ? 'Converting transcript to Roman Urdu…' : draftView.text}</p>
      {draftView.failed && <button type="button" onClick={draftView.retry}>Retry Roman Urdu transcript</button>}
      <button type="button" disabled={draftView.pending || draftView.failed} onClick={() => {
        onDraft(draftView.text); release(); setPhase('idle'); setDraft('');
      }}>Use transcript in report</button>
    </div>}
  </section>;
}
