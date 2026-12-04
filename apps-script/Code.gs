/**
 * LoKo.i 게시판 서버 (구글 시트 'LoKo.i 웹 신청'에 저장)
 *
 * 2026-12-03 개편: 긴 신청서 없앰.
 *  - 가입 = 아이디·비밀번호 + 이메일 본인 인증(메일 링크) + 프로필 사진(얼굴 아니어도 됨) + 필수 동의 3개 (2026-12-04 비밀번호 로그인).
 *  - 가입한 사람은 자유 형식 글을 씀: 제목·내용 + 날짜(시작~끝) + 여행인/현지인 + 지도에서 고른 지역(원).
 *  - 글 = 방. 댓글로 참여 의사 → 글쓴이가 '참여자로 추가' → 같은 방끼리 연락처가 보임(참여자는 언제든 나가기). LoKo.i는 연결 과정에 끼지 않음.
 *  - 2026-12-04 v16: 국가 필수(ISO 코드)·개인소개, 글에 만나는 시간·장소, 공개 참여자 목록, 대댓글(한 단계).
 *
 * 시트 탭: 회원 / 게시글 / 참여 신청 / 댓글  (예전 탭 '여행자 신청'·'현지인 등록'·'게시판 지원'·'게시판 댓글'은 더 이상 안 씀)
 * 배포: 배포 관리 › 새 버전 (웹 앱, 나로 실행, 모든 사용자). URL은 그대로.
 */

// 저장할 구글 시트 ID ('LoKo.i 웹 신청'). 시트에 붙인 스크립트라면 비워 둬도 됩니다.
var SHEET_ID = '1jZOIlaSQCYWU8hBX6WYtaPy2mx2bSvgXQ76F7TK8V9A';

function book_() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActive();
}

// 시트별 열 순서 (없는 열은 맨 뒤에 자동으로 추가됩니다)
var COLUMNS = {
  member: ['joined_at', 'status', 'username', 'email', 'token', 'nickname', 'avatar', 'contact', 'country', 'lang', 'manner_adj',
    'agree_privacy', 'agree_safety', 'agree_adult', 'agreed_at', 'last_seen',
    'verified_at', 'pw_salt', 'pw_hash', 'verify_code', 'reset_code', 'reset_at', 'bio', 'photo'],
  post: ['created_at', 'status', 'member_id', 'kind', 'cat', 'title', 'body', 'date_from', 'date_to', 'area', 'lat', 'lng', 'radius',
    'room_size', 'closed', 'plan_date', 'plan_time', 'plan_place', 'plan_note', 'lang', 'edited_at', 'views', 'meet_time', 'place',
    'title_ko', 'title_en', 'title_zh', 'body_ko', 'body_en', 'body_zh'],
  apply: ['applied_at', 'status', 'post_id', 'from_id', 'message', 'message_tr', 'decided_at'],
  comment: ['created_at', 'status', 'post_id', 'from_id', 'text', 'reports', 'reporters', 'text_ko', 'text_en', 'text_zh', 'parent_id']
};
var SHEET_NAMES = { member: '회원', post: '게시글', apply: '참여 신청', comment: '댓글' };

var BOARD_URL = 'https://lokoikr.github.io/board.html';
var BOARD_LANGS = { ko: 'ko', en: 'en', zh: 'zh-TW' };
var AVATAR_MAX = 30000;
var PHOTO_MAX = 45000;   // 크게 보기용 사진(360px). 시트 칸 한도 50,000자 안쪽
var POST_SHOWN = '보임';
var COMMENT_SHOWN = '보임';
var COMMENT_DAILY_MAX = 20;
var COMMENT_REPORT_HIDE = 2;
var POST_DAILY_MAX = 5;      // 하루에 새 글
var POST_OPEN_MAX = 5;       // 동시에 모집 중인 내 글
var POST_KEEP_DAYS = 30;     // 끝난 글도 이 기간까지는 목록에 (마감으로)
var CATS = ['meal', 'companion', 'sport', 'culture', 'family'];
var KINDS = ['traveler', 'local'];
// 지도에서 고를 수 있는 범위 (부산과 바로 옆)
var BUSAN_BOX = { minLat: 34.85, maxLat: 35.45, minLng: 128.70, maxLng: 129.40 };
// 부산 16개 구·군 중심 (가장 가까운 곳을 지역 이름으로 씀)
var DISTRICTS = [
  ['jung', 35.1064, 129.0323], ['seo', 35.0815, 129.0195], ['dong', 35.1293, 129.0454], ['yeongdo', 35.0790, 129.0679],
  ['busanjin', 35.1600, 129.0560], ['dongnae', 35.2049, 129.0838], ['nam', 35.1300, 129.0900], ['buk', 35.1972, 128.9903],
  ['haeundae', 35.1650, 129.1650], ['saha', 35.0900, 128.9748], ['geumjeong', 35.2430, 129.0922], ['gangseo', 35.1450, 128.9050],
  ['yeonje', 35.1762, 129.0799], ['suyeong', 35.1500, 129.1150], ['sasang', 35.1526, 128.9910], ['gijang', 35.2446, 129.2224]
];

var COMMENT_BLOCK = /\b(dating|girl ?friend|boy ?friend|sexy|hook ?up|one night|romance|massage|single (girls?|guys?|ladies))\b|여친|남친|애인|연애|섹시|원나잇|데이트|约会|女朋友|男朋友|约炮|一夜情/i;
var MEET_UNSAFE = /\b(hotel|hostel|motel|airbnb|my (place|home|house|room)|your (place|home|house|room)|bar|club|pub)\b|숙소|호텔|모텔|에어비앤비|게스트하우스|우리 ?집|너네 ?집|자택|술집|클럽|룸|酒店|旅館|民宿|我家|你家|酒吧|夜店/i;

/* ───────── 요청 받기 ───────── */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var fn = ACTIONS[data.action];
    if (!fn) return json_({ ok: false, error: 'unknown action' });
    var res = fn(data);
    if (res && res.ok && !/^board_(login|find_id|reset_request|resend|view)$/.test(data.action)) bumpBoard_();
    return json_(res);
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 게시판 목록(공개) / 관리 화면(관리자 키)
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.board) {
    // 로그인 안 한 목록은 5분 캐시(글·댓글·참여 등 무엇이든 바뀌면 바로 지움) → 시트를 안 읽어서 빠름
    if (!p.t) {
      var key = 'board:' + langKey_(p.lang), hit = cacheGet_(key);
      if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
      var txt = JSON.stringify(board_(p));
      cachePut_(key, txt, BOARD_CACHE_SEC);
      return ContentService.createTextOutput(txt).setMimeType(ContentService.MimeType.JSON);
    }
    return json_(board_(p));
  }
  if (p.photo) return ContentService.createTextOutput(photoGet_(p.photo)).setMimeType(ContentService.MimeType.JSON);
  if (!isAdmin_(p.key)) return json_({ ok: true, service: 'LoKo.i board' });
  return json_(adminData_());
}

var ACTIONS = {
  board_register: function (d) { return boardRegister_(d); },
  board_verify: function (d) { return boardVerify_(d); },
  board_login: function (d) { return boardLogin_(d); },
  board_resend: function (d) { return boardResend_(d); },
  board_find_id: function (d) { return boardFindId_(d); },
  board_reset_request: function (d) { return boardResetRequest_(d); },
  board_reset: function (d) { return boardReset_(d); },
  board_profile: function (d) { return boardProfile_(d); },
  board_post: function (d) { return boardPost_(d); },
  board_post_status: function (d) { return boardPostStatus_(d); },
  board_view: function (d) { return boardView_(d); },
  board_apply: function (d) { return boardApply_(d); },
  board_join_answer: function (d) { return boardJoinAnswer_(d); },
  board_add_member: function (d) { return boardAddMember_(d); },
  board_leave: function (d) { return boardLeave_(d); },
  board_plan: function (d) { return boardPlan_(d); },
  board_comment: function (d) { return boardComment_(d); },
  board_comment_hide: function (d) { return boardCommentHide_(d); },
  board_comment_report: function (d) { return boardCommentReport_(d); },
  board_comment_admin: function (d) { return boardCommentAdmin_(d); },
  admin_member: function (d) { return adminMember_(d); },
  admin_post: function (d) { return adminPost_(d); }
};

