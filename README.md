# 체스 실수 퍼즐

chess.com에서 내 대국을 가져와 엔진으로 분석하고, **내가 실제로 둔 큰 실수만** 퍼즐로 만들어 복습하는 브라우저 앱이다. 서버가 없고 계정도 없다. 모든 데이터는 브라우저 IndexedDB에 남는다.

## 쓰는 법

1. [GitHub Pages](https://spidychoipro.github.io/chess-puzzle/)에서 유저네임을 넣는다.
2. 최근 대국을 가져오면 백그라운드에서 Stockfish가 분석한다.
3. 분석이 끝난 대국부터 퍼즐이 생긴다. 분석 중에도 풀이가 가능하다.
4. 매일 `오늘`에서 10문제를 푼다. 틀리면 10분 뒤, 맞히면 1·3·7·21일 뒤에 다시 나온다.
5. `성장`에서 실수 추이를 보고, `설정`에서 JSON 백업을 내보낸다.

API가 막힌 환경에서는 PGN 파일을 직접 업로드할 수 있다.

## 로컬 실행

```powershell
npm install
npm run dev
```

배포는 `main` 브랜치에 푸시하면 GitHub Actions가 `dist/`를 Pages에 올린다.

## MVP 범위

- chess.com Public API 증분 동기화 + PGN 업로드
- Stockfish 19 lite single-thread WASM (Web Worker)
- 승률 하락폭 기준 퍼즐 채택, 복수 정답 허용
- 힌트 3단계, 실제 둔 수 표시, 한 줄 해설, 변형 재생
- SRS 10분 → 1 → 3 → 7 → 21일, 졸업 큐
- 주간 실수 리포트, 스트릭 프리즈
- PWA, 모바일/데스크톱 반응형, IndexedDB, JSON 백업

## 라이선스

앱 코드는 MIT. 엔진은 Stockfish 19 WASM 빌드(GPL-3.0)를 `public/engine/`에 포함한다. 자세한 내용은 `THIRD_PARTY_NOTICES.md` 참고.
