import type { Puzzle } from './types';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// 첫 간격은 10분. 그 뒤 1일 → 3일 → 7일 → 21일.
export const INTERVALS = [10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 21 * DAY];
export const GRADUATE_STREAK = INTERVALS.length;

export type ReviewGrade = 'correct' | 'wrong' | 'hint';

export function grade(answerMatched: boolean, hintLevel: number): ReviewGrade {
  if (hintLevel > 0) return 'hint';
  return answerMatched ? 'correct' : 'wrong';
}

export function schedule(
  puzzle: Puzzle,
  result: ReviewGrade,
  now = Date.now(),
): Puzzle {
  if (result === 'correct') {
    const reps = Math.min(puzzle.reps + 1, INTERVALS.length - 1);
    const streak = puzzle.streak + 1;
    const graduated = streak >= GRADUATE_STREAK;
    return {
      ...puzzle,
      reps,
      streak,
      lapses: puzzle.lapses,
      due: graduated ? Number.MAX_SAFE_INTEGER : now + INTERVALS[reps],
      graduated,
      lastResult: 'correct',
    };
  }

  return {
    ...puzzle,
    reps: 0,
    streak: 0,
    lapses: puzzle.lapses + 1,
    due: now + INTERVALS[0],
    graduated: false,
    lastResult: result,
  };
}

export function sortQueue(puzzles: Puzzle[], now = Date.now()): Puzzle[] {
  const due = puzzles.filter((p) => !p.graduated && p.due > 0 && p.due <= now);
  const fresh = puzzles.filter((p) => !p.graduated && p.reps === 0 && p.due === 0);
  const later = puzzles.filter((p) => !p.graduated && p.due > now);

  due.sort((a, b) => b.lapses - a.lapses || a.due - b.due);
  fresh.sort((a, b) => b.createdAt - a.createdAt);
  later.sort((a, b) => a.due - b.due);

  return [...due, ...fresh, ...later];
}
