export type EngineLine = {
  multipv: number;
  score: number; // pawns, from the side to move in the given FEN
  pv: string[]; // UCI moves
};

type Pending = {
  resolve: (lines: EngineLine[]) => void;
  reject: (error: Error) => void;
  lines: EngineLine[];
  timer: number;
};

export class StockfishEngine {
  private worker: Worker;
  private readyResolve: () => void = () => {};
  private readyPromise: Promise<void>;
  private pending: Pending | null = null;

  constructor() {
    this.worker = new Worker(
      `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`,
    );
    this.readyPromise = new Promise<void>((resolve) => {
      this.readyResolve = resolve;
    });
    this.worker.onmessage = (event: MessageEvent<string | unknown>) => {
      const line = String(event.data);
      if (line.includes('uciok')) {
        this.worker.postMessage('isready');
        return;
      }
      if (line.includes('readyok')) {
        this.readyResolve();
        return;
      }
      this.handleLine(line);
    };
    this.worker.onerror = (event) => {
      this.pending?.reject(new Error(event.message || 'Stockfish worker 오류'));
      this.pending = null;
    };
    this.worker.postMessage('uci');
  }

  private handleLine(line: string) {
    if (!this.pending) return;

    if (line.startsWith('info ') && line.includes(' score ') && line.includes(' pv ')) {
      const multipv = Number(line.match(/multipv\s+(\d+)/)?.[1] ?? 1);
      const scoreText = line.match(/score\s+(cp|mate)\s+(-?\d+)/);
      if (!scoreText) return;
      const score =
        scoreText[1] === 'cp'
          ? Number(scoreText[2]) / 100
          : Math.sign(Number(scoreText[2])) *
            (100 - Math.abs(Number(scoreText[2])));
      const pvText = line.split(' pv ')[1] ?? '';
      const pv = pvText.trim().split(/\s+/).filter(Boolean);
      if (!pv.length) return;
      const existing = this.pending.lines.find((item) => item.multipv === multipv);
      if (existing) {
        existing.score = score;
        existing.pv = pv;
      } else {
        this.pending.lines.push({ multipv, score, pv });
      }
      return;
    }

    if (line.startsWith('bestmove')) {
      const best = line.split(/\s+/)[1];
      if (best && best !== '(none)' && !this.pending.lines.length) {
        this.pending.lines.push({ multipv: 1, score: 0, pv: [best] });
      }
      window.clearTimeout(this.pending.timer);
      this.pending.lines.sort((a, b) => a.multipv - b.multipv);
      this.pending.resolve(this.pending.lines);
      this.pending = null;
    }
  }

  async analyze(fen: string, depth: number, multipv = 3): Promise<EngineLine[]> {
    await this.readyPromise;
    return new Promise<EngineLine[]>((resolve, reject) => {
      if (this.pending) {
        reject(new Error('엔진이 아직 분석 중이다.'));
        return;
      }
      const timer = window.setTimeout(() => {
        this.pending?.reject(new Error('엔진 분석 시간이 초과됐다.'));
        this.pending = null;
      }, 120_000);
      this.pending = { resolve, reject, lines: [], timer };
      this.worker.postMessage(`setoption name MultiPV value ${multipv}`);
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    });
  }

  terminate() {
    this.worker.terminate();
  }
}