/* ───────── 시트 ───────── */
function rows_(type) {
  var sheet = getSheet_(type);
  var values = sheet.getDataRange().getDisplayValues();
  var head = values.shift() || [];
  // id는 시트의 줄 번호(P5 = 게시글 탭 5번째 줄). 빈 줄이 있어도 번호가 밀리지 않게 먼저 번호를 붙이고 거름
  return values.map(function (r, i) {
    var o = { id: type[0].toUpperCase() + (i + 2), _blank: r.join('') === '' };
    head.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  }).filter(function (o) { var b = o._blank; delete o._blank; return !b; });
}

function getSheet_(type) {
  var ss = book_();
  var sheet = ss.getSheetByName(SHEET_NAMES[type]);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAMES[type]);
    sheet.getRange(1, 1, 1, COLUMNS[type].length).setValues([COLUMNS[type]]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function headers_(sheet, need) {
  var headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
  (need || []).forEach(function (h) {
    if (headers.indexOf(h) === -1) { headers.push(h); sheet.getRange(1, headers.length).setValue(h).setFontWeight('bold'); }
  });
  return headers;
}
function safeCell_(v, maxLen) {
  v = String(v == null ? '' : v);
  if (/^[=+\-@]/.test(v)) v = "'" + v;   // 수식 주입 방지
  return v.slice(0, maxLen || 2000);
}

// 맨 아래에 한 줄 추가 (모든 칸 일반 텍스트). 새 줄의 id를 돌려줌
function appendRow_(type, row, maxLen) {
  var sheet = getSheet_(type);
  var headers = headers_(sheet, Object.keys(row));
  var r = sheet.getLastRow() + 1;
  var range = sheet.getRange(r, 1, 1, headers.length);
  range.setNumberFormat('@');
  range.setValues([headers.map(function (h) { return safeCell_(row[h], (maxLen && maxLen[h]) || 2000); })]);
  return type[0].toUpperCase() + r;
}

// id(P5 = 5번째 줄)의 칸 하나를 씀. 열이 없으면 맨 뒤에 추가
function setCell_(type, id, header, value, maxLen) {
  var sheet = getSheet_(type);
  var headers = headers_(sheet, [header]);
  var c = headers.indexOf(header) + 1;
  var r = parseInt(String(id).slice(1), 10);
  sheet.getRange(r, c).setNumberFormat('@').setValue(safeCell_(value, maxLen));
}

/* ───────── 캐시 (CacheService: 값 하나 100KB까지라 잘라서 저장) ───────── */
var BOARD_CACHE_SEC = 300;
function cacheGet_(key) {
  var c = CacheService.getScriptCache(), n = parseInt(c.get(key + ':n'), 10);
  if (!(n > 0)) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push(key + ':' + i);
  var got = c.getAll(keys), out = '';
  for (var j = 0; j < n; j++) { if (got[keys[j]] == null) return null; out += got[keys[j]]; }
  return out;
}
function cachePut_(key, text, sec) {
  var size = 25000, parts = {}, n = Math.ceil(text.length / size);   // 글자 25,000개 ≈ 최대 75KB(한글 3바이트)
  if (n > 40) return;                                                 // 너무 크면 캐시 안 함
  for (var i = 0; i < n; i++) parts[key + ':' + i] = text.slice(i * size, (i + 1) * size);
  var c = CacheService.getScriptCache(); c.putAll(parts, sec); c.put(key + ':n', String(n), sec);
}
function bumpBoard_() { CacheService.getScriptCache().removeAll(['board:ko:n', 'board:en:n', 'board:zh:n']); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// 설치 확인용: 편집기에서 한 번 실행하면 탭 4개와 관리자 키가 만들어짐
function setup() {
  Object.keys(SHEET_NAMES).forEach(getSheet_);
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_KEY')) props.setProperty('ADMIN_KEY', Utilities.getUuid());
  Logger.log('관리 화면 키: ' + props.getProperty('ADMIN_KEY'));
}

/* ───────── 공통 ───────── */
function newToken_() { return Utilities.getUuid().replace(/-/g, ''); }
function nowKst_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
function today_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function addDays_(ymd, n) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd); if (!m) return '';
  return new Date(Date.UTC(+m[1], m[2] - 1, +m[3] + n)).toISOString().slice(0, 10);
}
function isYmd_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && addDays_(s, 0) === s; }
function yes_(v) { return /^yes$/i.test(String(v || '').trim()); }
function isAdmin_(key) {
  var adminKey = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  return !!key && !!adminKey && key === adminKey;
}
function langKey_(l) { l = String(l || '').toLowerCase(); return BOARD_LANGS[l] ? l : 'en'; }

