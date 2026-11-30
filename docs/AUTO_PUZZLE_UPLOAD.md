# 퍼즐 추가 → Firebase 정답 자동 등록

2026-11-30 변경: 제작자가 공개 정답을 허용했으므로 새 퍼즐은 기본적으로 암호화하지 않습니다. 기존 암호화 파일과 Firebase 데이터는 그대로 유지합니다.

1. 저장소 외부에 원본 JSON을 준비합니다. `id,name,width,height,difficulty,mask,rows,cols`가 필요합니다. `mask`는 행 우선 0/1 문자열입니다. 외곽의 완전 빈 행·열은 먼저 제거합니다.
2. `npm run puzzle:add -- --input /path/puzzle.json`을 실행합니다. 새 정답은 공개 GitHub의 `puzzles/plain/ID.json`에 기록합니다. **누구나 저장소에서 이 정답을 볼 수 있습니다.** Google 인증서 조회는 필요 없습니다.
3. 공개 힌트 파일 `puzzles/trial/ID.json`, 카탈로그 `puzzles/catalog.json`, `puzzles-public-catalog.js`와 정답 파일을 함께 main에 반영합니다.
4. [자동 Firebase 등록 작업](../.github/workflows/auto-puzzle-answers.yml)이 힌트와 정답의 일치 및 무손실 압축을 검증하고, 기존 정답과 충돌하지 않는 신규 정답만 `/privateAnswersPacked/{id}`에 등록합니다. Firebase의 기존 관리자 인증과 보안 규칙은 유지합니다.
5. 새 퍼즐은 품질 검수 대기 상태입니다. 정식 공개 및 포인트/랭킹 반영은 별도 검수 후 진행합니다.

암호화가 필요한 예외에는 기존 `--cert-json` 또는 `--service-account-email` 옵션을 명시적으로 사용할 수 있습니다. 기존 암호화 파일도 계속 지원합니다. 배포용 dist에는 정답 파일을 복사하지 않습니다.

관리자 개인키는 GitHub Actions Secret `FIREBASE_SERVICE_ACCOUNT_JSON`에만 둡니다. 정답 공개 허용과 관리자 개인키 공개는 별개입니다. 기존 사용자 기록 및 기존 정답은 삭제하거나 덮어쓰지 않습니다.

검증: `npm ci`, `npm run test:catalog`, `npm run test:answers`, `npm run test:migrate`.

[자동 등록 작업 기록](https://github.com/ishyun1227/nono-web/actions/workflows/auto-puzzle-answers.yml)
