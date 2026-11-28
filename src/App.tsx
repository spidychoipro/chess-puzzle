import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeGame } from './analysis';
import { fetchRecentGames, pgnHash, toGame } from './chesscom';
import {
  allPuzzles,
  clearAll,
  exportAll,
  getSettings,
  getTodayPuzzles,
  getUnanalyzedGames,
  importAll,
  markGameAnalyzed,
  putGames,
  putPuzzles,
  reviewPuzzle,
  saveSettings,
} from './db';
import { StockfishEngine } from './engine';
import { grade, sortQueue } from './srs';
import type { Color, Puzzle, Settings } from './types';
import { PuzzleCard } from './components/PuzzleCard';
import { Progress } from './components/Progress';
import { SettingsPanel } from './components/SettingsPanel';
import { Setup } from './components/Setup';

type Tab = 'today' | 'progress' | 'settings';

const DAY = 24 * 60 * 60 * 1000;

function isMobile() {
  return window.matchMedia('(max-width: 859px)').matches ||
    (navigator.hardwareConcurrency ?? 8) <= 4;
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [puzzles, setPuzzles] = useState<Puzzle[]>([]);
  const [queue, setQueue] = useState<Puzzle[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [extra, setExtra] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const engineRef = useRef<StockfishEngine | null>(null);

  const refresh = useCallback(async () => {
    const current = await getSettings();
    const all = await allPuzzles();
    const next = extra ? sortQueue(all) : await getTodayPuzzles(current.dailyGoal);
    setSettings(current);
    setPuzzles(all);
    setQueue(next);
    setActiveId((id) =>
      id && next.some((puzzle) => puzzle.id === id)
        ? id
        : (next[0]?.id ?? null),
    );
  }, [extra]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    return () => engineRef.current?.terminate();
  }, []);

  const engine = () => {
    if (!engineRef.current) engineRef.current = new StockfishEngine();
    return engineRef.current;
  };

  const analyzePending = useCallback(async () => {
    const pending = await getUnanalyzedGames(100);
    if (!pending.length) {
      setStatus('분석할 새 대국이 없다.');
      return;
    }
    const current = await getSettings();
    const depth = isMobile() ? Math.min(current.depth, 10) : current.depth;
    let created = 0;

    try {
      for (const game of pending) {
        const found = await analyzeGame(
          game,
          engine(),
          { depth, threshold: current.threshold },
          (progress) =>
            setStatus(`${game.opponent} 분석 ${progress.done}/${progress.total}`),
        );
        await putPuzzles(found);
        await markGameAnalyzed(game.id);
        created += found.length;
        await refresh();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      setStatus(`분석 끝. 새 퍼즐 ${created}개.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '분석 중 오류가 났다.');
    }
  }, [refresh]);

  const sync = useCallback(
    async (username: string, fallback: Color) => {
      setBusy(true);
      try {
        const current = await getSettings();
        const games = await fetchRecentGames(username, current.lastSyncAt, fallback);
        const added = await putGames(games);
        await saveSettings({ username, lastSyncAt: Date.now() });
        setStatus(`${added}개 새 대국을 가져왔다.`);
        await analyzePending();
        await refresh();
      } catch (error) {
        setStatus(error instanceof Error ? error.message : '동기화에 실패했다.');
      } finally {
        setBusy(false);
      }
    },
    [analyzePending, refresh],
  );

  const upload = useCallback(
    async (files: FileList, fallback: Color) => {
      setBusy(true);
      try {
        const current = await getSettings();
        const games = [];
        for (const file of Array.from(files)) {
          const pgn = await file.text();
          const game = toGame(
            { pgn, url: `upload-${pgnHash(pgn)}-${file.name}` },
            current.username || 'upload',
            fallback,
          );
          if (game) games.push(game);
        }
        const added = await putGames(games);
        setStatus(`${added}개 PGN을 추가했다.`);
        await analyzePending();
        await refresh();
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'PGN을 읽지 못했다.');
      } finally {
        setBusy(false);
      }
    },
    [analyzePending, refresh],
  );

  const answer = useCallback(
    async (
      puzzleId: string,
      uci: string,
      hintLevel: number,
      elapsedMs: number,
    ) => {
      const puzzle = puzzles.find((item) => item.id === puzzleId);
      if (!puzzle) return;
      const matched =
        uci === puzzle.bestUci || puzzle.alternativesUci.includes(uci);
      await reviewPuzzle(
        puzzleId,
        grade(matched, hintLevel),
        hintLevel,
        elapsedMs,
      );

      const current = await getSettings();
      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10);
      if (current.lastActiveDay !== today) {
        const keptFreeze = current.lastActiveDay === '' ? 0 : current.freezes;
        const continued =
          current.lastActiveDay === yesterday || keptFreeze > 0;
        await saveSettings({
          streak: continued ? current.streak + 1 : 1,
          lastActiveDay: today,
          freezes:
            current.lastActiveDay !== yesterday && keptFreeze > 0
              ? keptFreeze - 1
              : current.freezes,
        });
      }
      await refresh();
    },
    [puzzles, refresh],
  );

  const save = useCallback(
    async (patch: Partial<Settings>) => {
      await saveSettings(patch);
      await refresh();
    },
    [refresh],
  );

  const exportData = useCallback(async () => {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chess-puzzle-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus('JSON을 내보냈다.');
  }, []);

  const importData = useCallback(
    async (file: File) => {
      try {
        await importAll(JSON.parse(await file.text()));
        await refresh();
        setStatus('백업을 가져왔다.');
      } catch {
        setStatus('백업 파일을 읽지 못했다.');
      }
    },
    [refresh],
  );

  const reset = useCallback(async () => {
    if (!window.confirm('모든 대국·퍼즐·복습 기록을 지울까?')) return;
    await clearAll();
    setExtra(false);
    await refresh();
    setStatus('모든 데이터를 지웠다.');
  }, [refresh]);

  if (!settings) {
    return <div className="setup"><p className="muted">불러오는 중…</p></div>;
  }

  const active = puzzles.find((puzzle) => puzzle.id === activeId) ?? null;
  const remaining = queue.filter((puzzle) => puzzle.id !== activeId);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">♞</span>
          <span>체스 실수 퍼즐</span>
        </div>
        <div className="top-actions">
          <span className="status">{status}</span>
          {settings.username && (
            <button disabled={busy} onClick={() => void sync(settings.username, 'w')}>
              {busy ? '동기화 중…' : '새 게임 가져오기'}
            </button>
          )}
        </div>
      </header>

      <main className="main">
        {!settings.username ? (
          <Setup
            settings={settings}
            busy={busy}
            status={status}
            onStart={(username, fallback) => void sync(username, fallback)}
            onUpload={(files, fallback) => void upload(files, fallback)}
          />
        ) : tab === 'today' ? (
          active ? (
            <div className="stack">
              <div className="row between">
                <div>
                  <h1>오늘의 퍼즐</h1>
                  <span className="small muted">
                    {queue.length}개 남음 · 연속 {settings.streak}일
                  </span>
                </div>
                <span className="tag">{active.tags[0]}</span>
              </div>
              <div className="progressbar">
                <span
                  style={{
                    width: `${Math.min(100, ((settings.dailyGoal - queue.length) / settings.dailyGoal) * 100)}%`,
                  }}
                />
              </div>
              <div className="today-layout">
                <div className="card">
                  <PuzzleCard
                    key={active.id}
                    puzzle={active}
                    onAnswer={(id, uci, hintLevel, elapsedMs) =>
                      void answer(id, uci, hintLevel, elapsedMs)
                    }
                    onNext={() => setActiveId(remaining[0]?.id ?? null)}
                  />
                </div>
                <div className="card stack">
                  <div>
                    <h3>이 퍼즐의 배경</h3>
                    <p className="small muted">
                      {active.phase === 'opening'
                        ? '오프닝'
                        : active.phase === 'endgame'
                          ? '엔드게임'
                          : '미들게임'}
                      {active.clockPressure ? ' · 시간 압박 중' : ''}
                      {active.eco ? ` · ${active.eco}` : ''}
                    </p>
                  </div>
                  <div>
                    <h3>왜 이 문제인가?</h3>
                    <p className="small muted">
                      실제 대국에서 둔 수는 <strong>{active.playedSan}</strong>였고,
                      엔진은 <strong>{active.bestSan}</strong>를 추천했다. 승률이{' '}
                      {Math.round(active.drop * 100)}%p 떨어졌다.
                    </p>
                  </div>
                  <div>
                    <h3>복습 규칙</h3>
                    <p className="small muted">
                      맞히면 1일 → 3일 → 7일 → 21일. 틀리면 10분 뒤 다시 나오고,
                      5번 맞히면 큐에서 졸업한다.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="card setup stack" style={{ minHeight: 'auto' }}>
              <h1>오늘 분량을 끝냈다.</h1>
              <p className="muted">
                내일 또 나올 문제들이 예약됐다. 더 풀고 싶으면 한 세트 더 누르자.
              </p>
              <button
                className="primary"
                onClick={() => {
                  setExtra(true);
                  setActiveId(sortQueue(puzzles)[0]?.id ?? null);
                }}
              >
                한 세트 더
              </button>
            </div>
          )
        ) : tab === 'progress' ? (
          <Progress puzzles={puzzles} settings={settings} />
        ) : (
          <SettingsPanel
            settings={settings}
            status={status}
            onSave={(patch) => void save(patch)}
            onExport={() => void exportData()}
            onImport={(file) => void importData(file)}
            onReset={() => void reset()}
          />
        )}
      </main>

      <nav className="bottomnav">
        <button
          className={tab === 'today' ? 'active' : ''}
          onClick={() => setTab('today')}
        >
          오늘
        </button>
        <button
          className={tab === 'progress' ? 'active' : ''}
          onClick={() => setTab('progress')}
        >
          성장
        </button>
        <button
          className={tab === 'settings' ? 'active' : ''}
          onClick={() => setTab('settings')}
        >
          설정
        </button>
      </nav>
    </div>
  );
}
