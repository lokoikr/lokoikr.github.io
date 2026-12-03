# LoKo.i — Claude Code 프로젝트 안내

부산을 찾은 외국인 여행자와, 같은 활동을 좋아하는 부산 현지인을 **무료로 연결**하는 플랫폼의 웹사이트·운영 도구.
대표 민우. 공식 인스타 **@lokoi.kr**. 사이트 **https://lokoikr.github.io** (GitHub 단체 계정 lokoikr, 저장소 `lokoikr/lokoikr.github.io`, Pages: main / root).

## 일하는 방식 (꼭 지키기)
- 답변은 **한국어, 짧게(약 500자), 결론 먼저**.
- 표현은 "진행·운영한다"가 아니라 **"연결한다"**. LoKo.i는 중개 플랫폼이지 투어·데이팅이 아님.
- 사용자(여행자·현지인)는 **영구 무료**. 식당·가게 연결 수수료 받지 않음. 광고는 협찬 표시 필수.
- 안전 수칙: 낮·공개 장소, 22시 전 종료, **숙소·자택·개인 차량·술 중심 활동 금지**, 소그룹 기본.
- 로그인·비밀번호·신분번호 입력, 결제, 계정 생성, CAPTCHA는 Claude가 하지 않고 민우가 직접.
- 민우 이름으로 메시지 보내기·자동 답장 켜기 등은 **매번 민우 OK 받고** 진행.
- 개인정보: 민우 이메일·연락처는 사이트·커밋에 넣지 않음. **관리자 키(ADMIN_KEY)는 절대 커밋 금지.**

