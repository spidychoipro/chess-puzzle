export type Color = 'w' | 'b';

export type Game = {
  id: string;
  url?: string;
  username: string;
  opponent: string;
  pgn: string;
  end_time: number;
  myColor: Color;
  timeClass?: string;
  rated?: boolean;
  eco?: string;
  analyzed: boolean;
  createdAt: number;
};

export type PuzzleTag =
  | '기물 공짜로 줌'
  | '전술 놓침'
  | '메이트 놓침'
  | '이긴 판 마무리 실패'
  | '오프닝 판단'
  | '엔드게임'
  | '위치 판단';

export type PuzzlePhase = 'opening' | 'middlegame' | 'endgame';

export type Puzzle = {
  id: string;
  gameId: string;
  gameUrl?: string;
  ply: number;
  fen: string;
  myColor: Color;
  playedUci: string;
  playedSan: string;
  bestUci: string;
  bestSan: string;
  alternativesUci: string[];
  winBefore: number;
  winAfter: number;
  drop: number;
  tags: PuzzleTag[];
  phase: PuzzlePhase;
  clockPressure: boolean;
  eco?: string;
  explanation: string;
  line: string[];
  due: number;
  reps: number;
  streak: number;
  lapses: number;
  graduated: boolean;
  lastResult?: 'correct' | 'wrong' | 'hint';
  createdAt: number;
};

export type ReviewEvent = {
  id?: number;
  puzzleId: string;
  at: number;
  correct: boolean;
  hintLevel: number;
  elapsedMs: number;
};

export type SettingValue = string | number | boolean | Record<string, number>;

export type Settings = {
  username: string;
  lastSyncAt: number;
  depth: number;
  dailyGoal: number;
  threshold: number;
  streak: number;
  lastActiveDay: string;
  freezes: number;
};
