import {
  isDateOption,
  type RalllyOptionResult,
  type RalllyPoll,
  type RalllyPollOption,
} from './rallly-types';

function formatIcsUtcTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}`
    + `${pad(date.getUTCMonth() + 1)}`
    + `${pad(date.getUTCDate())}T`
    + `${pad(date.getUTCHours())}`
    + `${pad(date.getUTCMinutes())}`
    + `${pad(date.getUTCSeconds())}Z`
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

function nextCalendarDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + 1));
  return dt.toISOString().slice(0, 10).replaceAll('-', '');
}

export function generateRalllyPollIcs(
  poll: RalllyPoll,
  option: RalllyPollOption | RalllyOptionResult,
  now: Date = new Date(),
): string {
  const descriptionParts = [
    poll.description?.trim() ?? '',
    poll.organizer ? `Organizer: ${poll.organizer.name} (${poll.organizer.email})` : '',
    `Rallly Poll Invite: ${poll.inviteUrl}`,
  ].filter(Boolean);

  const dateLines = isDateOption(option)
    ? [
        `DTSTART;VALUE=DATE:${option.date.replaceAll('-', '')}`,
        `DTEND;VALUE=DATE:${nextCalendarDay(option.date)}`,
      ]
    : (() => {
        const start = new Date(option.startTime);
        const end = new Date(start.getTime() + Math.max(15, option.duration) * 60_000);
        return [
          `DTSTART:${formatIcsUtcTimestamp(start)}`,
          `DTEND:${formatIcsUtcTimestamp(end)}`,
        ];
      })();

  const rawLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rallly//Nimi Companion//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(`${poll.id}-${option.id}@rallly`)}`,
    `DTSTAMP:${formatIcsUtcTimestamp(now)}`,
    ...dateLines,
    `SUMMARY:${escapeIcsText(poll.title)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n\n'))}`,
    ...(poll.location?.trim() ? [`LOCATION:${escapeIcsText(poll.location.trim())}`] : []),
    `STATUS:${poll.status === 'scheduled' ? 'CONFIRMED' : 'TENTATIVE'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${rawLines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function downloadRalllyIcs(poll: RalllyPoll, option: RalllyPollOption): string {
  const content = generateRalllyPollIcs(poll, option);
  const slug =
    poll.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, '-')
      .replace(/^-+|-+$/gu, '')
      .slice(0, 60) || 'rallly-poll';
  const filename = `${slug}.ics`;
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