// 연락처로 보이는 것(이메일·전화·@아이디·링크·메신저 ID)을 지움. 날짜(2026-12-05)는 남김
function scrubContacts_(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[link removed]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[contact removed]')
    .replace(/(^|\s)@[\w.]{2,}/g, '$1[contact removed]')
    .replace(/\+?\(?\d(?:[\s().-]?\d){8,}/g, function (m) {
      return /^(19|20)\d{2}[-./ ]\d{1,2}[-./ ]\d{1,2}/.test(m) ? m : '[contact removed]';
    })
    .replace(/(^|[^a-z])(kakao(talk)?|line|whatsapp|wechat|telegram|ig|insta(gram)?|카톡|카카오톡?|라인)\s*(id\s*[:：]?|[:：])\s*[\w.-]{3,}/gi, '$1[contact removed]')
    .replace(/(카톡|카카오톡?|라인|위챗)\s*(아이디)?\s*[:：]?\s*[a-z0-9_.-]{3,}/gi, '[contact removed]')
    .trim();
}
// 여러 줄 글: 줄바꿈은 살리고 공백 정리 + 연락처 지움
function cleanText_(v, max) {
  var s = String(v || '').replace(/\r\n?/g, '\n').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
  return scrubContacts_(s).slice(0, max);
}
function oneLine_(v, max) { return scrubContacts_(String(v || '').replace(/\s+/g, ' ')).trim().slice(0, max); }

/* ───────── 회원 ─────────
 * 가입: 아이디·비밀번호·이메일·닉네임·프로필 사진·필수 동의 3개 → 인증 메일 → 링크를 누르면 이메일 인증 끝(대기 → 정상) + 로그인.
 * 로그인: 아이디(또는 이메일) + 비밀번호 → 토큰. 아이디 찾기(메일로 아이디), 비밀번호 찾기(메일로 재설정 링크, 1시간).
 * 비밀번호는 시트에 그대로 두지 않고 소금(salt) + SHA-256 1,000번 반복한 값만 저장.
 * 2026-12-03에 메일 링크만으로 가입한 회원(비밀번호 없음)은 '비밀번호 찾기'로 비밀번호를 만들면 됨.
 */
var NICK_WORDS = ['Seagull', 'Camellia', 'Wave', 'Gukbap', 'Milmyeon', 'Lighthouse', 'Ferry', 'Pine', 'Anchor', 'Sunset', 'Pebble', 'Gull', 'Harbor', 'Coral', 'Tide', 'Ssiat'];
function cleanNick_(v) {
  var n = scrubContacts_(String(v || '').replace(/\s+/g, ' ')).replace(/\[(contact|link) removed\]/g, '').trim().slice(0, 16);
  return n.length >= 2 && !COMMENT_BLOCK.test(n) ? n : '';
}
function nick_(m) {
  var n = cleanNick_(m.nickname);
  if (n) return n;
  var key = String(m.id || '') + String(m.joined_at || ''), h = 0;
  for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return NICK_WORDS[h % NICK_WORDS.length] + ' ' + ('0' + (h % 97 + 2)).slice(-2);
}
function avatarOf_(m) {
  var a = String(m.avatar || '');
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(a) && a.length <= AVATAR_MAX ? a : '';
}
function photoOf_(m) {
  var a = String(m.photo || '');
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(a) && a.length <= PHOTO_MAX ? a : '';
}
// 프로필 카드용 큰 사진: 목록엔 작은 사진만 싣고, 누를 때 ?photo=M5 로 따로 받음(6시간 캐시)
function photoGet_(id) {
  var key = 'photo:' + String(id || '').replace(/[^A-Z0-9]/g, ''), hit = cacheGet_(key);
  if (hit) return hit;
  var m = rows_('member').filter(function (x) { return x.id === id; })[0];
  var out = JSON.stringify(m && !isBlocked_(m) && isComplete_(m) && photoOf_(m) ? { ok: true, photo: photoOf_(m) } : { ok: false });
  cachePut_(key, out, 21600);
  return out;
}
function isBlocked_(m) { return /정지|탈퇴/.test(String(m.status || '')); }
function isVerified_(m) { return !m.pw_hash || !!m.verified_at; }       // 비밀번호로 가입했으면 메일 인증까지 끝나야 함
function isComplete_(m) { return isVerified_(m) && !!avatarOf_(m) && yes_(m.agree_privacy) && yes_(m.agree_safety) && yes_(m.agree_adult); }
function meOf_(token, members) {
  if (!token || String(token).length < 20) return null;
  return members.filter(function (m) { return m.token === token && !isBlocked_(m) && isVerified_(m); })[0] || null;
}
function who_(m, mx) {
  if (!m) return { nick: '?', manner: 50 };
  var w = { nick: nick_(m), manner: manner_(m, mx) };
  if (avatarOf_(m)) w.avatar = avatarOf_(m);
  if (photoOf_(m)) w.pid = m.id;
  if (m.country) w.country = String(m.country).slice(0, 40);
  if (m.bio) w.bio = String(m.bio).slice(0, 200);
  return w;
}

// 국가: ISO 2글자 코드(kr, tw, us…)만 받음. 화면에서 보는 사람 언어로 이름을 보여 줌
function countryOf_(v) { v = String(v || '').trim().toLowerCase(); return /^[a-z]{2}$/.test(v) ? v : ''; }
// 개인소개: 200자, 연락처 지움, 데이트 표현 막음 → { v } 또는 { error }
function cleanBio_(v) {
  var b = cleanText_(v, 200);
  return COMMENT_BLOCK.test(b) ? { error: 'bad_bio' } : { v: b };
}
function normEmail_(v) { return String(v || '').trim().toLowerCase(); }
function isEmail_(e) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(e) && e.length <= 120; }
function normId_(v) { return String(v || '').trim().toLowerCase(); }
function isId_(u) { return /^[a-z][a-z0-9_]{3,15}$/.test(u); }
function pwOk_(pw, id) { pw = String(pw || ''); return pw.length >= 8 && pw.length <= 64 && /[a-zA-Z]/.test(pw) && /\d/.test(pw) && pw.toLowerCase() !== String(id || '').toLowerCase(); }
function hashPw_(pw, salt) {
  var h = salt + ':' + pw;
  for (var i = 0; i < 1000; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  return h;
}
function liveMembers_(members) { return members.filter(function (m) { return !/탈퇴/.test(m.status || ''); }); }
function byLogin_(id, members) {
  var k = normId_(id);
  if (!k) return null;
  return liveMembers_(members).filter(function (m) { return normId_(m.username) === k || (k.indexOf('@') > 0 && normEmail_(m.email) === k); }).pop() || null;
}
// 같은 키 1시간(또는 sec) n번까지
function limit_(key, n, sec) {
  var cache = CacheService.getScriptCache(), v = parseInt(cache.get(key), 10) || 0;
  if (v >= n) return false;
  cache.put(key, String(v + 1), sec || 3600); return true;
}
function mailOk_(email) { return limit_('mail:' + email, 3) && limit_('mail:all', 80); }

var MAIL_TEXT = {
  ko: { sign: 'LoKo.i · @lokoi.kr', ignore: '요청하지 않았다면 이 메일은 무시해 주세요.',
    verifyS: 'LoKo.i 이메일 인증', verifyH: '가입해 주셔서 고마워요! 아래 링크를 누르면 이메일 인증이 끝나고 바로 로그인돼요.',
    findS: 'LoKo.i 아이디 안내', findH: '이 이메일로 가입한 아이디예요:',
    resetS: 'LoKo.i 비밀번호 재설정', resetH: '아래 링크를 눌러 새 비밀번호를 정해 주세요. 링크는 1시간 동안만 쓸 수 있어요.' },
  en: { sign: 'LoKo.i · @lokoi.kr', ignore: 'If you didn’t ask for this, just ignore this email.',
    verifyS: 'Confirm your LoKo.i email', verifyH: 'Thanks for signing up! Tap the link below to confirm your email. You’ll be logged in right away.',
    findS: 'Your LoKo.i ID', findH: 'The ID registered with this email:',
    resetS: 'Reset your LoKo.i password', resetH: 'Tap the link below to set a new password. The link works for 1 hour.' },
  zh: { sign: 'LoKo.i · @lokoi.kr', ignore: '如果不是你要求的，請忽略這封信。',
    verifyS: 'LoKo.i 電子郵件驗證', verifyH: '謝謝你註冊！點下面的連結完成電子郵件驗證，會直接登入。',
    findS: 'LoKo.i 帳號通知', findH: '用這個電子郵件註冊的帳號：',
    resetS: 'LoKo.i 重設密碼', resetH: '點下面的連結設定新密碼。連結 1 小時內有效。' }
};
function sendMail_(email, lang, subjectKey, headKey, extraHtml) {
  var L = MAIL_TEXT[langKey_(lang)];
  MailApp.sendEmail({ to: email, name: 'LoKo.i', subject: L[subjectKey],
    htmlBody: '<p>' + L[headKey] + '</p>' + extraHtml + '<p style="color:#666;font-size:13px">' + L.ignore + '</p><p>' + L.sign + '</p>' });
}
function link_(q) { var u = BOARD_URL + '?' + q; return '<p><a href="' + u + '">' + u + '</a></p>'; }

// 회원가입
function boardRegister_(data) {
  var id = normId_(data.username), email = normEmail_(data.email), pw = String(data.password || '');
  if (!isId_(id)) return { ok: false, error: 'bad_id' };
  if (!pwOk_(pw, id)) return { ok: false, error: 'bad_pw' };
  if (!isEmail_(email)) return { ok: false, error: 'bad_email' };
  var raw = String(data.nickname || '').trim(), nick = cleanNick_(raw);
  if (raw && !nick) return { ok: false, error: 'bad_nick' };
  if (!avatarOf_({ avatar: data.avatar })) return { ok: false, error: 'need_photo' };
  var country = countryOf_(data.country);
  if (!country) return { ok: false, error: 'need_country' };
  var bio = cleanBio_(data.bio);
  if (bio.error) return { ok: false, error: bio.error };
  if (!(data.agree_privacy && data.agree_safety && data.agree_adult)) return { ok: false, error: 'need_agree' };
  var members = liveMembers_(rows_('member'));
  if (members.some(function (m) { return normId_(m.username) === id; })) return { ok: false, error: 'id_taken' };
  var same = members.filter(function (m) { return normEmail_(m.email) === email; }).pop();
  // 메일 인증을 안 끝낸 예전 가입 시도(대기)는 덮어씀, 이미 쓰는 이메일은 막음
  if (same && (same.username || same.verified_at || isComplete_(same))) return { ok: false, error: 'email_taken' };
  if (!limit_('reg:all', 60) || !mailOk_(email)) return { ok: false, error: 'too_many' };
  var salt = newToken_(), code = newToken_(), lang = langKey_(data.lang);
  var row = { status: '대기', email: email, username: id, pw_salt: salt, pw_hash: hashPw_(pw, salt), verify_code: code,
    nickname: nick, avatar: data.avatar, photo: photoOf_({ photo: data.photo }), contact: String(data.contact || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    country: country, bio: bio.v, lang: lang,
    agree_privacy: 'Yes', agree_safety: 'Yes', agree_adult: 'Yes', agreed_at: nowKst_() };
  if (same) Object.keys(row).forEach(function (h) { setCell_('member', same.id, h, row[h], h === 'avatar' ? AVATAR_MAX : h === 'photo' ? PHOTO_MAX : 2000); });
  else { row.joined_at = nowKst_(); row.token = newToken_(); appendRow_('member', row, { avatar: AVATAR_MAX, photo: PHOTO_MAX }); }
  sendMail_(email, lang, 'verifyS', 'verifyH', link_('verify=' + code));
  return { ok: true, sent: true };
}
// 메일 인증 링크
function boardVerify_(data) {
  var code = String(data.code || '');
  if (code.length < 20) return { ok: false, error: 'bad_code' };
  var m = rows_('member').filter(function (x) { return x.verify_code === code; })[0];
  if (!m || isBlocked_(m)) return { ok: false, error: 'bad_code' };
  var token = m.token || newToken_();
  setCell_('member', m.id, 'verified_at', nowKst_()); setCell_('member', m.id, 'verify_code', '');
  if (!m.token) setCell_('member', m.id, 'token', token);
  if (m.status === '대기') setCell_('member', m.id, 'status', '정상');
  return { ok: true, token: token };
}
// 로그인: 아이디(또는 이메일) + 비밀번호. 같은 아이디 15분 5번까지 틀릴 수 있음
function boardLogin_(data) {
  var id = normId_(data.id), pw = String(data.password || '');
  if (!id || !pw) return { ok: false, error: 'wrong' };
  var key = 'pwfail:' + id, cache = CacheService.getScriptCache();
  if ((parseInt(cache.get(key), 10) || 0) >= 5) return { ok: false, error: 'locked' };
  var m = byLogin_(id, rows_('member'));
  if (!m || !m.pw_hash || hashPw_(pw, m.pw_salt) !== m.pw_hash) {
    cache.put(key, String((parseInt(cache.get(key), 10) || 0) + 1), 900);
    return { ok: false, error: m && !m.pw_hash ? 'no_pw' : 'wrong' };
  }
  if (isBlocked_(m)) return { ok: false, error: 'blocked' };
  if (!m.verified_at) return { ok: false, error: 'not_verified' };
  var token = m.token;
  if (!token) { token = newToken_(); setCell_('member', m.id, 'token', token); }
  cache.put(key, '0', 1);
  return { ok: true, token: token };
}
// 인증 메일 다시 보내기
function boardResend_(data) {
  var m = byLogin_(data.id, rows_('member')), done = { ok: true, sent: true };
  if (!m || m.verified_at || !m.pw_hash || isBlocked_(m)) return done;
  if (!mailOk_(normEmail_(m.email))) return { ok: false, error: 'too_many' };
  var code = m.verify_code || newToken_(); if (!m.verify_code) setCell_('member', m.id, 'verify_code', code);
  sendMail_(normEmail_(m.email), data.lang || m.lang, 'verifyS', 'verifyH', link_('verify=' + code));
  return done;
}
// 아이디 찾기: 이메일로 아이디를 보내 줌 (등록 여부는 안 알려 줌)
function boardFindId_(data) {
  var email = normEmail_(data.email), done = { ok: true, sent: true };
  if (!isEmail_(email)) return { ok: false, error: 'bad_email' };
  var ids = liveMembers_(rows_('member')).filter(function (m) { return normEmail_(m.email) === email && m.username && !isBlocked_(m); }).map(function (m) { return m.username; });
  if (!ids.length) return done;
  if (!mailOk_(email)) return { ok: false, error: 'too_many' };
  sendMail_(email, data.lang, 'findS', 'findH', '<p style="font-size:20px"><b>' + ids.join(', ') + '</b></p>' + link_('post=login'));
  return done;
}
// 비밀번호 찾기: 재설정 링크(1시간)
function boardResetRequest_(data) {
  var m = byLogin_(data.id, rows_('member')), done = { ok: true, sent: true };
  if (!m || isBlocked_(m) || !isEmail_(normEmail_(m.email))) return done;
  if (!mailOk_(normEmail_(m.email))) return { ok: false, error: 'too_many' };
  var code = newToken_();
  setCell_('member', m.id, 'reset_code', code); setCell_('member', m.id, 'reset_at', String(Date.now()));
  sendMail_(normEmail_(m.email), data.lang || m.lang, 'resetS', 'resetH', (m.username ? '<p>ID: <b>' + m.username + '</b></p>' : '') + link_('reset=' + code));
  return done;
}
// 새 비밀번호 정하기 → 다른 기기 로그인은 풀림(토큰 바꿈). 메일로 온 링크라 이메일 인증도 같이 끝
function boardReset_(data) {
  var code = String(data.code || '');
  var m = code.length >= 20 ? rows_('member').filter(function (x) { return x.reset_code === code; })[0] : null;
  if (!m || isBlocked_(m) || Date.now() - (parseInt(m.reset_at, 10) || 0) > 3600e3) return { ok: false, error: 'bad_code' };
  var id = normId_(data.username || m.username);
  if (!m.username) {                                   // 예전(비밀번호 없는) 회원은 여기서 아이디도 정함
    if (!isId_(id)) return { ok: false, error: 'bad_id' };
    if (liveMembers_(rows_('member')).some(function (x) { return x.id !== m.id && normId_(x.username) === id; })) return { ok: false, error: 'id_taken' };
    setCell_('member', m.id, 'username', id);
  }
  if (!pwOk_(data.password, id)) return { ok: false, error: 'bad_pw' };
  var salt = newToken_(), token = newToken_();
  setCell_('member', m.id, 'pw_salt', salt); setCell_('member', m.id, 'pw_hash', hashPw_(String(data.password), salt));
  setCell_('member', m.id, 'token', token); setCell_('member', m.id, 'reset_code', '');
  if (!m.verified_at) setCell_('member', m.id, 'verified_at', nowKst_());
  if (m.status === '대기' && isComplete_({ avatar: m.avatar, agree_privacy: m.agree_privacy, agree_safety: m.agree_safety, agree_adult: m.agree_adult })) setCell_('member', m.id, 'status', '정상');
  return { ok: true, token: token };
}

// 내 프로필: 닉네임·사진(필수)·연락처(같은 방만)·국가, 처음엔 필수 동의 3개
function boardProfile_(data) {
  var me = meOf_(data.token, rows_('member'));
  if (!me) return { ok: false, error: 'invalid' };
  var next = {};
  if (data.nickname != null) {
    var raw = String(data.nickname).trim(), n = cleanNick_(raw);
    if (raw && !n) return { ok: false, error: 'bad_nick' };
    next.nickname = n;
  }
  if (data.avatar) {
    if (!avatarOf_({ avatar: data.avatar })) return { ok: false, error: 'bad_photo' };
    next.avatar = data.avatar;
    next.photo = photoOf_({ photo: data.photo });          // 사진을 바꾸면 큰 사진도 같이 바꿈(없으면 비움)
  } else if (data.remove_avatar) return { ok: false, error: 'need_photo' };
  if (data.contact != null) next.contact = String(data.contact).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (data.country != null) {
    if (!countryOf_(data.country)) return { ok: false, error: 'need_country' };
    next.country = countryOf_(data.country);
  }
  if (data.bio != null) {
    var bio = cleanBio_(data.bio);
    if (bio.error) return { ok: false, error: bio.error };
    next.bio = bio.v;
  }
  if (data.lang) next.lang = langKey_(data.lang);
  if (data.password_new) {
    if (me.pw_hash && hashPw_(String(data.password_old || ''), me.pw_salt) !== me.pw_hash) return { ok: false, error: 'wrong_pw' };
    if (!pwOk_(data.password_new, me.username)) return { ok: false, error: 'bad_pw' };
    next.pw_salt = newToken_(); next.pw_hash = hashPw_(String(data.password_new), next.pw_salt);
  }
  var wasComplete = isComplete_(me);
  if (!wasComplete) {
    if (!(data.agree_privacy && data.agree_safety && data.agree_adult)) return { ok: false, error: 'need_agree' };
    if (!avatarOf_({ avatar: next.avatar || me.avatar })) return { ok: false, error: 'need_photo' };
    if (!countryOf_(next.country || me.country)) return { ok: false, error: 'need_country' };
    next.agree_privacy = 'Yes'; next.agree_safety = 'Yes'; next.agree_adult = 'Yes'; next.agreed_at = nowKst_();
    next.status = '정상';
  }
  Object.keys(next).forEach(function (h) { setCell_('member', me.id, h, next[h], h === 'avatar' ? AVATAR_MAX : h === 'photo' ? PHOTO_MAX : 2000); });
  if (next.avatar != null) CacheService.getScriptCache().remove('photo:' + me.id + ':n');
  return { ok: true, complete: true };
}

/* ───────── 매너 하트 ─────────
 * 50에서 시작. 같이 만난 방 1개(참여 확정 + 모임 날짜가 지남) +3, 받은 신고 1건 −1, 신고로 숨겨진 댓글 −2, 관리자 조정(manner_adj). 0~99.
 */
function mannerCtx_(x) {
  if (x && x._ctx) return x;
  x = x || {};
  var c = { _ctx: true, done: {}, reports: {}, hidden: {} }, posts = {}, today = x.today || today_();
  (x.posts || []).forEach(function (p) { posts[p.id] = p; });
  (x.apply || []).forEach(function (a) {
    var p = posts[a.post_id];
    if (!p || a.status !== '참여') return;
    var day = p.plan_date || p.date_to || '';
    if (day && day < today) { c.done[a.from_id] = (c.done[a.from_id] || 0) + 1; c.done[p.member_id] = (c.done[p.member_id] || 0) + 1; }
  });
  (x.comments || []).forEach(function (m) {
    c.reports[m.from_id] = (c.reports[m.from_id] || 0) + (parseInt(m.reports, 10) || 0);
    if (/숨김\(신고\)/.test(m.status || '')) c.hidden[m.from_id] = (c.hidden[m.from_id] || 0) + 1;
  });
  return c;
}
function manner_(m, ctx) {
  ctx = ctx || mannerCtx_();
  var id = m.id, v = 50 + (parseFloat(m.manner_adj) || 0) + 3 * (ctx.done[id] || 0) - (ctx.reports[id] || 0) - 2 * (ctx.hidden[id] || 0);
  return Math.max(0, Math.min(99, Math.round(v)));
}

/* ───────── 글 ───────── */
function districtOf_(lat, lng) {
  var best = '', d0 = Infinity;
  DISTRICTS.forEach(function (d) { var x = (d[1] - lat), y = (d[2] - lng) * 0.82, dd = x * x + y * y; if (dd < d0) { d0 = dd; best = d[0]; } });
  return best;
}
// 보낸 글 내용 검사 → { row } 또는 { error }
function cleanPost_(data, today) {
  var kind = KINDS.indexOf(data.kind) !== -1 ? data.kind : '';
  if (!kind) return { error: 'bad_kind' };
  var title = oneLine_(data.title, 60), body = cleanText_(data.body, 2000);
  if (title.replace(/\[(contact|link) removed\]/g, '').trim().length < 2) return { error: 'bad_title' };
  if (body.replace(/\[(contact|link) removed\]/g, '').trim().length < 5) return { error: 'bad_body' };
  if (COMMENT_BLOCK.test(title + ' ' + body)) return { error: 'blocked' };
  var from = String(data.date_from || ''), to = String(data.date_to || from);
  if (!isYmd_(from) || !isYmd_(to) || to < from || to < today || from > addDays_(today, 365) || to > addDays_(from, 60)) return { error: 'bad_dates' };
  var lat = parseFloat(data.lat), lng = parseFloat(data.lng);
  if (!(lat >= BUSAN_BOX.minLat && lat <= BUSAN_BOX.maxLat && lng >= BUSAN_BOX.minLng && lng <= BUSAN_BOX.maxLng)) return { error: 'bad_area' };
  var radius = Math.max(200, Math.min(15000, Math.round(parseFloat(data.radius) || 1500)));
  var size = parseInt(data.room_size, 10); if (!(size >= 2 && size <= 12)) size = 4;
  // 만나는 시간(선택): 07:00~21:00 (22시 전 종료). 장소(선택): 공개 장소만
  var time = String(data.meet_time || '');
  if (time && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || time < '07:00' || time > '21:00')) return { error: 'bad_time' };
  var place = oneLine_(data.place, 40).replace(/\[(contact|link) removed\]/g, '').trim();
  if (MEET_UNSAFE.test(place)) return { error: 'unsafe' };
  if (COMMENT_BLOCK.test(place)) return { error: 'blocked' };
  return { row: {
    kind: kind, cat: CATS.indexOf(data.cat) !== -1 ? data.cat : 'companion', title: title, body: body,
    date_from: from, date_to: to, area: districtOf_(lat, lng), lat: lat.toFixed(5), lng: lng.toFixed(5), radius: String(radius),
    room_size: String(size), meet_time: time, place: place, lang: langKey_(data.lang)
  } };
}
function membersOf_(postId, applies) { return applies.filter(function (a) { return a.post_id === postId && a.status === '참여'; }); }
function seatsOf_(p, applies) {
  var filled = 1 + membersOf_(p.id, applies).length, cap = parseInt(p.room_size, 10);
  if (!(cap >= 2 && cap <= 12)) cap = 4;
  return { filled: filled, cap: Math.max(cap, filled) };
}
function isOpen_(p, applies, today) {
  var s = seatsOf_(p, applies);
  return !yes_(p.closed) && s.filled < s.cap && String(p.date_to || '') >= today;
}
// 목록에 보일 글: 보임 상태 + 글쓴이가 정상 회원 + 끝난 지 30일 안
function visiblePosts_(posts, byM, today) {
  var keep = addDays_(today, -POST_KEEP_DAYS);
  return posts.filter(function (p) {
    var m = byM[p.member_id];
    return String(p.status || '').trim() === POST_SHOWN && m && !isBlocked_(m) && isComplete_(m) && String(p.date_to || '') >= keep;
  });
}

function boardPost_(data) {
  var members = rows_('member'), me = meOf_(data.token, members);
  if (!me) return { ok: false, error: 'invalid' };
  if (!isComplete_(me)) return { ok: false, error: 'need_setup' };
  var today = today_(), c = cleanPost_(data, today);
  if (c.error) return { ok: false, error: c.error };
  var posts = rows_('post'), applies = rows_('apply');
  if (data.id) {
    var p = posts.filter(function (x) { return x.id === data.id && x.member_id === me.id && !/삭제/.test(x.status || ''); })[0];
    if (!p) return { ok: false, error: 'invalid' };
    if (parseInt(c.row.room_size, 10) < seatsOf_(p, applies).filled) return { ok: false, error: 'bad_size' };
    if (c.row.title === p.title) delete c.row.title;
    if (c.row.body === p.body) delete c.row.body;
    Object.keys(c.row).forEach(function (h) { if (String(p[h]) !== String(c.row[h])) setCell_('post', p.id, h, c.row[h]); });
    if (c.row.title) ['title_ko', 'title_en', 'title_zh'].forEach(function (h) { setCell_('post', p.id, h, ''); });
    if (c.row.body) ['body_ko', 'body_en', 'body_zh'].forEach(function (h) { setCell_('post', p.id, h, ''); });
    setCell_('post', p.id, 'edited_at', nowKst_());
    return { ok: true, id: p.id };
  }
  var mine = posts.filter(function (x) { return x.member_id === me.id; });
  if (mine.filter(function (x) { return String(x.created_at || '').slice(0, 10) === today; }).length >= POST_DAILY_MAX) return { ok: false, error: 'limit' };
  if (mine.filter(function (x) { return x.status === POST_SHOWN && isOpen_(x, applies, today); }).length >= POST_OPEN_MAX) return { ok: false, error: 'too_many_posts' };
  c.row.created_at = nowKst_(); c.row.status = POST_SHOWN; c.row.member_id = me.id;
  return { ok: true, id: appendRow_('post', c.row) };
}

// 조회수: 글쓴이 본인은 빼고, 같은 사람(회원 id 또는 기기 id)은 6시간에 한 번만 셈
function boardView_(data) {
  var p = postRow_(data.post_id);
  if (!p || String(p.status || '').trim() !== POST_SHOWN) return { ok: false, error: 'invalid' };
  var me = data.token ? meOf_(data.token, rows_('member')) : null;
  if (me && me.id === p.member_id) return { ok: true, own: true };
  var vid = String(data.vid || '').replace(/[^\w-]/g, '').slice(0, 40);
  if (!me && vid.length < 8) return { ok: false, error: 'invalid' };
  var who = me ? 'm' + me.id : 'v' + vid;
  if (!limit_('view:' + p.id + ':' + who, 1, 21600)) return { ok: true, dup: true };
  var n = (parseInt(p.views, 10) || 0) + 1;
  setCell_('post', p.id, 'views', String(n));
  // 목록 캐시는 조회 때문에는 1분에 한 번만 지움(조회마다 지우면 목록이 계속 느려짐)
  if (limit_('viewbump', 1, 60)) bumpBoard_();
  return { ok: true, views: n };
}

// 내 글: 마감(close) / 다시 모집(reopen) / 내리기(hide) / 올리기(show) / 지우기(delete)
function boardPostStatus_(data) {
  var me = meOf_(data.token, rows_('member'));
  if (!me) return { ok: false, error: 'invalid' };
  var p = rows_('post').filter(function (x) { return x.id === data.id && x.member_id === me.id && !/삭제|관리자/.test(x.status || ''); })[0];
  if (!p) return { ok: false, error: 'invalid' };
  var op = data.op;
  if (op === 'close' || op === 'reopen') setCell_('post', p.id, 'closed', op === 'close' ? 'Yes' : '');
  else if (op === 'hide' || op === 'show') setCell_('post', p.id, 'status', op === 'hide' ? '내림' : POST_SHOWN);
  else if (op === 'delete') setCell_('post', p.id, 'status', '삭제(본인)');
  else return { ok: false, error: 'invalid' };
  return { ok: true };
}

/* ───────── 게시판 읽기 ───────── */
function translate_(type, row, col, src, lang) {
  if (!src) return '';
  var cached = row[col];
  if (!cached) {
    try { cached = LanguageApp.translate(src, '', BOARD_LANGS[lang]); setCell_(type, row.id, col, cached); } catch (err) { cached = ''; }
  }
  return cached || src;
}

function board_(params) {
  var lang = langKey_(params.lang), today = today_();
  var members = rows_('member'), posts = rows_('post'), applies = rows_('apply'), comments = rows_('comment');
  var byM = {}; members.forEach(function (m) { byM[m.id] = m; });
  var mx = mannerCtx_({ posts: posts, apply: applies, comments: comments, today: today });
  var me = params.t ? meOf_(params.t, members) : null;
  var shown = visiblePosts_(posts, byM, today);
  // 내가 내린 글은 나한테만 보임
  if (me) posts.forEach(function (p) { if (p.member_id === me.id && p.status === '내림' && shown.indexOf(p) === -1) shown.push(p); });
  var out = { ok: true, lang: lang, members_n: members.filter(function (m) { return isComplete_(m) && !isBlocked_(m); }).length, posts: shown.map(function (p) { return postOut_(p, byM, applies, mx, lang, today); })
    .sort(function (a, b) { return a.created < b.created ? 1 : a.created > b.created ? -1 : 0; }) };
  var ownerOf = {}; shown.forEach(function (p) { ownerOf[p.id] = p.member_id; });
  attachComments_(out.posts, comments, byM, lang, me, mx, ownerOf, applies);
  if (params.t && !me) out.bad_token = true;
  if (me) {
    var st = {}; applies.forEach(function (a) { if (a.from_id === me.id) st[a.post_id] = a.status; });
    out.me = { id: me.id, username: me.username || '', has_pw: !!me.pw_hash, nick: nick_(me), nickname: cleanNick_(me.nickname), avatar: avatarOf_(me), contact: me.contact || '', country: me.country || '', bio: me.bio || '',
      manner: manner_(me, mx), complete: isComplete_(me), status: st };
    var cc = {}, mineIds = [], pending = 0, newC = 0;
    out.posts.forEach(function (p) {
      var row = posts.filter(function (x) { return x.id === p.id; })[0];
      attachRoom_(p, row, me, applies, byM, mx);
      cc[p.id] = canComment_(me, p, applies) || 'ok';
      if (p.mine) { mineIds.push(p.id); pending += (p.requests || []).length; newC += p.comments.filter(function (c) { return !c.author; }).length; }
    });
    out.me.cc = cc; out.me.posts = mineIds; out.me.pending = pending; out.me.new_comments = newC;
  }
  packAvatars_(out);
  return out;
}

// 같은 사진을 글·댓글마다 되풀이해 보내지 않게: out.avatars 에 한 번씩만 넣고 사람에겐 번호(av)만
function packAvatars_(out) {
  var list = [], idx = {};
  function fix(w) {
    if (!w || !w.avatar) return;
    if (!(w.avatar in idx)) { idx[w.avatar] = list.length; list.push(w.avatar); }
    w.av = idx[w.avatar]; delete w.avatar;
  }
  out.posts.forEach(function (p) {
    fix(p.author);
    (p.comments || []).forEach(function (c) { fix(c.who); });
    (p.requests || []).forEach(function (r) { fix(r.who); });
    (p.members || []).forEach(function (m) { fix(m.who); });
    (p.people || []).forEach(function (m) { fix(m.who); });
  });
  out.avatars = list;
}

function postOut_(p, byM, applies, mx, lang, today) {
  var seats = seatsOf_(p, applies);
  var o = { id: p.id, kind: p.kind, cat: p.cat || 'companion', created: p.created_at || '', posted: String(p.created_at || '').slice(0, 10),
    date_from: p.date_from, date_to: p.date_to, area: p.area, lat: parseFloat(p.lat), lng: parseFloat(p.lng), radius: parseInt(p.radius, 10) || 1500,
    views: parseInt(p.views, 10) || 0, title_src: p.title, body_src: p.body, title: translate_('post', p, 'title_' + lang, p.title, lang), body: translate_('post', p, 'body_' + lang, p.body, lang),
    author: who_(byM[p.member_id], mx), seats: seats };
  if (p.meet_time) o.time = p.meet_time;
  if (p.place) o.place = p.place;
  // 참여자(공개): 사진·닉네임·매너만. 연락처는 같은 방(attachRoom_)에서만
  o.people = membersOf_(p.id, applies).map(function (a) { return { who: who_(byM[a.from_id], mx) }; });
  if (p.edited_at) o.edited = p.edited_at;
  if (!isOpen_(p, applies, today)) o.closed = true;
  if (yes_(p.closed)) o.closed_manual = true;
  if (seats.filled >= seats.cap) o.full = true;
  if (p.status === '내림') o.hidden = true;
  return o;
}

// 내가 글쓴이거나 참여자인 방에만: 참여자 목록(연락처 포함)·모임 약속. 글쓴이에겐 참여 신청 목록
function attachRoom_(p, row, me, applies, byM, mx) {
  if (!row) return;
  var mem = membersOf_(p.id, applies), isOwner = row.member_id === me.id;
  var isMember = mem.some(function (a) { return a.from_id === me.id; });
  if (isOwner) {
    p.mine = true;
    p.requests = applies.filter(function (a) { return a.post_id === p.id && a.status === '신청'; }).map(function (a) {
      return { id: a.id, at: a.applied_at, who: who_(byM[a.from_id], mx), message: a.message_tr || a.message || '' };
    });
  }
  if (!isOwner && !isMember) return;
  var owner = byM[row.member_id] || {};
  p.members = [{ owner: true, mine: isOwner, who: who_(owner, mx), contact: owner.contact || '' }].concat(mem.map(function (a) {
    var r = byM[a.from_id] || {};
    return { id: a.id, mine: a.from_id === me.id, who: who_(r, mx), contact: r.contact || '' };
  }));
  if (row.plan_date || row.plan_place) p.plan = { date: row.plan_date || '', time: row.plan_time || '', place: row.plan_place || '', note: row.plan_note || '' };
}

/* ───────── 참여 신청·방 ───────── */
function postRow_(id) { return rows_('post').filter(function (x) { return x.id === id; })[0]; }

function boardApply_(data) {
  var members = rows_('member'), me = meOf_(data.token, members);
  if (!me) return { ok: false, error: 'invalid' };
  if (!isComplete_(me)) return { ok: false, error: 'need_setup' };
  var today = today_(), applies = rows_('apply'), p = postRow_(data.post_id);
  var byM = {}; members.forEach(function (m) { byM[m.id] = m; });
  if (!p || visiblePosts_([p], byM, today).length === 0) return { ok: false, error: 'closed' };
  if (p.member_id === me.id) return { ok: false, error: 'own' };
  var last = applies.filter(function (a) { return a.from_id === me.id && a.post_id === p.id; }).pop();
  var ls = last ? last.status : '';
  if (ls === '신청' || ls === '참여') return { ok: true, dup: true };
  if (ls === '거절' || ls === '내보냄') return { ok: false, error: 'declined' };
  if (!isOpen_(p, applies, today)) return { ok: false, error: seatsOf_(p, applies).filled >= seatsOf_(p, applies).cap ? 'full' : 'closed' };
  var msg = oneLine_(data.message, 500);
  if (COMMENT_BLOCK.test(msg)) return { ok: false, error: 'blocked' };
  var owner = byM[p.member_id] || {}, tr = '';
  if (msg) { try { tr = LanguageApp.translate(msg, '', BOARD_LANGS[langKey_(owner.lang || p.lang)]); } catch (err) {} }
  appendRow_('apply', { applied_at: nowKst_(), status: '신청', post_id: p.id, from_id: me.id, message: msg, message_tr: tr === msg ? '' : tr });
  return { ok: true };
}

// 글쓴이: 참여 신청 수락·거절, 참여자 내보내기
function boardJoinAnswer_(data) {
  var me = meOf_(data.token, rows_('member'));
  if (!me) return { ok: false, error: 'invalid' };
  var applies = rows_('apply'), a = applies.filter(function (x) { return x.id === data.apply_id; })[0];
  var p = a && postRow_(a.post_id);
  if (!a || !p || p.member_id !== me.id) return { ok: false, error: 'invalid' };
  var ans = data.answer;
  function set(s) { setCell_('apply', a.id, 'status', s); setCell_('apply', a.id, 'decided_at', nowKst_()); return { ok: true }; }
  if (ans === 'remove') return a.status === '참여' ? set('내보냄') : { ok: false, error: 'invalid' };
  if (a.status !== '신청') return { ok: false, error: 'invalid' };
  if (ans === 'decline') return set('거절');
  if (ans !== 'accept') return { ok: false, error: 'invalid' };
  var s = seatsOf_(p, applies);
  if (s.filled >= s.cap) return { ok: false, error: 'full' };
  return set('참여');
}

// 글쓴이: 댓글로 참여 의사를 밝힌 사람을 참여자로 끌어옴 (선택은 글쓴이만). 끌려온 사람은 언제든 '나가기' 가능
function boardAddMember_(data) {
  var members = rows_('member'), me = meOf_(data.token, members);
  if (!me) return { ok: false, error: 'invalid' };
  var c = rows_('comment').filter(function (x) { return x.id === data.comment_id; })[0];
  if (!c || String(c.status || '').trim() !== COMMENT_SHOWN) return { ok: false, error: 'invalid' };
  var p = postRow_(c.post_id), today = today_(), applies = rows_('apply');
  var byM = {}; members.forEach(function (m) { byM[m.id] = m; });
  if (!p || p.member_id !== me.id || visiblePosts_([p], byM, today).length === 0) return { ok: false, error: 'invalid' };
  if (c.from_id === me.id) return { ok: false, error: 'own' };
  var who = byM[c.from_id];
  if (!who || isBlocked_(who) || !isComplete_(who)) return { ok: false, error: 'invalid' };
  var last = applies.filter(function (a) { return a.post_id === p.id && a.from_id === c.from_id; }).pop();
  if (last && last.status === '참여') return { ok: true, dup: true };
  if (last && last.status === '나감' && String(last.decided_at || '') >= String(c.created_at || '')) return { ok: false, error: 'left' };
  if (!isOpen_(p, applies, today)) return { ok: false, error: seatsOf_(p, applies).filled >= seatsOf_(p, applies).cap ? 'full' : 'closed' };
  if (last && last.status === '신청') { setCell_('apply', last.id, 'status', '참여'); setCell_('apply', last.id, 'decided_at', nowKst_()); }
  else appendRow_('apply', { applied_at: nowKst_(), status: '참여', post_id: p.id, from_id: c.from_id, message: '', message_tr: '', decided_at: nowKst_() });
  return { ok: true };
}

// 참여자: 방 나가기 (신청 취소 포함)
function boardLeave_(data) {
  var me = meOf_(data.token, rows_('member'));
  if (!me) return { ok: false, error: 'invalid' };
  var a = rows_('apply').filter(function (x) { return x.from_id === me.id && x.post_id === data.post_id; }).pop();
  if (!a || !/^(신청|참여)$/.test(a.status)) return { ok: false, error: 'invalid' };
  setCell_('apply', a.id, 'status', '나감'); setCell_('apply', a.id, 'decided_at', nowKst_());
  return { ok: true };
}

// 글쓴이: 모임 약속 (같은 방만 봄). 모두 비우면 지움
function boardPlan_(data) {
  var me = meOf_(data.token, rows_('member'));
  if (!me) return { ok: false, error: 'invalid' };
  var p = postRow_(data.post_id);
  if (!p || p.member_id !== me.id) return { ok: false, error: 'invalid' };
  var date = String(data.date || ''), time = String(data.time || '');
  var place = oneLine_(data.place, 60), note = oneLine_(data.note, 200);
  var H = ['plan_date', 'plan_time', 'plan_place', 'plan_note'];
  if (!date && !time && !place && !note) { H.forEach(function (h) { setCell_('post', p.id, h, ''); }); return { ok: true, cleared: true }; }
  if (!isYmd_(date) || date < today_()) return { ok: false, error: 'bad_date' };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || time < '07:00' || time > '21:00') return { ok: false, error: 'bad_time' };
  if (place.length < 2) return { ok: false, error: 'bad_place' };
  if (MEET_UNSAFE.test(place + ' ' + note)) return { ok: false, error: 'unsafe' };
  if (COMMENT_BLOCK.test(place + ' ' + note)) return { ok: false, error: 'blocked' };
  [date, time, place, note].forEach(function (v, i) { setCell_('post', p.id, H[i], v); });
  return { ok: true };
}

