import { Chess, type Move } from 'chess.js';
import type { EngineLine } from './engine';
import { extractClocks } from './chesscom';
import type {
  Color,
  Game,
  Puzzle,
  PuzzlePhase,
  PuzzleTag,
} from './types';

export type AnalysisOptions = {
  depth: number;
  threshold: number;
  maxPuzzlesPerGame?: number;
};

export type Progress = {
  done: number;
  total: number;
  label: string;
};

const SKIP_PLIES = 8;
const WIN_SCALE = 400; // centipawns

export function winProb(centipawns: number): number {
  return 1 / (1 + Math.exp(-centipawns / WIN_SCALE));
}

function scoreForMe(score: number, turn: Color, me: Color): number {
  return turn === me ? score : -score;
}

function moveToUci(move: Move): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

function applyUci(fen: string, uci: string): { san: string; move: Move } | null {
  const chess = new Chess(fen);
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.slice(4) || undefined;
  try {
    const move = chess.move({ from, to, promotion });
    return { san: move.san, move };
  } catch {
    return null;
  }
}

export function lineToSan(fen: string, pv: string[]): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.slice(4) || undefined;
    try {
      out.push(chess.move({ from, to, promotion }).san);
    } catch {
      break;
    }
  }
  return out;
}

function phaseOf(fen: string, ply: number): PuzzlePhase {
  const pieces = fen.split(' ')[0].replace(/[^prnbqkPRNBQK]/g, '');
  const nonPawn = pieces.replace(/[pP]/g, '').length;
  if (nonPawn <= 8) return 'endgame';
  return ply < 20 ? 'opening' : 'middlegame';
}

function tagsFor(args: {
  fen: string;
  best: EngineLine;
  afterFen: string;
  afterBest?: EngineLine;
  winBefore: number;
  winAfter: number;
  phase: PuzzlePhase;
  clockPressure: boolean;
}): PuzzleTag[] {
  const tags: PuzzleTag[] = [];
  const bestSanLine = lineToSan(args.fen, args.best.pv);
  const isMate = args.best.score >= 90 || bestSanLine.some((san) => san.includes('#'));

  if (args.afterBest?.pv[0]) {
    const reply = applyUci(args.afterFen, args.afterBest.pv[0]);
    if (reply?.move.isCapture()) tags.push('기물 공짜로 줌');
  }
  if (isMate) tags.push('메이트 놓침');
  if (args.winBefore > 0.85 && args.winAfter < 0.7) {
    tags.push('이긴 판 마무리 실패');
  } else if (!tags.length && args.winAfter - args.winBefore < -0.25) {
    tags.push('전술 놓침');
  } else if (!tags.length) {
    tags.push(args.phase === 'opening' ? '오프닝 판단' : '위치 판단');
  }
  if (args.phase === 'endgame' && !tags.includes('이긴 판 마무리 실패')) {
    tags.push('엔드게임');
  }
  return tags;
}

function explain(
  tags: PuzzleTag[],
  playedSan: string,
  bestSan: string,
  winBefore: number,
  winAfter: number,
): string {
  const reason = tags.includes('기물 공짜로 줌')
    ? `${playedSan} 이후 상대가 기물을 잡을 수 있어요.`
    : tags.includes('메이트 놓침')
      ? `${playedSan}로 메이트 기회를 놓쳤어요.`
      : tags.includes('이긴 판 마무리 실패')
        ? '이긴 흐름을 끝까지 마무리하지 못했어요.'
        : tags.includes('전술 놓침')
          ? `${playedSan} 대신 더 강한 전술이 있었어요.`
          : `${playedSan} 이후 평가가 크게 떨어졌어요.`;
  return `${reason} ${bestSan}가 정답입니다. 승률 ${Math.round(winBefore * 100)}% → ${Math.round(winAfter * 100)}%.`;
}

function analyzeEngine(
  fen: string,
  engine: { analyze: (f: string, d: number, m: number) => Promise<EngineLine[]> },
  depth: number,
  multipv: number,
): Promise<EngineLine[]> {
  return engine.analyze(fen, depth, multipv);
}

