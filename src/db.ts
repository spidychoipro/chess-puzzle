import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Game, Puzzle, ReviewEvent, Settings } from './types';
import { schedule, sortQueue, type ReviewGrade } from './srs';

type SettingRow = { key: string; value: string | number | boolean | Record<string, number> };

interface PuzzleDB extends DBSchema {
  games: {
    key: string;
    value: Game;
    indexes: { 'by-created': number; 'by-analyzed': number };
  };
  puzzles: {
    key: string;
    value: Puzzle;
    indexes: { 'by-created': number; 'by-due': number; 'by-game': string };
  };
  reviews: {
    key: number;
    value: ReviewEvent;
    indexes: { 'by-puzzle': string; 'by-at': number };
  };
  settings: { key: string; value: SettingRow };
}

export const DEFAULT_SETTINGS: Settings = {
  username: '',
  lastSyncAt: 0,
  depth: 12,
  dailyGoal: 10,
  threshold: 0.15,
  streak: 0,
  lastActiveDay: '',
  freezes: 1,
};

let dbPromise: Promise<IDBPDatabase<PuzzleDB>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<PuzzleDB>('chess-puzzle', 1, {
      upgrade(database) {
        const games = database.createObjectStore('games', { keyPath: 'id' });
        games.createIndex('by-created', 'createdAt');
        games.createIndex('by-analyzed', 'analyzed');

        const puzzles = database.createObjectStore('puzzles', { keyPath: 'id' });
        puzzles.createIndex('by-created', 'createdAt');
        puzzles.createIndex('by-due', 'due');
        puzzles.createIndex('by-game', 'gameId');

        const reviews = database.createObjectStore('reviews', {
          keyPath: 'id',
          autoIncrement: true,
        });
        reviews.createIndex('by-puzzle', 'puzzleId');
        reviews.createIndex('by-at', 'at');

        database.createObjectStore('settings', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export async function getSettings(): Promise<Settings> {
  const store = (await db()).transaction('settings').objectStore('settings');
  const rows = await store.getAll();
  const out = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    (out as Record<string, unknown>)[row.key] = row.value;
  }
  return out;
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const database = await db();
  const tx = database.transaction('settings', 'readwrite');
  for (const [key, value] of Object.entries(patch)) {
    await tx.store.put({ key, value: value as SettingRow['value'] });
  }
  await tx.done;
  return getSettings();
}

export async function putGames(games: Game[]): Promise<number> {
  if (!games.length) return 0;
  const database = await db();
  const tx = database.transaction('games', 'readwrite');
  let added = 0;
  for (const game of games) {
    const exists = await tx.store.get(game.id);
    if (!exists) {
      await tx.store.put(game);
      added += 1;
    }
  }
  await tx.done;
  return added;
}

export async function getUnanalyzedGames(limit = 100): Promise<Game[]> {
  const all = await (await db()).getAll('games');
  return all
    .filter((g) => !g.analyzed)
    .sort((a, b) => b.end_time - a.end_time)
    .slice(0, limit);
}

export async function markGameAnalyzed(id: string): Promise<void> {
  const database = await db();
  const game = await database.get('games', id);
  if (game && !game.analyzed) {
    await database.put('games', { ...game, analyzed: true });
  }
}

export async function putPuzzles(puzzles: Puzzle[]): Promise<void> {
  if (!puzzles.length) return;
  const database = await db();
  const tx = database.transaction('puzzles', 'readwrite');
  for (const puzzle of puzzles) {
    const exists = await tx.store.get(puzzle.id);
    if (!exists) await tx.store.put(puzzle);
  }
  await tx.done;
}

export async function allPuzzles(): Promise<Puzzle[]> {
  return (await db()).getAll('puzzles');
}

export async function getTodayPuzzles(goal: number): Promise<Puzzle[]> {
  return sortQueue(await allPuzzles()).slice(0, goal);
}

export async function reviewPuzzle(
  puzzleId: string,
  result: ReviewGrade,
  hintLevel: number,
  elapsedMs: number,
): Promise<void> {
  const database = await db();
  const puzzle = await database.get('puzzles', puzzleId);
  if (!puzzle) return;
  const tx = database.transaction(['puzzles', 'reviews'], 'readwrite');
  await tx.objectStore('puzzles').put(schedule(puzzle, result));
  await tx.objectStore('reviews').add({
    puzzleId,
    at: Date.now(),
    correct: result === 'correct',
    hintLevel,
    elapsedMs,
  });
  await tx.done;
}

export async function reviewsSince(since: number): Promise<ReviewEvent[]> {
  return (await db()).getAllFromIndex(
    'reviews',
    'by-at',
    IDBKeyRange.lowerBound(since),
  );
}

export async function countGames(): Promise<number> {
  return (await db()).count('games');
}

export async function countPuzzles(): Promise<number> {
  return (await db()).count('puzzles');
}

export async function exportAll() {
  const database = await db();
  return {
    version: 1,
    exportedAt: Date.now(),
    games: await database.getAll('games'),
    puzzles: await database.getAll('puzzles'),
    reviews: await database.getAll('reviews'),
    settings: await database.getAll('settings'),
  };
}

export async function importAll(data: {
  games?: Game[];
  puzzles?: Puzzle[];
  reviews?: ReviewEvent[];
  settings?: SettingRow[];
}): Promise<void> {
  const database = await db();
  const tx = database.transaction(
    ['games', 'puzzles', 'reviews', 'settings'],
    'readwrite',
  );
  for (const game of data.games ?? []) await tx.objectStore('games').put(game);
  for (const puzzle of data.puzzles ?? []) await tx.objectStore('puzzles').put(puzzle);
  for (const review of data.reviews ?? []) await tx.objectStore('reviews').put(review);
  for (const row of data.settings ?? []) await tx.objectStore('settings').put(row);
  await tx.done;
}

export async function clearAll(): Promise<void> {
  const database = await db();
  const tx = database.transaction(
    ['games', 'puzzles', 'reviews', 'settings'],
    'readwrite',
  );
  await Promise.all([
    tx.objectStore('games').clear(),
    tx.objectStore('puzzles').clear(),
    tx.objectStore('reviews').clear(),
    tx.objectStore('settings').clear(),
  ]);
  await tx.done;
}