/* ───────── 댓글 ─────────
 * 가입을 마친 사람 누구나. 마감된 글엔 글쓴이·참여자만. 연락처 지움·데이트 표현 막음·하루 20개, 보는 사람 언어로 번역.
 * 본인 삭제, 글쓴이 숨기기, 신고 2번 자동 숨김, 관리 화면에서 숨기기/살리기.
 */
function canComment_(me, post, applies) {
  if (!isComplete_(me)) return 'need_setup';
  if (post.mine) return '';
  var member = applies.some(function (a) { return a.post_id === post.id && a.from_id === me.id && a.status === '참여'; });
  if (post.closed && !member) return 'closed';
  return '';
}

function attachComments_(posts, comments, byM, lang, me, mx, ownerOf, applies) {
  var col = 'text_' + lang, byPost = {}, last = {};
  (applies || []).forEach(function (a) { last[a.post_id + '|' + a.from_id] = a; });
  comments.forEach(function (c) { if (String(c.status || '').trim() === COMMENT_SHOWN) (byPost[c.post_id] = byPost[c.post_id] || []).push(c); });
  posts.forEach(function (p) {
    var ownerId = ownerOf[p.id];
    p.comments = (byPost[p.id] || []).map(function (c) {
      var o = { id: c.id, at: c.created_at, text: translate_('comment', c, col, c.text, lang), src: c.text, who: who_(byM[c.from_id], mx) };
      if (me && c.from_id === me.id) o.mine = true;
      if (me && String(c.reporters || '').split(',').indexOf(me.id) !== -1) o.reported = true;
      if (c.from_id === ownerId) o.author = true;
      if (c.parent_id) o.parent = c.parent_id;
      var a = last[p.id + '|' + c.from_id];
      if (a && a.status === '참여') o.member = true;
      // 댓글을 쓴 뒤에 스스로 나간 사람은 다시 끌어오지 않음
      if (a && a.status === '나감' && String(a.decided_at || '') >= String(c.created_at || '')) o.left = true;
      return o;
    });
  });
}

