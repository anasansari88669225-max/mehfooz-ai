export type Mode = 'offline' | 'gemini';
export type Status = 'reported' | 'under_review' | 'in_progress' | 'resolved';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type DuplicateDecision = 'pending' | 'confirmed' | 'dismissed';

export interface Health {
  mode: Mode;
  direct_uploads?: boolean;
  model: string | null;
  synthetic_data: boolean;
  demo_admin: boolean;
}

export interface TimelineEntry {
  status: Status;
  note: string;
  created_at: string;
}

export interface TrackReport {
  tracking_id: string;
  status: Status;
  created_at: string;
  updated_at: string;
  synthetic: boolean;
  timeline: TimelineEntry[];
  analysis_source: 'offline' | 'gemini' | 'synthetic';
  title: string;
}

export interface Analysis {
  title: string;
  summary: string;
  language: 'english' | 'urdu' | 'roman_urdu' | 'mixed' | 'unknown';
  category: 'road' | 'fire' | 'electrical' | 'flooding' | 'medical' | 'public_safety' | 'other';
  severity: Severity;
  risk_reason: string;
  department: string;
  visual_findings: string[];
  audio_summary: string;
  semantic_tags: string[];
}

export interface Submission extends TrackReport {
  language: Analysis['language'];
  category: Analysis['category'];
}

export interface Duplicate {
  tracking_id: string;
  title: string;
  location_label: string;
  distance_m: number | null;
  minutes_apart: number;
  shared_tags: string[];
  rationale: string;
  decision: DuplicateDecision;
}

export interface Incident extends TrackReport {
  description: string;
  location_label: string;
  latitude: number | null;
  longitude: number | null;
  analysis: Analysis;
  modalities: Array<'text' | 'image' | 'audio'>;
  duplicates: Duplicate[];
}

export interface Intelligence {
  date: string;
  generated_at: string;
  source: Mode;
  summary: string;
  highlights: string[];
  incident_count: number;
  active_count: number;
  pending_duplicates: number;
  severity_counts: Partial<Record<Severity, number>>;
  department_counts: Record<string, number>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const apiBase = '/api';
const demoToken = 'mehfooz-demo';

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, 'The incident service is unreachable. Try again in a moment.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = result?.detail;
    let message = typeof detail === 'string' ? detail : null;
    if (Array.isArray(detail)) {
      message = detail.map((item) => item.msg).filter(Boolean).join(' ');
    }
    throw new ApiError(response.status, message || `The incident service returned an error (${response.status}).`);
  }
  if (result === null) throw new ApiError(0, 'The incident service returned an unreadable response.');
  return result;
}

function json(method: string, body: unknown): RequestInit {
  return { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } };
}

type AttachmentKind = 'image' | 'audio';

async function uploadReportMedia(body: FormData) {
  const files: Array<{ kind: AttachmentKind; file: File }> = [];
  for (const kind of ['image', 'audio'] as const) {
    const file = body.get(kind);
    if (file instanceof File) files.push({ kind, file });
  }
  if (!files.length) return;

  const authorization = await request<{
    ticket: string;
    uploads: Array<{ kind: AttachmentKind; content_type: string; url: string }>;
  }>('/report-uploads', json('POST', {
    attachments: files.map(({ kind, file }) => ({ kind, size: file.size, content_type: file.type })),
    consent: body.get('consent') === 'true',
    synthetic: body.get('synthetic') === 'true',
  }));
  for (const { kind, file } of files) {
    const slot = authorization.uploads.find(upload => upload.kind === kind);
    if (!slot) throw new ApiError(0, 'Could not prepare the attachment. Try submitting again.');
    try {
      const response = await fetch(slot.url, {
        method: 'PUT',
        headers: { 'Content-Type': slot.content_type },
        body: file,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(90000),
      });
      if (!response.ok) throw new Error('Upload rejected');
    } catch {
      throw new ApiError(0, 'The attachment upload failed. Your report is still here. Try submitting again.');
    }
  }
  for (const { kind } of files) body.delete(kind);
  body.set('attachment_ticket', authorization.ticket);
}

export const api = {
  confirmationVoice: (tier: 'flash' | 'lite', language: 'en' | 'ur', category: Analysis['category'],
    signal: AbortSignal) => fetch(`${apiBase}/confirmation-voice/${tier}/${language}/${category}`, { signal }),
  liveVoice: (offer_sdp: string, signal: AbortSignal) =>
    request<{ answer_sdp: string }>('/live-voice', { ...json('POST', { offer_sdp }), signal }),
  romanUrduTranscript: (text: string, signal: AbortSignal) =>
    request<{ text: string }>('/live-voice/roman-urdu', { ...json('POST', { text }), signal }),
  health: () => request<Health>('/health'),
  report: async (body: FormData, directUploads = false) => {
    if (directUploads) await uploadReportMedia(body);
    return request<Submission>('/reports', { method: 'POST', body });
  },
  track: (trackingId: string) => request<TrackReport>(`/track/${encodeURIComponent(trackingId)}`),
  incidents: (token: string) => request<{ incidents: Incident[] }>('/incidents', {}, token),
  detail: (token: string, id: string) => request<Incident>(`/incidents/${encodeURIComponent(id)}`, {}, token),
  status: (token: string, id: string, status: Status, note: string) =>
    request<Incident>(`/incidents/${encodeURIComponent(id)}`, json('PATCH', { status, note }), token),
  duplicate: (token: string, id: string, candidate: string, decision: Exclude<DuplicateDecision, 'pending'>) =>
    request<Incident>(
      `/incidents/${encodeURIComponent(id)}/duplicates/${encodeURIComponent(candidate)}`,
      json('POST', { decision }),
      token,
    ),
  intelligence: (token: string, refresh = false) =>
    request<Intelligence>(`/intelligence${refresh ? '?refresh=true' : ''}`, {}, token),
};

export function getOperatorToken(health: Health | null): string {
  return sessionStorage.getItem('mehfooz.operator') || (health?.demo_admin ? demoToken : '');
}

export function setOperatorToken(token: string) {
  if (token) sessionStorage.setItem('mehfooz.operator', token);
  else sessionStorage.removeItem('mehfooz.operator');
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again in a moment.';
}
