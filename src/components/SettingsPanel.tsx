import type { Settings } from '../types';

type Props = {
  settings: Settings;
  status: string;
  onSave: (patch: Partial<Settings>) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onReset: () => void;
};

export function SettingsPanel({
  settings,
  status,
  onSave,
  onExport,
  onImport,
  onReset,
}: Props) {
  return (
    <div className="stack">
      <div className="card stack">
        <h2>설정</h2>
        <label className="field">
          <span className="small muted">chess.com 유저네임</span>
          <input
            value={settings.username}
            onChange={(event) => onSave({ username: event.target.value })}
          />
        </label>

        <label className="field">
          <span className="small muted">엔진 깊이 — 모바일에서는 8~10을 권한다</span>
          <select
            value={settings.depth}
            onChange={(event) => onSave({ depth: Number(event.target.value) })}
          >
            {[8, 10, 12, 14].map((depth) => (
              <option key={depth} value={depth}>
                depth {depth}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="small muted">오늘의 문제 수</span>
          <select
            value={settings.dailyGoal}
            onChange={(event) => onSave({ dailyGoal: Number(event.target.value) })}
          >
            {[5, 10, 15, 20].map((goal) => (
              <option key={goal} value={goal}>
                {goal}문제
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="small muted">
            퍼즐 채택 승률 하락폭: {Math.round(settings.threshold * 100)}%p
          </span>
          <input
            type="range"
            min="5"
            max="35"
            step="5"
            value={Math.round(settings.threshold * 100)}
            onChange={(event) =>
              onSave({ threshold: Number(event.target.value) / 100 })
            }
          />
        </label>
      </div>

      <div className="card stack">
        <h3>백업</h3>
        <p className="small muted">
          브라우저 저장소는 지워질 수 있다. 주기적으로 JSON을 내보내 두자.
        </p>
        <div className="row">
          <button onClick={onExport}>JSON 내보내기</button>
          <label className="row" style={{ gap: 6 }}>
            <span className="small muted">가져오기</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onImport(file);
              }}
            />
          </label>
        </div>
        <button className="danger" onClick={onReset}>
          모든 데이터 지우기
        </button>
        {status && <p className="small muted">{status}</p>}
      </div>
    </div>
  );
}