function boardComment_(data) {
  var members = rows_('member'), me = meOf_(data.token, members);
  if (!me) return { ok: false, error: 'invalid' };
  var today = today_(), applies = rows_('apply'), p = postRow_(data.post_id);
  var byM = {}; members.forEach(function (m) { byM[m.id] = m; });
  if (!p || visiblePosts_([p], byM, today).length === 0) return { ok: false, error: 'closed' };
  var why = canComment_(me, { id: p.id, mine: p.member_id === me.id, closed: !isOpen_(p, applies, today) }, applies);
  if (why) return { ok: false, error: why };
  var text = oneLine_(data.text, 300);
  if (!text) return { ok: false, error: 'empty' };
  if (COMMENT_BLOCK.test(text)) return { ok: false, error: 'blocked' };
  var all = rows_('comment'), parent = '';
  if (data.parent_id) {                                  // 답글은 한 단계만 (댓글에만, 답글엔 안 됨)
    var pc = all.filter(function (c) { return c.id === data.parent_id; })[0];
    if (!pc || pc.post_id !== p.id || String(pc.status || '').trim() !== COMMENT_SHOWN || pc.parent_id) return { ok: false, error: 'bad_parent' };
    parent = pc.id;
  }
  var mine = all.filter(function (c) { return c.from_id === me.id; });
  if (mine.some(function (c) { return c.post_id === p.id && c.text === text && (c.parent_id || '') === parent; })) return { ok: true, dup: true };
  if (mine.filter(function (c) { return String(c.created_at || '').slice(0, 10) === today; }).length >= COMMENT_DAILY_MAX) return { ok: false, error: 'limit' };
  appendRow_('comment', { created_at: nowKst_(), status: COMMENT_SHOWN, post_id: p.id, from_id: me.id, text: text, reports: '0', reporters: '', parent_id: parent });
  return { ok: true };
}