## 구조
| 경로 | 내용 |
|---|---|
| `index.html` | **게시판 = 첫 화면이자 전부(2026-12-04)**. 예전 홈·활동 페이지 내용은 게시판 공지 4개(이용 방법·만남 규칙과 안전·자주 묻는 질문·LoKo.i 소개, `NOTICES` ko/en/zh, `?post=notice`·`notice-rules`·`notice-faq`·`notice-about`)로 옮김. 휴대폰 목록엔 공지 2개만 |
| `board.html` `activities.html` `apply.html` `local.html` | 예전 주소 → `./`로 이동(주소 뒤 lang·utm·로그인 링크 `t` 유지, apply·local은 `post=join`, local은 lang=ko). 로그인 메일 링크(Code.gs `BOARD_URL` = board.html?t=)도 이걸로 동작 |
| `privacy.html` | 개인정보처리방침(따로 남은 유일한 페이지). 문구는 `assets/i18n.js` 사전. `assets/form.js`·i18n의 `ap_*`/`lc_*`/홈 키는 안 씀(남겨 둠) |
| `assets/match.js` `assets/trust.js` `assets/card.js` | 예전 신청서용 매칭 엔진·신청자 점검·소개 카드. **지금 게시판에선 안 씀**(테스트만 유지) |
| `assets/analytics.js` | Umami(쿠키 없음). `config.js`의 `UMAMI_WEBSITE_ID`가 비면 꺼짐(민우 가입 대기) |
| `assets/config.js` | ENDPOINT(Apps Script 웹 앱 URL), `GOOGLE_MAPS_KEY`(비면 OpenStreetMap 지도), `UMAMI_WEBSITE_ID` |
| `assets/areamap.js` | 지도: 글쓰기 때 지역을 원(중심+반경)으로 고르고 글 보기에서 보여 줌. 구글 키 있으면 Google Maps JS, 없으면 Leaflet 1.9.4(cdnjs)+OSM 타일. 빨리 고르기 동네 11곳, 부산 16개 구·군 이름(ko/en/zh, 서버 `DISTRICTS`와 같은 키) |
| `admin/` | 게시판 관리: 관리자 키로 회원·글·참여 신청·댓글 보기. 글 숨기기/살리기, 회원 정지/해제·사진 지우기·매너 조정(노쇼 −10 등), 댓글 숨기기 |
| `apps-script/Code.gs` | 게시판 서버(2026-12-03 개편). 시트 탭 **회원 / 게시글 / 참여 신청 / 댓글**(id = 탭 첫 글자+줄 번호: M5·P5·A5·C5, 예전 탭 여행자 신청·현지인 등록·게시판 지원·게시판 댓글은 안 씀). doGet `?board=1&lang&t` 공개 목록, `?key=` 관리용(토큰 빼고). doPost `action`만 받음(모르는 건 거절). **아이디·비밀번호 로그인(2026-12-04)**: `board_register`(아이디 영소문자 시작 4~16·비밀번호 8자+영문·숫자·이메일·사진·동의 3개 → `대기` + 인증 메일 `?verify=`) → `board_verify`(→ `정상` + 토큰), `board_login`(아이디 또는 이메일 + 비밀번호, 같은 아이디 15분 5번), `board_resend`, `board_find_id`(메일로 아이디), `board_reset_request`→`board_reset`(`?reset=` 1시간, 토큰 바꿈, 예전 비밀번호 없는 회원은 여기서 아이디도 정함), `board_profile`(닉네임·사진·연락·국가·비밀번호 변경). 비밀번호는 salt+SHA-256 1,000번만 저장(pw_salt·pw_hash). 메일은 같은 이메일 1시간 3번·전체 80번. 예전 `board_signup`(메일 링크만) 없앰. 글=`board_post`(kind traveler/local·cat·title≤60·body≤2000 자유·date_from~date_to(오늘 이후, 최대 60일)·lat/lng(부산 범위)·radius·room_size 2~12, 연락처 지움·데이트 표현 막음, 하루 5개·모집 중 5개, 수정 시 번역 캐시 지움), `board_post_status`(close/reopen/hide/show/delete). 끝난 지 30일 지난 글은 목록에서 빠짐 |
| (index.html 화면) | **게시판 = 가입·글쓰기·연결 전부**. 화면: 네이버 카페식 3단(왼쪽 내 정보+메뉴 트리, 가운데 펨코식 표, 오른쪽 달력 — 숫자 = 그날 날짜 범위에 걸친 모집 중 글), 휴대폰은 접기 + 오른쪽 아래 ✎ 글쓰기 버튼. 왼쪽 내 정보 칸 = 로그인 칸(아이디·비밀번호·로그인, 아래 '아이디·비밀번호 찾기 | 회원가입'), 헤더 오른쪽 '로그인 | 회원가입'. **글쓰기 버튼은 게시판 머리줄 오른쪽 위 + 목록 아래 오른쪽 두 곳만**. 표 머리글은 칸 내용과 같은 선(글쓴이는 왼쪽). 보기(`?post=`): `join`(회원가입), `login`, `find`(아이디·비밀번호 찾기), `?verify=`·`?reset=`(메일 링크), `setup`(예전 회원 가입 마무리: 사진 필수·닉네임·연락 방법·국가 선택, 필수 동의 3개 빨간 *·모두 동의·안 하면 그 항목 빨간 테두리로 돌아감), `profile`, `write`/`edit-P5`(여행인/현지인·말머리·제목·자유 내용·날짜·지도·모집 인원), `notice`, 글 ID. 링크(`?t=`)는 localStorage `lokoi_board_t`에 저장. **방**: 글 = 방, 👥 채운 수(글쓴이 1 + 참여자)/모집 인원. 가입을 마친 누구나 참여 신청 → 글쓴이 수락/거절/내보내기 → 같은 방끼리만 연락 방법(프로필 `contact`)·모임 약속(`plan_*`, 07~21시, 숙소·집·술집 금지). 다 차면/날짜 지나면 자동 마감, 글쓴이 마감·내리기·삭제. 마감 글은 제목·마감만 회색. **댓글**: 가입 마친 사람(마감 글은 같은 방만), 연락처 지움·데이트 막음·하루 20개, 보는 사람 언어로 번역, 본인 삭제·글쓴이 숨기기·신고 2번 숨김. **매너 하트**: 회원 기준 50 시작, 같이 만난 방(약속 날짜 또는 끝 날짜 지남) 양쪽 +3, 받은 신고 −1, 신고 숨김 −2, `manner_adj`. 제목·내용은 보는 사람 언어(ko/en/zh-TW)로 번역해 `title_*`/`body_*`에 저장. 이메일은 어디에도 안 보임 |
| `apps-script/Lib.gs` | 예전 match.js+trust.js 묶음. 지금 Code.gs는 안 씀(Apps Script 프로젝트에 남아 있어도 무해) |
| `dm-agent/` | 인스타 DM·댓글 다국어 응대 서버(Node). **현재 보류**(배포 안 함) |
| `tests/` | `node tests/match.test.js`(18) · `node tests/trust.test.js`(7) · `node dm-agent/test.js`(13) · `node tests/board.test.js`(15, 가짜 시트로 Code.gs 전체 흐름) |

## 배포
- `main`에 push하면 1~2분 뒤 GitHub Pages에 반영. 빌드 없음(순수 HTML/JS).
- 바꾸기 전후로 위 테스트 4개 실행. i18n 키 누락도 확인(HTML의 `data-i18n` 키가 zh·ko 사전에 모두 있어야 함). board.html 문구는 파일 안 T 사전(ko/en/zh).
- Apps Script 코드를 바꿨다면 시트의 Apps Script 편집기(프로젝트 1hDA6SO9…)에 `Code.gs`를 붙여 넣고 저장 → **배포 관리 › 수정 › 새 버전**(URL 그대로). 지금 v14(2026-12-04).

## 운영 흐름
방문자가 게시판에서 이메일 인증 → 사진·동의로 가입 → 자유롭게 글 → 참여 신청 → 글쓴이 수락 → 같은 방끼리 연락 방법으로 직접 약속. **운영자는 신고·매너 하트·숨기기/정지만 관리**(admin). 현지인 신원 확인(영상통화)은 2026-12-03부터 없음 — 사이트에서 '신원 확인된 현지인' 문구도 뺌(이메일 인증 회원·매너 하트로 바꿈).