export async function analyzeGame(
  game: Game,
  engine: { analyze: (f: string, d: number, m: number) => Promise<EngineLine[]> },
  options: AnalysisOptions,
  onProgress: (progress: Progress) => void,
): Promise<Puzzle[]> {
  const chess = new Chess();
  try {
    chess.loadPgn(game.pgn);
  } catch {
    return [];
  }

  const moves = chess.history({ verbose: true });
  const clocks = extractClocks(game.pgn);
  const myIndexes = moves
    .map((move, index) => ({ move, index }))
    .filter(({ move, index }) => move.color === game.myColor && index >= SKIP_PLIES);

  const puzzles: Puzzle[] = [];
  const seenFens = new Set<string>();
  const max = options.maxPuzzlesPerGame ?? 6;

  for (let n = 0; n < myIndexes.length; n += 1) {
    const { move, index } = myIndexes[n];
    onProgress({
      done: n + 1,
      total: myIndexes.length,
      label: `${game.opponent} · ${n + 1}/${myIndexes.length}`,
    });

    const fen = move.before;
    const afterFen = move.after;
    if (seenFens.has(fen)) continue;
    seenFens.add(fen);

    const turn = fen.split(' ')[1] as Color;
    const lines = await analyzeEngine(fen, engine, options.depth, 3);
    if (!lines.length) continue;

    const best = lines[0];
    const bestScore = scoreForMe(best.score, turn, game.myColor);
    const secondScore = lines[1]
      ? scoreForMe(lines[1].score, turn, game.myColor)
      : bestScore - 10;
    const winBefore = winProb(bestScore * 100);

    if (winBefore > 0.95 || winBefore < 0.05) continue;
    if (bestScore - secondScore < 0.35) continue;

    const afterLines = await analyzeEngine(afterFen, engine, options.depth, 1);
    const afterTurn = afterFen.split(' ')[1] as Color;
    const afterScore = afterLines[0]
      ? scoreForMe(afterLines[0].score, afterTurn, game.myColor)
      : bestScore;
    const winAfter = winProb(afterScore * 100);
    const drop = winBefore - winAfter;

    if (drop < options.threshold) continue;

    const playedUci = moveToUci(move);
    const bestUci = best.pv[0];
    if (!bestUci || bestUci === playedUci) continue;

    const bestApplied = applyUci(fen, bestUci);
    if (!bestApplied) continue;
    const playedApplied = applyUci(fen, playedUci);
    const playedSan = playedApplied?.san ?? move.san;
    const phase = phaseOf(fen, index + 1);
    const tags = tagsFor({
      fen,
      best,
      afterFen,
      afterBest: afterLines[0],
      winBefore,
      winAfter,
      phase,
      clockPressure: (clocks[index] ?? 999) < 60,
    });

    const alternatives = lines
      .slice(1)
      .filter((line) => {
        const score = scoreForMe(line.score, turn, game.myColor);
        return bestScore - score <= 0.4 && !!line.pv[0];
      })
      .map((line) => line.pv[0]);

    puzzles.push({
      id: `${game.id}:${index}`,
      gameId: game.id,
      gameUrl: game.url,
      ply: index + 1,
      fen,
      myColor: game.myColor,
      playedUci,
      playedSan,
      bestUci,
      bestSan: bestApplied.san,
      alternativesUci: alternatives,
      winBefore,
      winAfter,
      drop,
      tags,
      phase,
      clockPressure: (clocks[index] ?? 999) < 60,
      eco: game.eco,
      explanation: explain(tags, playedSan, bestApplied.san, winBefore, winAfter),
      line: best.pv,
      due: 0,
      reps: 0,
      streak: 0,
      lapses: 0,
      graduated: false,
      createdAt: Date.now() + n,
    });

    if (puzzles.length >= max) break;
  }

  onProgress({ done: myIndexes.length, total: myIndexes.length, label: '완료' });
  return puzzles;
}