// 숨기기: 댓글 쓴 사람(본인) 또는 그 글의 글쓴이
function boardCommentHide_(data) {
  var me = meOf_(data.token, rows_('member'));
  if (!me) return { ok: false, error: 'invalid' };
  var c = rows_('comment').filter(function (x) { return x.id === data.comment_id; })[0];
  if (!c) return { ok: false, error: 'closed' };
  var p = postRow_(c.post_id);
  if (c.from_id === me.id) setCell_('comment', c.id, 'status', '삭제(본인)');
  else if (p && p.member_id === me.id) setCell_('comment', c.id, 'status', '숨김(글쓴이)');
  else return { ok: false, error: 'invalid' };
  return { ok: true };
}

// 신고: 회원만, 한 사람 한 번. 2번 쌓이면 숨김
function boardCommentReport_(data) {
  var me = meOf_(data.token, rows_('member'));
  if (!me || !isComplete_(me)) return { ok: false, error: 'invalid' };
  var c = rows_('comment').filter(function (x) { return x.id === data.comment_id; })[0];
  if (!c) return { ok: false, error: 'closed' };
  if (c.from_id === me.id) return { ok: false, error: 'invalid' };
  var who = String(c.reporters || '').split(',').filter(Boolean);
  if (who.indexOf(me.id) !== -1) return { ok: true, dup: true };
  who.push(me.id);
  setCell_('comment', c.id, 'reporters', who.join(','));
  setCell_('comment', c.id, 'reports', String(who.length));
  if (who.length >= COMMENT_REPORT_HIDE && String(c.status).trim() === COMMENT_SHOWN) setCell_('comment', c.id, 'status', '숨김(신고)');
  return { ok: true };
}