## 확정된 결정 (요약)
- 최우선 목표: 4~6주 안에 실제 연결 5건.
- 신청 유입은 **인스타 프로필 링크**(여행자·현지인 2개). 댓글→DM 자동화(ManyChat·메타 자동 답장·dm-agent)는 보류. DM은 협업 문의가 올 수 있어 직접 응대.
- 인스타 계정 보호: 같은 키워드 댓글 유도 금지, 스크래핑·자동 팔로우·대량 DM 금지.
- 인스타 프로필 이름·소개는 누나가 만든 것 유지(Claude가 바꾸지 않음).
- 게시판(2026-11-26): 양방향 공개 게시판(여행인↔현지인), 로그인 없이 신청서 = 글 + 개인 링크. 공개는 선택 동의(`board_public`). 한국인 여행인도 받음(국가 Korea 허용). 여행인끼리·현지인끼리는 연결 안 함. ~~연결은 @lokoi.kr 단체 DM~~ → 2026-12-03 변경: 게시판은 당근 알바처럼 글쓴이 수락 후 당사자끼리 직접 연락(LoKo.i 개입 없음). 2단계(Cloudflare·로그인, 가온나AI 방식)는 연결 5건 달성 후.
- 오픈소스는 쓸 때만: 지금은 Umami만.
- 로그인(2026-12-03, 민우 결정으로 앞당김): 펨코처럼 로그인 필요 → 비밀번호 없는 이메일 로그인 링크(시트에 비밀번호를 저장하지 않으려고). 구글 로그인 등은 앱 전환 때.
- 매너 하트(2026-12-03, 민우 결정): 당근 매너온도처럼 닉네임 옆에 표시. 기존 '신뢰 온도는 앱 전환 때' 결정을 앞당김. 후기 입력 기능 전까지는 관리자가 노쇼·후기를 반영.
- 가입 간소화(2026-12-03, 민우 결정): 긴 신청서(설문) 없앰. 가입 = 이메일 본인 인증 + 프로필 사진(얼굴 아니어도 됨) + 필수 동의. 글은 자유 형식 + 날짜 + 여행인/현지인 + 지도에서 지역(원). 여행인/현지인은 글마다 고름, 누구나 아무 글에 참여 신청 가능. 지도는 구글 지도 희망 → 키 받기 전까지 OpenStreetMap.
- 더 자세한 결정은 claude.ai 프로젝트 문서 `LoKo.i-결정-기록.md` 참고.

- 첫 화면(2026-12-04, 민우 결정): 여러 화면 없이 게시판이 메인이자 끝. 이용 방법·규칙·FAQ·소개는 공지로.
- 로그인(2026-12-04, 민우 결정): 보통 사이트처럼 아이디·비밀번호 칸 + 아이디 찾기·비밀번호 찾기·회원가입. 이메일 인증은 가입 때 한 번. (12-03의 '비밀번호 없는 메일 링크 로그인'을 바꿈)
- 속도(2026-12-04): 느린 이유는 서버가 구글 Apps Script라서(빈 응답도 1.1~1.6초, 시트 읽으면 2.3~3초) — 코드 양 문제 아님. 대응: 화면은 서버를 안 기다리고 바로 그림(이 기기 localStorage `lokoi_board_cache_<lang>`에 저장된 목록 먼저), 로그인 안 한 목록은 서버 CacheService 5분 캐시(쓰기 성공 시 `bumpBoard_`로 지움), 사진은 `avatars` 배열에 한 번만(`av` 번호), 새 사진 120px·14KB. 근본 해결은 Cloudflare/Supabase 같은 진짜 서버로 옮기기(2단계).
- 글꼴(2026-12-04): Pretendard 하나(jsdelivr dynamic subset), 본문 14px·자간 -0.02em. 구글 글꼴 4종 없앰.
- 화면 원칙(2026-12-04, 민우 지적): 흔한 게시판 관례를 따름(로그인 칸, 글쓰기 버튼 위치), 정렬 어긋남 같은 'AI가 만든 티'를 확인하고 고침.

## 프로필 링크
- 여행자: `https://lokoikr.github.io/apply.html?utm_source=instagram&utm_medium=bio` (→ 게시판 가입 화면으로 이동)
- 현지인: `https://lokoikr.github.io/local.html?lang=ko&utm_source=instagram&utm_medium=bio` (→ 같음, 한국어)
- 바꿀 수 있으면 둘 다 `https://lokoikr.github.io/?utm_source=instagram&utm_medium=bio` 하나로 충분.

## 남은 일
- Umami 가입 후 Website ID → `assets/config.js`에 넣기.
- 구글 지도 API 키(민우: Google Cloud 결제 계정·Maps JavaScript API 사용 설정, 키를 lokoikr.github.io로 제한) → `assets/config.js` `GOOGLE_MAPS_KEY`.
- 민우 이메일로 실제 가입 → 글쓰기 → 다른 이메일로 참여 신청까지 실전 점검.
- 예전 시트 탭(여행자 신청 2줄: 11-23 '에이미', 12-03 'xxxxx' 테스트)은 새 구조로 안 옮김. 필요하면 직접 안내.
- GitHub에 남은 `board-v2` 브랜치는 지워도 됨(Claude 쪽에서 삭제가 막힘).
