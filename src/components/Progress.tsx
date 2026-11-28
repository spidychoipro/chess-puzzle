import { useEffect, useMemo, useState } from 'react';
import { reviewsSince } from '../db';
import type { Puzzle, PuzzleTag, ReviewEvent, Settings } from '../types';

type Props = {
  puzzles: Puzzle[];
  settings: Settings;
};

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const PHASE_LABEL = {
  opening: '오프닝',
  middlegame: '미들게임',
  endgame: '엔드게임',
};

function countTags(items: Puzzle[]): Map<PuzzleTag, number> {
  const map = new Map<PuzzleTag, number>();
  for (const puzzle of items) {
    for (const tag of puzzle.tags) map.set(tag, (map.get(tag) ?? 0) + 1);
  }
  return map;
}

export function Progress({ puzzles, settings }: Props) {
  const [reviews, setReviews] = useState<ReviewEvent[]>([]);

  useEffect(() => {
    void reviewsSince(Date.now() - 30 * DAY).then(setReviews);
  }, [puzzles.length]);

  const stats = useMemo(() => {
    const now = Date.now();
    const recent = puzzles.filter((p) => p.createdAt >= now - WEEK);
    const previous = puzzles.filter(
      (p) => p.createdAt >= now - 2 * WEEK && p.createdAt < now - WEEK,
    );
    const nowTags = countTags(recent);
    const oldTags = countTags(previous);
    const top = [...nowTags.entries()].sort((a, b) => b[1] - a[1])[0];
    const accuracy = reviews.length
      ? reviews.filter((r) => r.correct && r.hintLevel === 0).length / reviews.length
      : 0;
    const phases = {
      opening: puzzles.filter((p) => p.phase === 'opening').length,
      middlegame: puzzles.filter((p) => p.phase === 'middlegame').length,
      endgame: puzzles.filter((p) => p.phase === 'endgame').length,
    };
    const maxPhase = Math.max(1, ...Object.values(phases));
    return {
      recent: recent.length,
      graduated: puzzles.filter((p) => p.graduated).length,
      accuracy,
      pressure: puzzles.filter((p) => p.clockPressure).length,
      top,
      topBefore: top ? (oldTags.get(top[0]) ?? 0) : 0,
      phases,
      maxPhase,
    };
  }, [puzzles, reviews]);

  const delta =
    stats.top && stats.topBefore
      ? Math.round(((stats.top[1] - stats.topBefore) / stats.topBefore) * 100)
      : null;

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row between">
          <h2>이번 주 요약</h2>
          <span className="tag">연속 {settings.streak}일 · 프리즈 {settings.freezes}개</span>
        </div>
        <p className="muted">
          {stats.top
            ? `이번 주 가장 많이 낸 실수는 '${stats.top[0]}' ${stats.top[1]}회다.`
            : '아직 분석된 실수가 없다.'}
          {delta !== null && (
            <>
              {' '}
              지난주보다 {delta > 0 ? `${delta}% 늘었다.` : `${Math.abs(delta)}% 줄었다.`}
            </>
          )}
        </p>
      </div>

      <div className="grid-3">
        <div className="stat">
          <strong>{Math.round(stats.accuracy * 100)}%</strong>
          <span className="small muted">첫 시도 정답률</span>
        </div>
        <div className="stat">
          <strong>{stats.graduated}</strong>
          <span className="small muted">졸업한 퍼즐</span>
        </div>
        <div className="stat">
          <strong>{stats.recent}</strong>
          <span className="small muted">이번 주 새 실수</span>
        </div>
      </div>

      <div className="card stack">
        <h3>국면별 실수</h3>
        {(Object.keys(stats.phases) as (keyof typeof stats.phases)[]).map((key) => (
          <div className="bar-row" key={key}>
            <span>{PHASE_LABEL[key]}</span>
            <div className="progressbar">
              <span style={{ width: `${(stats.phases[key] / stats.maxPhase) * 100}%` }} />
            </div>
            <span className="small muted">{stats.phases[key]}</span>
          </div>
        ))}
      </div>

      <div className="card stack">
        <h3>다음 주 집중 과제</h3>
        <p className="muted">
          {stats.pressure > 0
            ? `시간 압박 중 실수가 ${stats.pressure}회 있다. 클럭이 낮을 때 한 수 더 확인하자.`
            : '시간 압박 실수는 없다. 천천히 둔 국면을 이어서 복습하자.'}
        </p>
      </div>
    </div>
  );
}