/* ───────── 관리 화면 (관리자 키) ───────── */
function adminData_() {
  var members = rows_('member'), posts = rows_('post'), applies = rows_('apply'), comments = rows_('comment');
  var mx = mannerCtx_({ posts: posts, apply: applies, comments: comments });
  return { ok: true,
    members: members.map(function (m) {
      var o = {}; Object.keys(m).forEach(function (k) { if (!/^(token|pw_salt|pw_hash|verify_code|reset_code|reset_at|photo)$/.test(k)) o[k] = m[k]; });
      o.nick = nick_(m); o.manner = manner_(m, mx); o.complete = isComplete_(m); return o;
    }),
    posts: posts.map(function (p) { var o = {}; Object.keys(p).forEach(function (k) { if (!/^(title|body)_(ko|en|zh)$/.test(k)) o[k] = p[k]; }); o.seats = seatsOf_(p, applies); return o; }),
    applications: applies, comments: comments };
}
// 회원: 매너 하트 조정(delta) / 상태(정상·정지)
function adminMember_(data) {
  if (!isAdmin_(data.key)) return { ok: false, error: 'key' };
  var m = rows_('member').filter(function (x) { return x.id === data.member_id; })[0];
  if (!m) return { ok: false, error: 'not found' };
  if (data.delta != null) {
    var adj = (parseFloat(m.manner_adj) || 0) + (parseFloat(data.delta) || 0);
    setCell_('member', m.id, 'manner_adj', String(adj)); m.manner_adj = String(adj);
  }
  if (data.status === '정지' || data.status === '정상') setCell_('member', m.id, 'status', data.status === '정상' && !isComplete_(m) ? '대기' : data.status);
  if (data.remove_avatar) { setCell_('member', m.id, 'avatar', ''); setCell_('member', m.id, 'photo', ''); CacheService.getScriptCache().remove('photo:' + m.id + ':n'); }
  return { ok: true, manner: manner_(m, mannerCtx_({ posts: rows_('post'), apply: rows_('apply'), comments: rows_('comment') })) };
}
// 글: 숨기기 / 다시 보이기
function adminPost_(data) {
  if (!isAdmin_(data.key)) return { ok: false, error: 'key' };
  var p = postRow_(data.post_id);
  if (!p) return { ok: false, error: 'not found' };
  setCell_('post', p.id, 'status', data.show ? POST_SHOWN : '숨김(관리자)');
  return { ok: true };
}
function boardCommentAdmin_(data) {
  if (!isAdmin_(data.key)) return { ok: false, error: 'key' };
  var c = rows_('comment').filter(function (x) { return x.id === data.comment_id; })[0];
  if (!c) return { ok: false, error: 'not found' };
  setCell_('comment', c.id, 'status', data.show ? COMMENT_SHOWN : '숨김(관리자)');
  return { ok: true };
}
