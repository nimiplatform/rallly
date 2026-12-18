import type { Poll } from '@/types/poll';
import { wallTimeInZoneToIso } from './datetime';

function nextBusinessWeekdayYmd(baseDate: Date, targetWeekday: number, minDaysAhead = 2): string {
  const probe = new Date(
    Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()),
  );
  probe.setUTCDate(probe.getUTCDate() + minDaysAhead);
  while (probe.getUTCDay() !== targetWeekday) {
    probe.setUTCDate(probe.getUTCDate() + 1);
  }
  const y = probe.getUTCFullYear();
  const m = String(probe.getUTCMonth() + 1).padStart(2, '0');
  const d = String(probe.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createSeedPolls(referenceDate: Date = new Date()): Poll[] {
  const tue = nextBusinessWeekdayYmd(referenceDate, 2, 2); // Tuesday
  const wed = nextBusinessWeekdayYmd(referenceDate, 3, 3); // Wednesday
  const thu = nextBusinessWeekdayYmd(referenceDate, 4, 4); // Thursday
  const fri = nextBusinessWeekdayYmd(referenceDate, 5, 5); // Friday

  const createdAt = referenceDate.toISOString();

  // Cross-timezone San Francisco (America/Los_Angeles) <-> Tokyo (Asia/Tokyo)
  // 4:00 PM PT = 8:00 AM / 9:00 AM JST next day; 5:00 PM PT = 9:00 AM / 10:00 AM JST next day
  const q1Poll: Poll = {
    id: 'poll-q1-architecture-review',
    title: 'Q1 Architecture Review',
    description:
      'Align on the local-first state boundary, cross-timezone release cadence, and Q1 engineering milestones across San Francisco and Tokyo.',
    location: 'Zoom / Engineering Bridge',
    organizer: 'Maya Lin',
    primaryTimeZone: 'America/Los_Angeles',
    secondaryTimeZone: 'Asia/Tokyo',
    status: 'open',
    finalizedOptionId: null,
    options: [
      {
        id: 'opt-tue-1600',
        startIso: wallTimeInZoneToIso(tue, '16:00', 'America/Los_Angeles'),
        durationMinutes: 60,
        note: 'SF late afternoon / Tokyo morning',
      },
      {
        id: 'opt-tue-1730',
        startIso: wallTimeInZoneToIso(tue, '17:30', 'America/Los_Angeles'),
        durationMinutes: 60,
        note: 'Post-standup overlap',
      },
      {
        id: 'opt-wed-1630',
        startIso: wallTimeInZoneToIso(wed, '16:30', 'America/Los_Angeles'),
        durationMinutes: 60,
        note: 'Primary cross-region window',
      },
      {
        id: 'opt-thu-1530',
        startIso: wallTimeInZoneToIso(thu, '15:30', 'America/Los_Angeles'),
        durationMinutes: 60,
        note: 'Early Tokyo morning',
      },
      {
        id: 'opt-thu-1700',
        startIso: wallTimeInZoneToIso(thu, '17:00', 'America/Los_Angeles'),
        durationMinutes: 60,
        note: 'Backup deep-dive window',
      },
    ],
    participants: [
      {
        id: 'part-maya',
        name: 'Maya Lin',
        role: 'Staff Architect',
        timeZone: 'America/Los_Angeles',
        votes: {
          'opt-tue-1600': 'yes',
          'opt-tue-1730': 'ifNeedBe',
          'opt-wed-1630': 'yes',
          'opt-thu-1530': 'yes',
          'opt-thu-1700': 'yes',
        },
      },
      {
        id: 'part-kenji',
        name: 'Kenji Sato',
        role: 'Runtime Lead',
        timeZone: 'Asia/Tokyo',
        votes: {
          'opt-tue-1600': 'ifNeedBe',
          'opt-tue-1730': 'yes',
          'opt-wed-1630': 'yes',
          'opt-thu-1530': 'no',
          'opt-thu-1700': 'yes',
        },
      },
      {
        id: 'part-elena',
        name: 'Elena Rostova',
        role: 'Frontend Lead',
        timeZone: 'America/Los_Angeles',
        votes: {
          'opt-tue-1600': 'yes',
          'opt-tue-1730': 'no',
          'opt-wed-1630': 'yes',
          'opt-thu-1530': 'yes',
          'opt-thu-1700': 'ifNeedBe',
        },
      },
      {
        id: 'part-marcus',
        name: 'Marcus Chen',
        role: 'Infra & QA',
        timeZone: 'Asia/Tokyo',
        votes: {
          'opt-tue-1600': 'no',
          'opt-tue-1730': 'yes',
          'opt-wed-1630': 'yes',
          'opt-thu-1530': 'ifNeedBe',
          'opt-thu-1700': 'yes',
        },
      },
    ],
    comments: [
      {
        id: 'cmt-1',
        author: 'Kenji Sato',
        text: 'Wednesday 4:30 PM PT lands right after our Tokyo morning standup — ideal for a full 60-minute walkthrough.',
        createdAt,
      },
      {
        id: 'cmt-2',
        author: 'Elena Rostova',
        text: 'I can move my Thursday 5:00 PM 1:1 if we need the backup slot, though Wednesday works cleanly for everyone.',
        createdAt,
      },
    ],
    createdAt,
    updatedAt: createdAt,
  };

  const designPoll: Poll = {
    id: 'poll-design-critique',
    title: 'Design System Critique',
    description:
      'Review accessibility tokens, compact matrix spacing, and mobile vote-cell ergonomics before the v4.18 freeze.',
    location: 'Figma Huddle · #design-systems',
    organizer: 'Elena Rostova',
    primaryTimeZone: 'America/New_York',
    secondaryTimeZone: 'Europe/London',
    status: 'open',
    finalizedOptionId: null,
    options: [
      {
        id: 'opt-des-1',
        startIso: wallTimeInZoneToIso(wed, '10:00', 'America/New_York'),
        durationMinutes: 45,
      },
      {
        id: 'opt-des-2',
        startIso: wallTimeInZoneToIso(thu, '11:00', 'America/New_York'),
        durationMinutes: 45,
      },
      {
        id: 'opt-des-3',
        startIso: wallTimeInZoneToIso(fri, '09:30', 'America/New_York'),
        durationMinutes: 45,
      },
    ],
    participants: [
      {
        id: 'part-d-1',
        name: 'Elena Rostova',
        timeZone: 'America/New_York',
        votes: {
          'opt-des-1': 'yes',
          'opt-des-2': 'yes',
          'opt-des-3': 'ifNeedBe',
        },
      },
      {
        id: 'part-d-2',
        name: 'Liam Patel',
        timeZone: 'Europe/London',
        votes: {
          'opt-des-1': 'ifNeedBe',
          'opt-des-2': 'yes',
          'opt-des-3': 'yes',
        },
      },
      {
        id: 'part-d-3',
        name: 'Clara Novak',
        timeZone: 'Europe/London',
        votes: {
          'opt-des-1': 'no',
          'opt-des-2': 'yes',
          'opt-des-3': 'yes',
        },
      },
    ],
    comments: [
      {
        id: 'cmt-des-1',
        author: 'Liam Patel',
        text: 'Thursday 11:00 AM ET (4:00 PM London) avoids the end-of-week release triage.',
        createdAt,
      },
    ],
    createdAt,
    updatedAt: createdAt,
  };

  return [q1Poll, designPoll];
}
