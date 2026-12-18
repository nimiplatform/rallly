export interface TimeZoneOption {
  readonly id: string;
  readonly label: string;
  readonly city: string;
}

export const COMMON_TIME_ZONES: readonly TimeZoneOption[] = [
  { id: 'America/Los_Angeles', label: 'San Francisco / Los Angeles (PT)', city: 'San Francisco' },
  { id: 'America/Denver', label: 'Denver (MT)', city: 'Denver' },
  { id: 'America/Chicago', label: 'Chicago (CT)', city: 'Chicago' },
  { id: 'America/New_York', label: 'New York (ET)', city: 'New York' },
  { id: 'America/Sao_Paulo', label: 'São Paulo (BRT)', city: 'São Paulo' },
  { id: 'Europe/London', label: 'London (GMT/BST)', city: 'London' },
  { id: 'Europe/Berlin', label: 'Berlin / Paris (CET/CEST)', city: 'Berlin' },
  { id: 'Asia/Dubai', label: 'Dubai (GST)', city: 'Dubai' },
  { id: 'Asia/Kolkata', label: 'Bengaluru / Mumbai (IST)', city: 'Bengaluru' },
  { id: 'Asia/Singapore', label: 'Singapore (SGT)', city: 'Singapore' },
  { id: 'Asia/Shanghai', label: 'Shanghai / Beijing (CST)', city: 'Shanghai' },
  { id: 'Asia/Tokyo', label: 'Tokyo (JST)', city: 'Tokyo' },
  { id: 'Australia/Sydney', label: 'Sydney (AEST/AEDT)', city: 'Sydney' },
  { id: 'UTC', label: 'UTC (Coordinated Universal Time)', city: 'UTC' },
];

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(tz: string | undefined, fallback = 'UTC'): string {
  if (tz && isValidTimeZone(tz.trim())) {
    return tz.trim();
  }
  return isValidTimeZone(fallback) ? fallback : 'UTC';
}

export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimeZone(tz)) return tz;
  } catch {
    // ignore
  }
  return 'America/Los_Angeles';
}

export function shortTimeZoneCity(tz: string): string {
  const known = COMMON_TIME_ZONES.find((item) => item.id === tz);
  if (known) return known.city;
  const segment = tz.split('/').at(-1) ?? tz;
  return segment.replaceAll('_', ' ');
}

export function getTimeZoneAbbr(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: normalizeTimeZone(timeZone),
      timeZoneName: 'short',
    }).formatToParts(date);
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

export function formatMonthYear(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid Date';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: normalizeTimeZone(timeZone),
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateKey(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '0000-00-00';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: normalizeTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function formatWeekday(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: normalizeTimeZone(timeZone),
    weekday: 'short',
  }).format(date);
}

export function formatDayNumber(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: normalizeTimeZone(timeZone),
    day: 'numeric',
  }).format(date);
}

export function formatMonthShort(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: normalizeTimeZone(timeZone),
    month: 'short',
  }).format(date);
}

export function formatTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: normalizeTimeZone(timeZone),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatFullDateTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const tz = normalizeTimeZone(timeZone);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
}

export function formatSecondarySlotTime(
  iso: string,
  primaryTimeZone: string,
  secondaryTimeZone: string,
): string {
  if (!secondaryTimeZone || secondaryTimeZone === primaryTimeZone) return '';
  const primaryDay = formatDateKey(iso, primaryTimeZone);
  const secondaryDay = formatDateKey(iso, secondaryTimeZone);
  const time = formatTime(iso, secondaryTimeZone);
  const abbr = getTimeZoneAbbr(iso, secondaryTimeZone);
  let dayDelta = '';
  if (secondaryDay > primaryDay) dayDelta = ' +1d';
  else if (secondaryDay < primaryDay) dayDelta = ' -1d';
  return `${time}${abbr ? ` ${abbr}` : ''}${dayDelta}`;
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(15, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const rem = safe % 60;
  if (hrs === 0) return `${rem}m`;
  if (rem === 0) return `${hrs}h`;
  return `${hrs}h ${rem}m`;
}

/**
 * Convert a wall-clock date (`YYYY-MM-DD`) and time (`HH:mm`) in an IANA timezone
 * into an exact UTC ISO-8601 timestamp string.
 */
export function wallTimeInZoneToIso(dateYmd: string, timeHm: string, timeZone: string): string {
  const [yStr, mStr, dStr] = dateYmd.split('-');
  const [hStr, minStr] = timeHm.split(':');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(hStr);
  const minute = Number(minStr);
  if ([year, month, day, hour, minute].some((n) => !Number.isFinite(n))) {
    return new Date().toISOString();
  }
  const tz = normalizeTimeZone(timeZone);
  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidateMs = targetUtcMs;

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  // Two iterations converge accurately across DST boundaries.
  for (let i = 0; i < 2; i += 1) {
    const parts = formatter.formatToParts(new Date(candidateMs));
    const pYear = Number(parts.find((p) => p.type === 'year')?.value ?? year);
    const pMonth = Number(parts.find((p) => p.type === 'month')?.value ?? month);
    const pDay = Number(parts.find((p) => p.type === 'day')?.value ?? day);
    const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? hour);
    const pHour = rawHour === 24 ? 0 : rawHour;
    const pMinute = Number(parts.find((p) => p.type === 'minute')?.value ?? minute);
    const renderedAsUtc = Date.UTC(pYear, pMonth - 1, pDay, pHour, pMinute, 0, 0);
    const diffMs = targetUtcMs - renderedAsUtc;
    candidateMs += diffMs;
    if (diffMs === 0) break;
  }

  return new Date(candidateMs).toISOString();
}

export function isoToWallTimeParts(iso: string, timeZone: string): { date: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { date: '2026-03-24', time: '09:00' };
  }
  const tz = normalizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  const rawH = parts.find((p) => p.type === 'hour')?.value ?? '09';
  const h = rawH === '24' ? '00' : rawH;
  const min = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return { date: `${y}-${m}-${d}`, time: `${h}:${min}` };
}

export function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const parts = trimmed.split(/\s+/u).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts.at(-1)?.[0] ?? ''}`.toUpperCase();
}
