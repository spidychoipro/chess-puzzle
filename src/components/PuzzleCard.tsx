import { Chess, type Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { lineToSan } from '../analysis';
import type { Puzzle } from '../types';

type Props = {
  puzzle: Puzzle;
  onAnswer: (
    puzzleId: string,
    uci: string,
    hintLevel: number,
    elapsedMs: number,
  ) => void;
  onNext: () => void;
};

type Result = 'correct' | 'wrong' | 'hint';

function applyUci(fen: string, uci: string): Chess {
  const chess = new Chess(fen);
  try {
    chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.slice(4) || undefined,
    });
  } catch {
    /* 무시 */
  }
  return chess;
}

export function PuzzleCard({ puzzle, onAnswer, onNext }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const [hint, setHint] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [replay, setReplay] = useState(-1);
  const started = useRef(Date.now());

  useEffect(() => {
    setSelected(null);
    setMade(null);
    setHint(0);
    setResult(null);
    setReplay(-1);
    started.current = Date.now();
  }, [puzzle.id]);

  const mine = puzzle.myColor === 'w' ? 'w' : 'b';
  const sanLine = useMemo(
    () => lineToSan(puzzle.fen, puzzle.line),
    [puzzle.fen, puzzle.line],
  );

  const displayFen = useMemo(() => {
    if (replay < 0 || !puzzle.line.length) return puzzle.fen;
    let chess = new Chess(puzzle.fen);
    for (let i = 0; i <= replay && i < puzzle.line.length; i += 1) {
      chess = applyUci(chess.fen(), puzzle.line[i]);
    }
    return chess.fen();
  }, [puzzle.fen, puzzle.line, replay]);

  const legalTargets = useMemo(() => {
    if (!selected || result) return [];
    const chess = new Chess(puzzle.fen);
    return chess
      .moves({ square: selected as Square, verbose: true })
      .map((move) => move.to);
  }, [selected, puzzle.fen, result]);

  const finish = (uci: string, hintLevel: number) => {
    if (result) return;
    const correct =
      uci === puzzle.bestUci || puzzle.alternativesUci.includes(uci);
    const next: Result = hintLevel > 0 ? 'hint' : correct ? 'correct' : 'wrong';
    setMade(uci);
    setResult(next);
    onAnswer(puzzle.id, uci, hintLevel, Date.now() - started.current);
  };

  const attempt = (from: string, to: string) => {
    if (result) return false;
    const chess = new Chess(puzzle.fen);
    const move = chess
      .moves({ square: from as Square, verbose: true })
      .find((item) => item.to === to);
    if (!move) {
      setSelected(null);
      return false;
    }
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    finish(uci, hint);
    return true;
  };

  const useHint = () => {
    if (result) return;
    if (hint + 1 >= 3) {
      finish(puzzle.bestUci, 3);
    } else {
      setHint((value) => value + 1);
    }
  };

  const squareStyles: Record<string, CSSProperties> = {};
  const highlight = (square: string, color: string) => {
    squareStyles[square] = { background: color };
  };
  if (selected) highlight(selected, 'rgba(124,198,164,.45)');
  for (const square of legalTargets) {
    highlight(square, 'rgba(124,198,164,.20)');
  }
  if (hint >= 1 && !result) highlight(puzzle.bestUci.slice(0, 2), 'rgba(232,184,109,.55)');
  if (hint >= 2 && !result) highlight(puzzle.bestUci.slice(2, 4), 'rgba(232,184,109,.65)');
  if (result) {
    highlight(puzzle.bestUci.slice(0, 2), 'rgba(124,198,164,.55)');
    highlight(puzzle.bestUci.slice(2, 4), 'rgba(124,198,164,.65)');
    if (made && made !== puzzle.bestUci) {
      highlight(made.slice(0, 2), 'rgba(231,117,117,.55)');
      highlight(made.slice(2, 4), 'rgba(231,117,117,.65)');
    }
  }

  const wasPlayed = made === puzzle.playedUci;
  const feedbackClass = result === 'correct' ? 'feedback' : 'feedback wrong';

  return (
    <div className="stack">
      <div className="row between">
        <div className="row">
          {puzzle.tags.map((tag) => (
            <span key={tag} className={tag.includes('줌') || tag.includes('실패') ? 'tag bad' : 'tag'}>
              {tag}
            </span>
          ))}
        </div>
        <span className="small muted">승률 {Math.round(puzzle.winBefore * 100)}% → {Math.round(puzzle.winAfter * 100)}%</span>
      </div>

      <div className="board-wrap">
        <Chessboard
          options={{
            position: displayFen,
            boardOrientation: puzzle.myColor === 'w' ? 'white' : 'black',
            squareStyles,
            showNotation: true,
            allowDragging: !result,
            onSquareClick: ({ piece, square }) => {
              if (result) return;
              if (selected && square !== selected) {
                attempt(selected, square);
                return;
              }
              if (piece?.pieceType?.[0] === mine) setSelected(square);
              else setSelected(null);
            },
            onPieceDrop: ({ sourceSquare, targetSquare }) =>
              targetSquare ? attempt(sourceSquare, targetSquare) : false,
          }}
        />
      </div>

      {!result ? (
        <div className="row">
          <button onClick={useHint}>힌트 {hint}/3</button>
          <button onClick={() => finish(puzzle.bestUci, 3)}>모르겠음</button>
          <span className="small muted">기물을 눌러 수를 두거나 드래그하세요.</span>
        </div>
      ) : (
        <div className="stack">
          <div className={feedbackClass}>
            <strong>
              {result === 'correct'
                ? '정답이다.'
                : result === 'hint'
                  ? '힌트를 봤다. 다음엔 먼저 찾아보자.'
                  : wasPlayed
                    ? '이 수가 실제 게임에서 둔 수예요.'
                    : '아쉽다. 이 수는 최선이 아니었다.'}
            </strong>
            <p className="small">{puzzle.explanation}</p>
          </div>

          {sanLine.length > 0 && (
            <div className="stack">
              <div className="row between">
                <span className="small muted">정답 변형</span>
                <div className="row">
                  <button
                    className="ghost"
                    disabled={replay <= 0}
                    onClick={() => setReplay((v) => Math.max(0, v - 1))}
                  >
                    이전
                  </button>
                  <button
                    className="ghost"
                    disabled={replay >= sanLine.length - 1}
                    onClick={() => setReplay((v) => Math.min(sanLine.length - 1, v + 1))}
                  >
                    다음
                  </button>
                </div>
              </div>
              <div className="line-list">
                {sanLine.map((san, index) => (
                  <span
                    key={`${san}-${index}`}
                    style={index <= replay ? { color: '#0b1712', background: '#7cc6a4' } : undefined}
                  >
                    {san}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="row">
            {puzzle.gameUrl && (
              <a href={puzzle.gameUrl} target="_blank" rel="noreferrer">
                원본 게임 보기
              </a>
            )}
            <button className="primary" onClick={onNext}>
              다음 문제
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
