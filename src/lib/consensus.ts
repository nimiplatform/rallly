import type { Poll, RankedPollOption } from '@/types/poll';
import { formatDuration, formatFullDateTime, formatSecondarySlotTime } from './datetime';

/**
 * Ranks poll options using Rallly's consensus rules:
 * 1. Highest total available (`yes + ifNeedBe`)
 * 2. Highest firm `yes` count (firm Yes outranks If-Need-Be at the same total)
 * 3. Fewest explicit `no` votes
 * 4. Chronological order (earliest startIso first)
 */
export function rankPollOptions(poll: Poll): RankedPollOption[] {
  const totalParticipants = poll.participants.length;

  const raw = poll.options.map((option) => {
    const yesNames: string[] = [];
    const ifNeedBeNames: string[] = [];
    const noNames: string[] = [];

    for (const participant of poll.participants) {
      const vote = participant.votes[option.id];
      if (vote === 'yes') yesNames.push(participant.name);
      else if (vote === 'ifNeedBe') ifNeedBeNames.push(participant.name);
      else if (vote === 'no') noNames.push(participant.name);
    }

    const yesCount = yesNames.length;
    const ifNeedBeCount = ifNeedBeNames.length;
    const noCount = noNames.length;
    const availableCount = yesCount + ifNeedBeCount;
    const score = yesCount * 2 + ifNeedBeCount;
    const consensusRatio =
      totalParticipants > 0 ? Math.round((availableCount / totalParticipants) * 100) : 0;

    return {
      option,
      yesCount,
      ifNeedBeCount,
      noCount,
      availableCount,
      score,
      consensusRatio,
      yesNames,
      ifNeedBeNames,
      noNames,
    };
  });

  const sorted = [...raw].sort((a, b) => {
    if (a.availableCount !== b.availableCount) return b.availableCount - a.availableCount;
    if (a.yesCount !== b.yesCount) return b.yesCount - a.yesCount;
    if (a.noCount !== b.noCount) return a.noCount - b.noCount;
    return new Date(a.option.startIso).getTime() - new Date(b.option.startIso).getTime();
  });

  const leader = sorted[0];
  const hasWinner = Boolean(leader && leader.availableCount > 0);
  const topContenders = hasWinner
    ? sorted.filter(
        (item) =>
          item.availableCount === leader.availableCount &&
          item.yesCount === leader.yesCount &&
          item.noCount === leader.noCount,
      )
    : [];
  const bestIdSet = new Set(topContenders.map((item) => item.option.id));
  const isTiedTop = bestIdSet.size > 1;

  let currentRank = 1;
  return sorted.map((item, idx) => {
    if (idx > 0) {
      const prev = sorted[idx - 1];
      const sameTier =
        prev.availableCount === item.availableCount &&
        prev.yesCount === item.yesCount &&
        prev.noCount === item.noCount;
      if (!sameTier) currentRank = idx + 1;
    }
    const isBest = bestIdSet.has(item.option.id);
    return {
      ...item,
      rank: currentRank,
      isBest,
      isTied: isBest && isTiedTop,
    };
  });
}

export function getBestOptionIds(poll: Poll): Set<string> {
  return new Set(rankPollOptions(poll).filter((item) => item.isBest).map((item) => item.option.id));
}

export function formatPollSummaryForPrompt(poll: Poll): string {
  const ranked = rankPollOptions(poll);
  const lines: string[] = [
    `Poll Title: ${poll.title}`,
    `Description: ${poll.description || '(none)'}`,
    `Location: ${poll.location || '(not specified)'}`,
    `Organizer: ${poll.organizer || '(not specified)'}`,
    `Primary Timezone: ${poll.primaryTimeZone}`,
    ...(poll.secondaryTimeZone && poll.secondaryTimeZone !== poll.primaryTimeZone
      ? [`Secondary Timezone: ${poll.secondaryTimeZone}`]
      : []),
    `Status: ${poll.status}`,
    `Total Participants: ${poll.participants.length}`,
    '',
    'Candidate Slots (ranked by consensus):',
  ];

  ranked.forEach((item, index) => {
    const primaryLabel = formatFullDateTime(item.option.startIso, poll.primaryTimeZone);
    const secondaryLabel = formatSecondarySlotTime(
      item.option.startIso,
      poll.primaryTimeZone,
      poll.secondaryTimeZone,
    );
    const duration = formatDuration(item.option.durationMinutes);
    const secondarySuffix = secondaryLabel ? ` | ${secondaryLabel}` : '';
    lines.push(
      `[Option ${index + 1}] ${primaryLabel}${secondarySuffix} (${duration}) — ` +
        `Available: ${item.availableCount}/${poll.participants.length} ` +
        `(Yes: ${item.yesCount} [${item.yesNames.join(', ') || 'none'}], ` +
        `If need be: ${item.ifNeedBeCount} [${item.ifNeedBeNames.join(', ') || 'none'}], ` +
        `No: ${item.noCount} [${item.noNames.join(', ') || 'none'}])` +
        (item.isBest ? ' [TOP CONSENSUS]' : ''),
    );
  });

  lines.push('');
  lines.push('Participant Comments:');
  if (poll.comments.length === 0) {
    lines.push('- (No comments yet)');
  } else {
    for (const comment of poll.comments) {
      lines.push(`- ${comment.author}: ${comment.text}`);
    }
  }

  return lines.join('\n');
}
