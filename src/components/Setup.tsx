import { useState } from 'react';
import type { Color, Settings } from '../types';

type Props = {
  settings: Settings;
  busy: boolean;
  status: string;
  onStart: (username: string, fallback: Color) => void;
  onUpload: (files: FileList, fallback: Color) => void;
};

export function Setup({ settings, busy, status, onStart, onUpload }: Props) {
  const [username, setUsername] = useState(settings.username);
  const [fallback, setFallback] = useState<Color>('w');

  return (
    <div className="setup">
      <div className="card setup-card stack">
        <div>
          <div className="brand" style={{ marginBottom: 12 }}>
            <span className="brand-mark">♞</span>
            <span>체스 실수 퍼즐</span>
          </div>
          <h1>내 게임에서 나온 실수만 푼다.</h1>
          <p className="muted">
            chess.com 유저네임을 넣으면 최근 게임을 가져와 분석하고, 실제로 둔 큰
            실수를 퍼즐로 만든다. 서버도 계정도 없다.
          </p>
        </div>

        <label className="field">
          <span className="small muted">chess.com 유저네임</span>
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="예: hikaru"
            autoCapitalize="none"
            autoCorrect="off"
          />
        </label>

        <label className="field">
          <span className="small muted">유저네임을 못 찾을 때 내 색</span>
          <select
            value={fallback}
            onChange={(event) => setFallback(event.target.value as Color)}
          >
            <option value="w">백</option>
            <option value="b">흑</option>
          </select>
        </label>

        <button
          className="primary"
          disabled={busy || !username.trim()}
          onClick={() => onStart(username.trim(), fallback)}
        >
          {busy ? '가져오는 중…' : '시작하기'}
        </button>

        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
          <span className="small muted">API가 막혔거나 PGN 파일이 있다면</span>
          <input
            type="file"
            accept=".pgn,text/plain"
            multiple
            onChange={(event) => {
              if (event.target.files) onUpload(event.target.files, fallback);
            }}
          />
        </div>

        {status && <p className="small muted">{status}</p>}
      </div>
    </div>
  );
}
