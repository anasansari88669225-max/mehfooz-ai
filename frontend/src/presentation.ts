import type { Analysis, Severity, Status } from './api';

export const severityOrder: Severity[] = ['critical', 'high', 'medium', 'low'];

export const severities: Record<Severity, { label: string; color: string }> = {
  critical: { label: 'Critical', color: '#d31623' },
  high: { label: 'High', color: '#171717' },
  medium: { label: 'Medium', color: '#656565' },
  low: { label: 'Low', color: '#a2a2a2' },
};

export const statuses: Record<Status, string> = {
  reported: 'Reported',
  under_review: 'Under review',
  in_progress: 'In progress',
  resolved: 'Resolved',
};

export const categories: Record<Analysis['category'], string> = {
  road: 'Road hazard',
  fire: 'Fire',
  electrical: 'Electrical hazard',
  flooding: 'Flooding',
  medical: 'Medical',
  public_safety: 'Public safety',
  other: 'Other',
};

export const languages: Record<Analysis['language'], string> = {
  english: 'English',
  urdu: 'Urdu',
  roman_urdu: 'Roman Urdu',
  mixed: 'Mixed',
  unknown: 'Undetermined',
};

export const karachiTimeZone = 'Asia/Karachi';

const stampFormat = new Intl.DateTimeFormat('en-PK', {
  timeZone: karachiTimeZone,
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: karachiTimeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
});

const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: karachiTimeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatStamp(value: string) {
  return stampFormat.format(new Date(value));
}

export function currentDate(date: Date) {
  return dateFormat.format(date);
}

export function currentTime(date: Date) {
  return clockFormat.format(date);
}

export function formatDay(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

export function relativeTime(value: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return formatStamp(value);
}
