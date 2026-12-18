import type { Poll, PollOption } from '@/types/poll';
import { rankPollOptions } from './consensus';

function formatIcsUtcTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n');
}

function foldIcsLine(line: string): string {
  const maxLen = 75;
  if (line.length <= maxLen) return line;
  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > maxLen) {
    chunks.push(remaining.slice(0, maxLen));
    remaining = ` ${remaining.slice(maxLen)}`;
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks.join('\r\n');
}

export function resolveExportOption(poll: Poll, explicitOptionId?: string): PollOption | null {
  if (explicitOptionId) {
    const matched = poll.options.find((opt) => opt.id === explicitOptionId);
    if (matched) return matched;
  }
  if (poll.finalizedOptionId) {
    const finalized = poll.options.find((opt) => opt.id === poll.finalizedOptionId);
    if (finalized) return finalized;
  }
  const ranked = rankPollOptions(poll);
  return ranked[0]?.option ?? poll.options[0] ?? null;
}

/**
 * Generates an RFC 5545 compliant .ics VCALENDAR invite for a poll option.
 */
export function generatePollIcs(
  poll: Poll,
  optionId?: string,
  now: Date = new Date(),
): string {
  const option = resolveExportOption(poll, optionId);
  if (!option) {
    throw new Error('Cannot export calendar invite: poll has no time slots.');
  }

  const startDate = new Date(option.startIso);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error(`Invalid option start timestamp: ${option.startIso}`);
  }
  const endDate = new Date(startDate.getTime() + Math.max(15, option.durationMinutes) * 60_000);

  const ranked = rankPollOptions(poll).find((item) => item.option.id === option.id);
  const attendeeSummary = ranked
    ? [
        ranked.yesNames.length > 0 ? `Yes: ${ranked.yesNames.join(', ')}` : '',
        ranked.ifNeedBeNames.length > 0 ? `If need be: ${ranked.ifNeedBeNames.join(', ')}` : '',
        ranked.noNames.length > 0 ? `Unable to attend: ${ranked.noNames.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const descriptionParts = [
    poll.description.trim(),
    poll.organizer.trim() ? `Organizer: ${poll.organizer.trim()}` : '',
    attendeeSummary,
    'Scheduled with Rallly (Local-First Consensus Scheduler)',
  ].filter(Boolean);

  const isConfirmed = poll.status === 'finalized' && poll.finalizedOptionId === option.id;
  const uid = `${poll.id}-${option.id}@rallly.local`;

  const rawLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rallly//Nimi Local Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${formatIcsUtcTimestamp(now)}`,
    `DTSTART:${formatIcsUtcTimestamp(startDate)}`,
    `DTEND:${formatIcsUtcTimestamp(endDate)}`,
    `SUMMARY:${escapeIcsText(poll.title)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n\n'))}`,
    ...(poll.location.trim() ? [`LOCATION:${escapeIcsText(poll.location.trim())}`] : []),
    `STATUS:${isConfirmed ? 'CONFIRMED' : 'TENTATIVE'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${rawLines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function slugifyFilename(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 60);
  return slug || 'rallly-meeting';
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadIcsFile(poll: Poll, optionId?: string): string {
  const content = generatePollIcs(poll, optionId);
  const filename = `${slugifyFilename(poll.title)}.ics`;
  downloadTextFile(filename, content, 'text/calendar;charset=utf-8');
  return filename;
}
