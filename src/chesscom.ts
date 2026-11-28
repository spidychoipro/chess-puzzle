import type { Color, Game } from './types';

const API = 'https://api.chess.com/pub/player';

type ArchiveResponse = { archives?: string[] };

export type RawGame = {
  url?: string;
  pgn?: string;
  end_time?: number;
  time_class?: string;
  rated?: boolean;
};

function header(pgn: string, name: string): string {
  const match = pgn.match(new RegExp(`\\[${name} "([^"]*)"\\]`));
  return match?.[1] ?? '';
}

export function detectMyColor(pgn: string, username: string, fallback: Color): Color {
  const wanted = username.trim().toLowerCase();
  if (!wanted) return fallback;
  if (header(pgn, 'White').toLowerCase() === wanted) return 'w';
  if (header(pgn, 'Black').toLowerCase() === wanted) return 'b';
  return fallback;
}

export function pgnHash(pgn: string): string {
  let hash = 2166136261;
  for (let i = 0; i < pgn.length; i += 1) {
    hash ^= pgn.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function toGame(
  raw: RawGame,
  username: string,
  fallback: Color,
): Game | null {
  if (!raw.pgn) return null;
  const pgn = raw.pgn;
  const white = header(pgn, 'White');
  const black = header(pgn, 'Black');
  const myColor = detectMyColor(pgn, username, fallback);
  return {
    id: raw.url || `${username}-${pgnHash(pgn)}`,
    url: raw.url,
    username,
    opponent: myColor === 'w' ? black : white,
    pgn,
    end_time: (raw.end_time ?? Date.now() / 1000) * 1000,
    myColor,
    timeClass: raw.time_class,
    rated: raw.rated,
    eco: header(pgn, 'ECO') || undefined,
    analyzed: false,
    createdAt: Date.now(),
  };
}

export async function fetchArchives(username: string): Promise<string[]> {
  const response = await fetch(`${API}/${encodeURIComponent(username)}/games/archives`);
  if (response.status === 404) throw new Error('chess.com 유저네임을 찾지 못했다.');
  if (!response.ok) throw new Error(`아카이브 요청 실패 (${response.status})`);
  const data = (await response.json()) as ArchiveResponse;
  return data.archives ?? [];
}

export async function fetchRecentGames(
  username: string,
  since: number,
  fallback: Color,
  months = 3,
): Promise<Game[]> {
  const archives = await fetchArchives(username);
  const targets = archives.slice(-months);
  const out: Game[] = [];

  for (const url of targets) {
    const response = await fetch(url);
    if (!response.ok) continue;
    const data = (await response.json()) as { games?: RawGame[] };
    for (const raw of data.games ?? []) {
      const endTime = (raw.end_time ?? 0) * 1000;
      if (endTime <= since) continue;
      const game = toGame(raw, username, fallback);
      if (game) out.push(game);
    }
  }
  return out;
}

export function extractClocks(pgn: string): number[] {
  const clocks: number[] = [];
  const regex = /\[%clk\s+(\d+):(\d+):(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pgn)) !== null) {
    clocks.push(
      Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]),
    );
  }
  return clocks;
}
