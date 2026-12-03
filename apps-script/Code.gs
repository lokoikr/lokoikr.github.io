/**
 * LoKo.i 웹사이트 신청서 → 구글 시트 저장
 *
 * 설치 방법은 README.md의 "신청서 연결하기"를 보세요.
 * 1) 구글 시트를 새로 만들고  확장 프로그램 › Apps Script 를 엽니다.
 * 2) 이 파일 내용을 통째로 붙여 넣고 NOTIFY_EMAIL 을 바꾼 뒤 저장합니다.
 * 3) 배포 › 새 배포 › 유형: 웹 앱
 *      - 다음 사용자로 실행: 나
 *      - 액세스 권한: 모든 사용자
 *    → 나온 웹 앱 URL(…/exec)을 사이트의 assets/config.js 의 ENDPOINT 에 붙여 넣습니다.
 */

// 신청이 쌓일 구글 시트 ID ('LoKo.i 웹 신청'). 시트에 붙인 스크립트라면 비워 둬도 됩니다.
var SHEET_ID = '1jZOIlaSQCYWU8hBX6WYtaPy2mx2bSvgXQ76F7TK8V9A';

// 새 신청이 오면 알림 메일을 받을 주소 (비워 두면 메일을 보내지 않음)
var NOTIFY_EMAIL = '';

function book_() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActive();
}

// 시트별 열 순서 (여기 없는 항목은 맨 뒤에 자동으로 추가됩니다)
var COLUMNS = {
  traveler: ['submitted_at', 'status', 'name', 'nickname', 'country', 'age_range', 'email', 'contact_method', 'contact_id',
    'in_busan', 'first_visit', 'arrive', 'leave', 'travelling_with', 'group_size', 'kids_ages',
    'activities', 'details', 'areas', 'stay_area', 'preferred_date', 'time_slots', 'languages', 'korean_level', 'buddy_pref', 'gender',
    'about_me', 'budget', 'notes', 'photo_id', 'source', 'photo_ok', 'agree_privacy', 'agree_share', 'board_public', 'agree_safety', 'agree_adult',
    'site_lang', 'fill_seconds'],
  local: ['submitted_at', 'status', 'name', 'nickname', 'name_en', 'age_range', 'resident_type', 'nationality', 'busan_years', 'occupation', 'gender', 'home_district', 'max_group', 'email', 'contact_id', 'instagram',
    'areas', 'activities', 'languages', 'language_level', 'availability', 'frequency', 'buddy_pref', 'fav_spot', 'intro', 'photo_id',
    'board_public', 'board_note', 'source', 'agree_privacy', 'agree_share', 'agree_safety', 'agree_id', 'agree_adult', 'site_lang', 'fill_seconds']
};
COLUMNS.apply = ['applied_at', 'status', 'from_id', 'from_type', 'from_name', 'to_id', 'to_type', 'to_name', 'message', 'message_tr', 'to_lang', 'decided_at'];
var SHEET_NAMES = { traveler: '여행자 신청', local: '현지인 등록', apply: '게시판 지원' };

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var data = JSON.parse(e.postData.contents || '{}');
    if (data.action === 'board_apply') return json_(boardApply_(data));
    if (data.action === 'board_link') return json_(boardLink_(data));
    if (data.action === 'board_visibility') return json_(boardVisibility_(data));
    if (data.action === 'board_comment') return json_(boardComment_(data));
    if (data.action === 'board_comment_hide') return json_(boardCommentHide_(data));
    if (data.action === 'board_comment_report') return json_(boardCommentReport_(data));
    if (data.action === 'board_comment_admin') return json_(boardCommentAdmin_(data));
    if (data.action === 'manner_adj') return json_(mannerAdj_(data));
    if (data.action === 'board_close') return json_(boardClose_(data));
    if (data.action === 'board_join_answer') return json_(boardJoinAnswer_(data));
    if (data.action === 'board_leave') return json_(boardLeave_(data));
    if (data.action === 'board_room') return json_(boardRoom_(data));
    if (data.action === 'board_plan') return json_(boardPlan_(data));
    if (data.action === 'board_login') return json_(boardLogin_(data));
    if (data.action === 'board_profile') return json_(boardProfile_(data));
    if (data.action) return json_({ ok: false, error: 'unknown action' }); // 모르는 요청이 신청서로 저장되지 않게
    if (data.form_type !== 'traveler' && data.form_type !== 'local') return json_({ ok: false, error: 'form_type' });
    var type = data.form_type === 'local' ? 'local' : 'traveler';
    if (data.website) return json_({ ok: true }); // 봇 차단용 숨은 칸

    data.status = '신규';
    // 서버가 정하는 칸은 보낸 값을 버림 (번역 캐시·개인 링크 조작 방지)
    Object.keys(data).forEach(function (k) { if (/^(board_token|board_closed|manner_adj|room_size|avatar|plan_\w+|note_(ko|en|zh)|details_(ko|en))$/.test(k)) delete data[k]; });
    data.board_token = newToken_();
    data.nickname = cleanNick_(data.nickname);

    // 사진: 브라우저에서 줄인 JPEG(data URL) → 드라이브 'LoKo.i 신청 사진' 폴더에 저장, 시트엔 파일 ID만
    if (data.photo) {
      try { data.photo_id = savePhoto_(data.photo, type, data.name); } catch (err) { data.photo_id = '저장 실패: ' + err; }
    }
    delete data.photo;
    var sheet = getSheet_(type);
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

    // 시트에 없는 새 항목이 들어오면 열 추가
    Object.keys(data).forEach(function (k) {
      if (k === 'form_type' || k === 'website') return;
      if (headers.indexOf(k) === -1) {
        headers.push(k);
        sheet.getRange(1, headers.length).setValue(k).setFontWeight('bold');
      }
    });

    var row = headers.map(function (h) {
      var v = data[h] == null ? '' : String(data[h]);
      // 수식 주입 방지: = + - @ 로 시작하면 앞에 ' 를 붙임
      if (/^[=+\-@]/.test(v)) v = "'" + v;
      return v.slice(0, 2000);
    });
    // 모든 칸을 '일반 텍스트'로 저장: 날짜(2026-12-05)가 시트 날짜로 바뀌거나
    // 전화번호 010… 의 앞자리 0이 사라지는 문제 방지
    var range = sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length);
    range.setNumberFormat('@');
    range.setValues([row]);

    if (NOTIFY_EMAIL) {
      var who = (data.name || '') + (data.country ? ' (' + data.country + ')' : '');
      MailApp.sendEmail(NOTIFY_EMAIL,
        '[LoKo.i] 새 ' + SHEET_NAMES[type] + ': ' + who,
        '시트에서 확인하세요: ' + book_().getUrl());
    }
    return json_({ ok: true, token: data.board_token });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 매칭 관리 화면용: 관리자 키가 맞을 때만 신청 목록(또는 사진 1장)을 돌려줌
function doGet(e) {
  if (e && e.parameter && e.parameter.board) return json_(board_(e.parameter));
  var key = e && e.parameter && e.parameter.key;
  var adminKey = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!key || !adminKey || key !== adminKey) return json_({ ok: true, service: 'LoKo.i forms' });
  if (e.parameter.photo) return json_(photo_(e.parameter.photo));
  return json_({ ok: true, travelers: rows_('traveler'), locals: rows_('local'), applications: rows_('apply'), comments: rows_('comment') });
}

function photoFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (err) {} }
  var folder = DriveApp.createFolder('LoKo.i 신청 사진');
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

function savePhoto_(dataUrl, type, name) {
  var m = String(dataUrl).match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
  if (!m) throw new Error('이미지 형식 아님');
  var bytes = Utilities.base64Decode(m[3]);
  if (bytes.length > 3 * 1024 * 1024) throw new Error('3MB 초과');
  var stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd-HHmmss');
  var safe = String(name || '').replace(/[^\w가-힣 ]/g, '').slice(0, 30);
  var file = photoFolder_().createFile(Utilities.newBlob(bytes, m[1], (type === 'local' ? '현지인' : '여행자') + '_' + stamp + '_' + safe + '.' + (m[2] === 'jpeg' ? 'jpg' : m[2])));
  return file.getId();
}

// 우리 사진 폴더 안의 파일만 돌려줌
function photo_(id) {
  try {
    var file = DriveApp.getFileById(id);
    var folderId = photoFolder_().getId(), inFolder = false, parents = file.getParents();
    while (parents.hasNext()) if (parents.next().getId() === folderId) inFolder = true;
    if (!inFolder) return { ok: false, error: 'not found' };
    var blob = file.getBlob();
    return { ok: true, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
  } catch (err) {
    return { ok: false, error: 'not found' };
  }
}

function rows_(type) {
  var sheet = getSheet_(type);
  var values = sheet.getDataRange().getDisplayValues();
  var head = values.shift() || [];
  // id는 시트의 줄 번호(T5 = 5번째 줄). 빈 줄이 있어도 번호가 밀리지 않게 먼저 번호를 붙이고 거름
  return values.map(function (r, i) {
    var o = { id: type[0].toUpperCase() + (i + 2), _blank: r.join('') === '' };
    head.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  }).filter(function (o) { var b = o._blank; delete o._blank; return !b; });
}

function getSheet_(type) {
  var ss = book_();
  var name = SHEET_NAMES[type];
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, COLUMNS[type].length).setValues([COLUMNS[type]]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// 설치 확인용: Apps Script 편집기에서 이 함수를 한 번 실행하면 두 시트가 만들어집니다.
function setup() {
  getSheet_('traveler');
  getSheet_('local');
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_KEY')) props.setProperty('ADMIN_KEY', Utilities.getUuid());
  photoFolder_();
  Logger.log('매칭 관리 화면 키: ' + props.getProperty('ADMIN_KEY'));
  Logger.log('사진 폴더: ' + photoFolder_().getUrl());
}

/* ───────── LoKo.i 게시판: 여행인 ↔ 현지인 (공개) ─────────
 * - 신청서를 낸 사람이 '게시판 공개'(board_public = Yes)를 고르면 글이 공개 게시판에 올라갑니다.
 *   이름·사진·연락처·자기소개는 절대 보내지 않습니다. 현지인 글은 신원 확인(확인 완료) 뒤에만 보여요.
 * - 신청서를 내면 개인 링크(board.html?t=토큰)가 생겨요. 이 링크로 상대편 글에 "같이 해요"를 누릅니다.
 *   여행인 → 현지인 글, 현지인 → 여행인 글만 가능하고, 매칭 엔진의 필수 조건(언어·성별·인원·날짜)이 맞아야 해요.
 * - 글의 한마디(여행인: details, 현지인: board_note)는 연락처를 지우고 구글 번역(ko/en/zh-TW)으로 바꿔 시트에 저장해 둡니다.
 * - 같은 프로젝트의 Lib.gs(매칭 엔진·신청자 점검)를 씁니다.
 */
var BOARD_URL = 'https://lokoikr.github.io/board.html';
var VERIFIED_STATUS = ['확인 완료', 'verified', 'Verified'];
var BOARD_LANGS = { ko: 'ko', en: 'en', zh: 'zh-TW' };
var POST_FIELDS = {
  traveler: ['country', 'age_range', 'travelling_with', 'group_size', 'kids_ages', 'first_visit', 'arrive', 'leave', 'preferred_date',
    'time_slots', 'areas', 'stay_area', 'activities', 'languages', 'korean_level'],
  local: ['resident_type', 'nationality', 'age_range', 'busan_years', 'areas', 'activities', 'availability', 'frequency',
    'languages', 'language_level', 'max_group']
};

function newToken_() { return Utilities.getUuid().replace(/-/g, ''); }
function isVerified_(row) { return VERIFIED_STATUS.indexOf(String(row.status || '').trim()) !== -1; }
function isPublic_(row) { return /^yes$/i.test(String(row.board_public || '').trim()); }
function typeOf_(id) { return String(id).charAt(0) === 'L' ? 'local' : 'traveler'; }
function firstName_(name) { return String(name || '').trim().split(/\s+/)[0]; }

// 연락처로 보이는 것(이메일·전화·@아이디·링크·메신저 ID)을 지움
function scrubContacts_(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[link removed]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[contact removed]')
    .replace(/(^|\s)@[\w.]{2,}/g, '$1[contact removed]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[contact removed]')
    .replace(/(^|[^a-z])(kakao(talk)?|line|whatsapp|wechat|telegram|ig|insta(gram)?|카톡|카카오톡?|라인)\s*(id\s*[:：]?|[:：])\s*[\w.-]{3,}/gi, '$1[contact removed]')
    .replace(/(카톡|카카오톡?|라인|위챗)\s*(아이디)?\s*[:：]?\s*[a-z0-9_.-]{3,}/gi, '[contact removed]')
    .trim();
}

// 순수 함수: 공개 게시판 글 (테스트: tests/board.test.js)
function boardPosts_(travelers, locals, today, extra) {
  var M = LokoMatch, T = LokoTrust, mx = mannerCtx_(extra), applies = (extra && extra.apply) || [];
  var byId = {}; travelers.forEach(function (r) { byId[r.id] = r; }); locals.forEach(function (r) { byId[r.id] = r; });
  var tr = T.dedupe(M.active(travelers, today, true).filter(function (t) {
    return isPublic_(t) && T.check(t, 'traveler', travelers).level !== 'risk';
  })).keep;
  var lo = T.dedupe(M.active(locals, '', false).filter(function (l) {
    return isPublic_(l) && isVerified_(l) && T.check(l, 'local', locals).level !== 'risk';
  })).keep;
  function post(row, type) {
    var p = { id: row.id, type: type, posted: String(row.submitted_at || '').slice(0, 10), nick: nick_(row), manner: manner_(row, mx) };
    if (avatarOf_(row)) p.avatar = avatarOf_(row);
    p.seats = seatsOf_(row, type, applies, byId);
    if (isClosed_(row) || p.seats.filled >= p.seats.cap) p.closed = true;
    if (p.seats.filled >= p.seats.cap) p.full = true;
    POST_FIELDS[type].forEach(function (f) { if (row[f]) p[f] = row[f]; });
    p.note_src = scrubContacts_(type === 'traveler' ? row.details : row.board_note);
    return p;
  }
  return tr.map(function (t) { return post(t, 'traveler'); }).concat(lo.map(function (l) { return post(l, 'local'); }))
    .sort(function (a, b) { return a.posted < b.posted ? 1 : a.posted > b.posted ? -1 : 0; });
}

// 개인 링크 → 내 신청 줄
function me_(token, travelers, locals) {
  if (!token || String(token).length < 20) return null;
  var t = travelers.filter(function (r) { return r.board_token === token; })[0];
  if (t) return { row: t, type: 'traveler' };
  var l = locals.filter(function (r) { return r.board_token === token; })[0];
  return l ? { row: l, type: 'local' } : null;
}

// 내가 이 글에 "같이 해요"를 누를 수 있는지 (여행인↔현지인, 필수 조건)
function canJoin_(me, post, travelers, locals, today) {
  if (post.type === me.type) return { ok: false, why: 'same' };
  if (post.closed) return { ok: false, why: 'closed' };
  if (me.type === 'local' && !isVerified_(me.row)) return { ok: false, why: 'unverified' };
  if (me.type === 'traveler') {
    if (!LokoMatch.active([me.row], today, true).length || LokoTrust.check(me.row, 'traveler', travelers).level === 'risk') return { ok: false, why: 'inactive' };
  } else if (!LokoMatch.active([me.row], '', false).length) return { ok: false, why: 'inactive' };
  var other = (post.type === 'traveler' ? travelers : locals).filter(function (r) { return r.id === post.id; })[0];
  if (!other) return { ok: false, why: 'closed' };
  var t = me.type === 'traveler' ? me.row : other, l = me.type === 'local' ? me.row : other;
  var r = LokoMatch.scorePair(t, l, {});
  return r.eligible ? { ok: true, score: r.score } : { ok: false, why: 'fit' };
}

function langOf_(row) { var l = String(row.site_lang || '').toLowerCase(); return BOARD_LANGS[l] ? l : 'en'; }

function translateNotes_(posts, lang, rowsById) {
  var col = 'note_' + lang;
  posts.forEach(function (p) {
    if (!p.note_src) return;
    var cached = rowsById[p.id] && rowsById[p.id][col];
    if (!cached) {
      try { cached = LanguageApp.translate(p.note_src, '', BOARD_LANGS[lang]); setCell_(p.type, p.id, col, cached); }
      catch (err) { cached = ''; }
    }
    p.note = cached || p.note_src;
  });
}

function board_(params) {
  var lang = BOARD_LANGS[params.lang] ? params.lang : 'en';
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var travelers = rows_('traveler'), locals = rows_('local'), applies = rows_('apply'), comments = rows_('comment');
  var byId = {}; travelers.concat(locals).forEach(function (r) { byId[r.id] = r; });
  var mx = { apply: applies, comments: comments, byId: byId, today: today };
  var posts = boardPosts_(travelers, locals, today, mx);
  translateNotes_(posts, lang, byId);
  var out = { ok: true, lang: lang, posts: posts };
  var me = params.t ? me_(params.t, travelers, locals) : null;
  attachComments_(posts, comments, byId, lang, me, mannerCtx_(mx));
  if (params.t) {
    if (!me) out.bad_token = true;
    else {
      var fit = {};
      posts.forEach(function (p) { var c = canJoin_(me, p, travelers, locals, today); fit[p.id] = c.ok ? c.score : c.why; });
      var st = {}; applies.forEach(function (a) { if (a.from_id === me.row.id) st[a.to_id] = joinStatus_(a); });
      out.me = { id: me.row.id, type: me.type, name: firstName_(me.row.name), nick: nick_(me.row), nickname: cleanNick_(me.row.nickname), avatar: avatarOf_(me.row), country: me.row.country || '', resident_type: me.row.resident_type || '', nationality: me.row.nationality || '', manner: manner_(me.row, mannerCtx_(mx)), public: isPublic_(me.row), verified: me.type === 'traveler' || isVerified_(me.row), fit: fit,
        status: st, applied: Object.keys(st) };
      attachRoom_(posts, me, applies, byId, mannerCtx_(mx));
      var cc = {}; posts.forEach(function (p) { cc[p.id] = canComment_(me, p, travelers, today, applies) || 'ok'; });
      out.me.cc = cc;
      var mine = posts.filter(function (p) { return p.id === me.row.id; })[0];
      out.me.new_comments = mine ? mine.comments.filter(function (c) { return !c.author; }).length : 0;
      out.me.closed = isClosed_(me.row);
      out.me.pending = mine && mine.requests ? mine.requests.length : 0;
    }
  }
  return out;
}

// 참여 신청 (당근 알바처럼: 신청 → 글쓴이가 수락하면 같은 방 사람끼리 연락처가 보임)
function boardApply_(data) {
  var travelers = rows_('traveler'), locals = rows_('local'), applies = rows_('apply');
  var me = me_(data.token, travelers, locals);
  if (!me) return { ok: false, error: 'invalid' };
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var post = boardPosts_(travelers, locals, today, { apply: applies }).filter(function (p) { return p.id === data.post_id; })[0];
  if (!post) return { ok: false, error: 'closed' };
  var last = applies.filter(function (a) { return a.from_id === me.row.id && a.to_id === post.id; }).pop();
  var ls = last ? joinStatus_(last) : '';
  if (ls === '신청' || ls === '참여') return { ok: true, dup: true };
  if (ls === '거절' || ls === '내보냄') return { ok: false, error: 'declined' };
  var c = canJoin_(me, post, travelers, locals, today);
  if (!c.ok) return { ok: false, error: c.why };
  if (party_(me.row, me.type) > post.seats.cap - post.seats.filled) return { ok: false, error: 'full' };
  var other = (post.type === 'traveler' ? travelers : locals).filter(function (r) { return r.id === post.id; })[0];
  var msg = scrubContacts_(data.message).slice(0, 500);
  var toLang = BOARD_LANGS[langOf_(other)], tr = '';
  if (msg) { try { tr = LanguageApp.translate(msg, '', toLang); } catch (err) {} }
  appendRow_('apply', { applied_at: nowKst_(), status: '신청', from_id: me.row.id, from_type: me.type, from_name: me.row.name,
    to_id: other.id, to_type: post.type, to_name: other.name, message: msg, message_tr: tr, to_lang: toLang });
  return { ok: true };
}

// 내 글 내리기 / 다시 올리기
function boardVisibility_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  setCell_(me.type, me.row.id, 'board_public', data.show ? 'Yes' : 'No (내림)');
  return { ok: true, public: !!data.show };
}

// 관리 화면: 개인 링크 다시 보내기 (토큰이 없으면 만들고, reset이면 새 링크로 바꿔 이전 링크를 막음)
function boardLink_(data) {
  var adminKey = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!data.key || !adminKey || data.key !== adminKey) return { ok: false, error: 'key' };
  var type = typeOf_(data.row_id);
  var row = rows_(type).filter(function (r) { return r.id === data.row_id; })[0];
  if (!row) return { ok: false, error: 'not found' };
  var token = row.board_token;
  if (!token || data.reset) { token = newToken_(); setCell_(type, row.id, 'board_token', token); }
  return { ok: true, link: BOARD_URL + '?t=' + token };
}

/* ───────── 닉네임·매너 하트 ─────────
 * 닉네임: 신청서의 '게시판 닉네임'(선택). 없으면 부산 단어 + 숫자로 자동 (예: Seagull 27). 실명·연락처 대신 게시판에 보임.
 * 매너 하트: 50에서 시작. 같이 만난 방 1개(참여가 확정되고 모임 날짜가 지남) +3, 받은 신고 1건 −1, 신고로 숨겨진 댓글 −2, 관리자 조정(manner_adj, 노쇼·후기 등). 0~99.
 */
var NICK_WORDS = ['Seagull', 'Camellia', 'Wave', 'Gukbap', 'Milmyeon', 'Lighthouse', 'Ferry', 'Pine', 'Anchor', 'Sunset', 'Pebble', 'Gull', 'Harbor', 'Coral', 'Tide', 'Ssiat'];
function cleanNick_(v) {
  var n = scrubContacts_(String(v || '').replace(/\s+/g, ' ')).replace(/\[(contact|link) removed\]/g, '').trim().slice(0, 16);
  return n.length >= 2 && !COMMENT_BLOCK.test(n) ? n : '';
}
function nick_(row) {
  var n = cleanNick_(row.nickname);
  if (n) return n;
  var key = String(row.board_token || row.submitted_at || row.id || ''), h = 0;
  for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return NICK_WORDS[h % NICK_WORDS.length] + ' ' + ('0' + (h % 97 + 2)).slice(-2);
}
function mannerCtx_(extra) {
  if (extra && extra._ctx) return extra;
  var c = { _ctx: true, done: {}, reports: {}, hidden: {} };
  ((extra && extra.apply) || []).forEach(function (a) {
    var met = /연결 완료/.test(a.status || '');
    if (!met && joinStatus_(a) === '참여' && extra.byId && extra.today) {
      var post = extra.byId[a.to_id] || {}, from = extra.byId[a.from_id] || {};
      var day = post.plan_date || post.preferred_date || from.preferred_date || '';
      met = !!day && day < extra.today;
    }
    if (met) { c.done[a.from_id] = (c.done[a.from_id] || 0) + 1; c.done[a.to_id] = (c.done[a.to_id] || 0) + 1; }
  });
  ((extra && extra.comments) || []).forEach(function (m) {
    c.reports[m.from_id] = (c.reports[m.from_id] || 0) + (parseInt(m.reports, 10) || 0);
    if (/숨김\(신고\)/.test(m.status || '')) c.hidden[m.from_id] = (c.hidden[m.from_id] || 0) + 1;
  });
  return c;
}
function manner_(row, ctx) {
  ctx = ctx || mannerCtx_();
  var id = row.id, v = 50 + (parseFloat(row.manner_adj) || 0) + 3 * (ctx.done[id] || 0) - (ctx.reports[id] || 0) - 2 * (ctx.hidden[id] || 0);
  return Math.max(0, Math.min(99, Math.round(v)));
}
// 관리 화면: 매너 하트 조정 (노쇼 −10, 좋은 후기 +2 등)
function mannerAdj_(data) {
  var adminKey = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!data.key || !adminKey || data.key !== adminKey) return { ok: false, error: 'key' };
  var type = typeOf_(data.row_id);
  var row = rows_(type).filter(function (r) { return r.id === data.row_id; })[0];
  if (!row) return { ok: false, error: 'not found' };
  var adj = (parseFloat(row.manner_adj) || 0) + (parseFloat(data.delta) || 0);
  setCell_(type, row.id, 'manner_adj', String(adj));
  row.manner_adj = String(adj);
  return { ok: true, manner_adj: adj, manner: manner_(row, mannerCtx_({ apply: rows_('apply'), comments: rows_('comment') })) };
}

/* ───────── 방(모집 인원)·참여·모임 약속 ─────────
 * - 글 = 방. 인원은 '2/4'처럼 보임: 채운 수 = 글쓴이 일행 + 참여한 사람(여행인은 일행 수, 현지인은 1명).
 *   방 크기는 글쓴이가 정함(room_size, 2~12). 기본: 여행인 글 = 일행 + 1, 현지인 글 = 1 + 최대 인원(5+는 5, 없으면 3).
 * - 참여 신청 → 글쓴이 수락('참여') → 같은 방 사람끼리 닉네임·연락처·모임 약속이 보임. LoKo.i는 연결 과정에 끼지 않음.
 * - 방이 다 차면 자동 마감, 누가 나가면 다시 모집. 글쓴이는 직접 마감/다시 모집(board_closed), 내보내기 가능.
 * - 모임 약속(plan_*): 글쓴이가 날짜·시간(07~21시 시작)·장소를 정하면 참여자만 봄. 숙소·집·술집은 막음.
 */
var MEET_UNSAFE = /\b(hotel|hostel|motel|airbnb|my (place|home|house|room)|your (place|home|house|room)|bar|club|pub)\b|숙소|호텔|모텔|에어비앤비|게스트하우스|우리 ?집|너네 ?집|자택|술집|클럽|룸|酒店|旅館|民宿|我家|你家|酒吧|夜店/i;

function isClosed_(row) { return /^yes$/i.test(String(row.board_closed || '').trim()); }
// 예전 상태값 '신규'는 '신청'으로 봄
function joinStatus_(a) { var s0 = String(a.status || '').trim(); return s0 === '신규' || s0 === '' ? '신청' : s0; }
function party_(row, type) { return type === 'traveler' ? Math.max(1, Math.min(12, parseInt(row.group_size, 10) || 1)) : 1; }
function capOf_(row, type) {
  var n = parseInt(row.room_size, 10);
  if (n >= 2 && n <= 12) return n;
  if (type === 'traveler') return party_(row, type) + 1;
  var m = /5\+/.test(String(row.max_group || '')) ? 5 : parseInt(row.max_group, 10);
  return 1 + Math.max(1, Math.min(5, m || 3));
}
function membersOf_(postId, applies) { return applies.filter(function (a) { return a.to_id === postId && joinStatus_(a) === '참여'; }); }
function seatsOf_(row, type, applies, byId) {
  var filled = party_(row, type);
  membersOf_(row.id, applies).forEach(function (a) { var r = byId[a.from_id]; filled += r ? party_(r, a.from_type) : 1; });
  return { filled: filled, cap: Math.max(capOf_(row, type), filled) };
}
function contactOf_(row, type) {
  var out = [];
  if (type === 'traveler') { if (row.contact_id) out.push((row.contact_method ? row.contact_method + ': ' : '') + row.contact_id); }
  else {
    if (row.contact_id) out.push(row.contact_id);
    if (row.instagram) out.push('Instagram @' + String(row.instagram).replace(/^@/, ''));
  }
  return out.join(' · ');
}
function planOf_(row) {
  return row.plan_date || row.plan_place ? { date: row.plan_date || '', time: row.plan_time || '', place: row.plan_place || '', note: row.plan_note || '' } : null;
}

// 내가 글쓴이거나 참여자인 방에만: 참여자 목록(연락처 포함)·모임 약속, 글쓴이에겐 참여 신청 목록
function attachRoom_(posts, me, applies, byId, mx) {
  posts.forEach(function (p) {
    var owner = byId[p.id]; if (!owner) return;
    var mem = membersOf_(p.id, applies), isOwner = p.id === me.row.id;
    var isMember = mem.some(function (a) { return a.from_id === me.row.id; });
    if (isOwner) {
      p.requests = applies.filter(function (a) { return a.to_id === p.id && joinStatus_(a) === '신청'; }).map(function (a) {
        var r = byId[a.from_id] || {};
        return { id: a.id, at: a.applied_at, who: commentWho_(r, a.from_type, mx), party: party_(r, a.from_type), message: a.message_tr || a.message || '' };
      });
    }
    if (!isOwner && !isMember) return;
    p.members = [{ owner: true, mine: isOwner, who: commentWho_(owner, p.type, mx), party: party_(owner, p.type), contact: contactOf_(owner, p.type) }]
      .concat(mem.map(function (a) {
        var r = byId[a.from_id] || {};
        return { id: a.id, mine: a.from_id === me.row.id, who: commentWho_(r, a.from_type, mx), party: party_(r, a.from_type), contact: contactOf_(r, a.from_type) };
      }));
    p.plan = planOf_(owner);
  });
}

// 내 글 모집 마감 / 다시 모집
function boardClose_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  setCell_(me.type, me.row.id, 'board_closed', data.close ? 'Yes' : '');
  return { ok: true, closed: !!data.close };
}

// 글쓴이: 참여 신청 수락·거절, 참여자 내보내기
function boardJoinAnswer_(data) {
  var travelers = rows_('traveler'), locals = rows_('local'), applies = rows_('apply');
  var me = me_(data.token, travelers, locals);
  if (!me) return { ok: false, error: 'invalid' };
  var a = applies.filter(function (x) { return x.id === data.apply_id; })[0];
  if (!a || a.to_id !== me.row.id) return { ok: false, error: 'invalid' };
  var st = joinStatus_(a), ans = data.answer;
  if (ans === 'remove') { if (st !== '참여') return { ok: false, error: 'invalid' }; setCell_('apply', a.id, 'status', '내보냄'); setCell_('apply', a.id, 'decided_at', nowKst_()); return { ok: true }; }
  if (st !== '신청') return { ok: false, error: 'invalid' };
  if (ans === 'decline') { setCell_('apply', a.id, 'status', '거절'); setCell_('apply', a.id, 'decided_at', nowKst_()); return { ok: true }; }
  if (ans !== 'accept') return { ok: false, error: 'invalid' };
  var byId = {}; travelers.concat(locals).forEach(function (r) { byId[r.id] = r; });
  var seats = seatsOf_(me.row, me.type, applies, byId), from = byId[a.from_id] || {};
  if (party_(from, a.from_type) > seats.cap - seats.filled) return { ok: false, error: 'full' };
  setCell_('apply', a.id, 'status', '참여'); setCell_('apply', a.id, 'decided_at', nowKst_());
  return { ok: true };
}

// 참여자: 방 나가기 (신청 취소 포함)
function boardLeave_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  var a = rows_('apply').filter(function (x) { return x.from_id === me.row.id && x.to_id === data.post_id; }).pop();
  if (!a || !/^(신청|참여)$/.test(joinStatus_(a))) return { ok: false, error: 'invalid' };
  setCell_('apply', a.id, 'status', '나감'); setCell_('apply', a.id, 'decided_at', nowKst_());
  return { ok: true };
}

// 글쓴이: 방 크기 (지금 채운 수보다 작게는 못 함)
function boardRoom_(data) {
  var travelers = rows_('traveler'), locals = rows_('local'), applies = rows_('apply');
  var me = me_(data.token, travelers, locals);
  if (!me) return { ok: false, error: 'invalid' };
  var n = parseInt(data.size, 10);
  var byId = {}; travelers.concat(locals).forEach(function (r) { byId[r.id] = r; });
  var filled = seatsOf_(me.row, me.type, applies, byId).filled;
  if (!(n >= 2 && n <= 12) || n < filled) return { ok: false, error: 'bad_size' };
  setCell_(me.type, me.row.id, 'room_size', String(n));
  return { ok: true, size: n };
}

// 글쓴이: 모임 약속 (참여자만 봄). 모두 비우면 지움
function boardPlan_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  var date = String(data.date || ''), time = String(data.time || '');
  var place = scrubContacts_(String(data.place || '').replace(/\s+/g, ' ')).slice(0, 60);
  var note = scrubContacts_(String(data.note || '').replace(/\s+/g, ' ')).slice(0, 200);
  if (!date && !time && !place && !note) { ['plan_date', 'plan_time', 'plan_place', 'plan_note'].forEach(function (h) { setCell_(me.type, me.row.id, h, ''); }); return { ok: true, cleared: true }; }
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return { ok: false, error: 'bad_date' };
  if (me.type === 'traveler') {
    var ar = LokoMatch.normDate(me.row.arrive), lv = LokoMatch.normDate(me.row.leave);
    if ((ar && date < ar) || (lv && date > lv)) return { ok: false, error: 'bad_date' };
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || time < '07:00' || time > '21:00') return { ok: false, error: 'bad_time' };
  if (place.length < 2) return { ok: false, error: 'bad_place' };
  if (MEET_UNSAFE.test(place + ' ' + note)) return { ok: false, error: 'unsafe' };
  if (COMMENT_BLOCK.test(place + ' ' + note)) return { ok: false, error: 'blocked' };
  setCell_(me.type, me.row.id, 'plan_date', date); setCell_(me.type, me.row.id, 'plan_time', time);
  setCell_(me.type, me.row.id, 'plan_place', place); setCell_(me.type, me.row.id, 'plan_note', note);
  return { ok: true };
}

/* ───────── 로그인·프로필 ─────────
 * - 로그인은 비밀번호 없이 '이메일 로그인 링크': 신청서에 쓴 이메일을 넣으면 개인 링크(board.html?t=토큰)를 메일로 보냄.
 *   등록 여부는 알려 주지 않음(항상 같은 답). 같은 이메일은 1시간에 3번, 전체는 1시간에 60번까지.
 * - 프로필: 닉네임 바꾸기, 프로필 사진(선택, 게시판에 공개). 사진은 브라우저에서 160px JPEG로 줄여 시트 'avatar' 칸에 저장.
 */
var AVATAR_MAX = 30000;
var LOGIN_TEXT = {
  ko: { subject: 'LoKo.i 게시판 로그인 링크', hi: '안녕하세요! 아래 링크를 누르면 이 기기에서 LoKo.i 게시판에 로그인돼요.', note: '이 링크는 비밀번호와 같아요. 다른 사람에게 보내지 마세요. 요청하지 않았다면 이 메일은 무시해 주세요.', t: '여행인', l: '현지인' },
  en: { subject: 'Your LoKo.i board login link', hi: 'Hi! Tap the link below to log in to the LoKo.i board on this device.', note: 'This link works like a password, so please don’t share it. If you didn’t ask for it, just ignore this email.', t: 'Traveler', l: 'Local' },
  zh: { subject: 'LoKo.i 留言板登入連結', hi: '你好！點下面的連結就能在這台裝置登入 LoKo.i 留言板。', note: '這個連結就像密碼，請不要分享給別人。如果不是你要求的，請忽略這封信。', t: '旅人', l: '在地人' }
};
function avatarOf_(row) {
  var a = String(row.avatar || '');
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(a) && a.length <= AVATAR_MAX ? a : '';
}
function boardLogin_(data) {
  var email = String(data.email || '').trim().toLowerCase();
  var done = { ok: true, sent: true };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return { ok: false, error: 'bad_email' };
  var cache = CacheService.getScriptCache(), k = 'login:' + email, n = parseInt(cache.get(k), 10) || 0, all = parseInt(cache.get('login:all'), 10) || 0;
  if (n >= 3 || all >= 60) return { ok: false, error: 'too_many' };
  cache.put(k, String(n + 1), 3600); cache.put('login:all', String(all + 1), 3600);
  var found = [];
  ['traveler', 'local'].forEach(function (type) {
    var rows = rows_(type).filter(function (r) { return String(r.email || '').trim().toLowerCase() === email && !/취소|삭제/.test(r.status || ''); });
    var r = rows[rows.length - 1];   // 같은 이메일로 여러 번 냈으면 가장 최근 신청
    if (!r) return;
    var tok = r.board_token;
    if (!tok) { tok = newToken_(); setCell_(type, r.id, 'board_token', tok); }
    found.push({ type: type, token: tok, lang: langOf_(r) });
  });
  if (!found.length) return done;   // 등록 여부는 알려 주지 않음
  var L = LOGIN_TEXT[BOARD_LANGS[data.lang] ? data.lang : found[0].lang] || LOGIN_TEXT.en;
  var links = found.map(function (f) { var u = BOARD_URL + '?t=' + f.token; return (found.length > 1 ? (f.type === 'traveler' ? L.t : L.l) + ': ' : '') + '<a href="' + u + '">' + u + '</a>'; });
  MailApp.sendEmail({ to: email, name: 'LoKo.i', subject: L.subject,
    htmlBody: '<p>' + L.hi + '</p><p>' + links.join('<br>') + '</p><p style="color:#666;font-size:13px">' + L.note + '</p><p>LoKo.i · @lokoi.kr</p>' });
  return done;
}
// 내 프로필: 닉네임·사진
function boardProfile_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  if (data.nickname != null) {
    var raw = String(data.nickname).trim(), n = cleanNick_(raw);
    if (raw && !n) return { ok: false, error: 'bad_nick' };
    setCell_(me.type, me.row.id, 'nickname', n);
  }
  if (data.remove_avatar) setCell_(me.type, me.row.id, 'avatar', '');
  else if (data.avatar) {
    if (!avatarOf_({ avatar: data.avatar })) return { ok: false, error: 'bad_photo' };
    setCell_(me.type, me.row.id, 'avatar', data.avatar, AVATAR_MAX);
  }
  return { ok: true };
}

// 시트 맨 아래에 한 줄 추가 (일반 텍스트, 수식 주입 방지)
function appendRow_(type, row) {
  var sheet = getSheet_(type);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var range = sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length);
  range.setNumberFormat('@');
  range.setValues([headers.map(function (h) { var v = row[h] == null ? '' : String(row[h]); return (/^[=+\-@]/.test(v) ? "'" + v : v).slice(0, 2000); })]);
}

/* ───────── 게시판 댓글 ─────────
 * - 개인 링크(신청서를 낸 사람)만 씀. 여행인 글엔 현지인, 현지인 글엔 여행인, 그리고 글쓴이(답글)만.
 * - 이름 대신 국기·국가·나이대만 보임. 연락처는 지우고, 데이트 목적 표현은 막고, 보는 사람 언어로 번역(text_ko/en/zh에 저장).
 * - 글쓴이와 댓글 쓴 사람은 숨길 수 있고, 신고 2번이면 자동으로 숨김. 관리 화면에서 숨기기/살리기.
 * - 실제 연결은 계속 "같이 해요" → @lokoi.kr 단체 DM.
 */
COLUMNS.comment = ['created_at', 'status', 'post_id', 'from_id', 'from_type', 'from_name', 'text', 'reports', 'reporters', 'text_ko', 'text_en', 'text_zh'];
SHEET_NAMES.comment = '게시판 댓글';
var COMMENT_SHOWN = '보임';
var COMMENT_DAILY_MAX = 20;
var COMMENT_REPORT_HIDE = 2;
var COMMENT_BLOCK = /\b(dating|girl ?friend|boy ?friend|sexy|hook ?up|one night|romance|massage|single (girls?|guys?|ladies))\b|여친|남친|애인|연애|섹시|원나잇|데이트|约会|女朋友|男朋友|约炮|一夜情/i;

function nowKst_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }

// 댓글 쓴 사람: 이름 없이 국가·나이대만
function commentWho_(row, type, mx) {
  var w = { type: type, age_range: row.age_range || '', nick: nick_(row), manner: manner_(row, mx || mannerCtx_()) };
  if (avatarOf_(row)) w.avatar = avatarOf_(row);
  if (type === 'traveler') w.country = row.country || '';
  else { w.resident_type = row.resident_type || ''; if (row.nationality) w.nationality = row.nationality; }
  return w;
}

// 이 글에 댓글을 쓸 수 있는지: '' = 가능, 아니면 이유
function canComment_(me, post, travelers, today, applies) {
  if (me.row.id !== post.id && post.type === me.type) return 'same';
  var member = (applies || []).some(function (a) { return a.to_id === post.id && a.from_id === me.row.id && joinStatus_(a) === '참여'; });
  if (post.closed && me.row.id !== post.id && !member) return 'closed';
  if (me.type === 'local' && !isVerified_(me.row)) return 'unverified';
  if (me.type === 'traveler') {
    if (!LokoMatch.active([me.row], today, true).length || LokoTrust.check(me.row, 'traveler', travelers).level === 'risk') return 'inactive';
  } else if (!LokoMatch.active([me.row], '', false).length) return 'inactive';
  return '';
}

// 공개 글마다 보이는 댓글을 붙임 (보는 사람 언어로 번역, 저장본 재사용)
function attachComments_(posts, comments, rowsById, lang, me, mx) {
  var col = 'text_' + lang, byPost = {};
  comments.forEach(function (c) { if (String(c.status || '').trim() === COMMENT_SHOWN) (byPost[c.post_id] = byPost[c.post_id] || []).push(c); });
  posts.forEach(function (p) {
    p.comments = (byPost[p.id] || []).map(function (c) {
      var from = rowsById[c.from_id];
      var tr = c[col];
      if (!tr) {
        try { tr = LanguageApp.translate(c.text, '', BOARD_LANGS[lang]); setCell_('comment', c.id, col, tr); } catch (err) { tr = ''; }
      }
      var o = { id: c.id, at: c.created_at, author: c.from_id === p.id, text: tr || c.text, src: c.text,
        who: from ? commentWho_(from, c.from_type, mx) : { type: c.from_type, nick: '?', manner: 50 } };
      if (me && c.from_id === me.row.id) o.mine = true;
      if (me && String(c.reporters || '').split(',').indexOf(me.row.id) !== -1) o.reported = true;
      return o;
    });
  });
}

function boardComment_(data) {
  var travelers = rows_('traveler'), locals = rows_('local');
  var me = me_(data.token, travelers, locals);
  if (!me) return { ok: false, error: 'invalid' };
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var applies = rows_('apply');
  var post = boardPosts_(travelers, locals, today, { apply: applies }).filter(function (p) { return p.id === data.post_id; })[0];
  if (!post) return { ok: false, error: 'closed' };
  var why = canComment_(me, post, travelers, today, applies);
  if (why) return { ok: false, error: why };
  var text = scrubContacts_(String(data.text || '').replace(/\s+/g, ' ')).slice(0, 300);
  if (!text) return { ok: false, error: 'empty' };
  if (COMMENT_BLOCK.test(text)) return { ok: false, error: 'blocked' };
  var mine = rows_('comment').filter(function (c) { return c.from_id === me.row.id; });
  if (mine.some(function (c) { return c.post_id === post.id && c.text === text; })) return { ok: true, dup: true };
  if (mine.filter(function (c) { return String(c.created_at || '').slice(0, 10) === today; }).length >= COMMENT_DAILY_MAX) return { ok: false, error: 'limit' };
  appendRow_('comment', { created_at: nowKst_(), status: COMMENT_SHOWN, post_id: post.id, from_id: me.row.id, from_type: me.type,
    from_name: me.row.name, text: text, reports: '0', reporters: '' });
  return { ok: true };
}

// 숨기기: 댓글 쓴 사람(본인) 또는 그 글의 글쓴이
function boardCommentHide_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  var c = rows_('comment').filter(function (x) { return x.id === data.comment_id; })[0];
  if (!c) return { ok: false, error: 'closed' };
  if (c.from_id === me.row.id) setCell_('comment', c.id, 'status', '삭제(본인)');
  else if (c.post_id === me.row.id) setCell_('comment', c.id, 'status', '숨김(글쓴이)');
  else return { ok: false, error: 'invalid' };
  return { ok: true };
}

// 신고: 개인 링크가 있는 사람만, 한 사람 한 번. 2번 쌓이면 숨김
function boardCommentReport_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  var c = rows_('comment').filter(function (x) { return x.id === data.comment_id; })[0];
  if (!c) return { ok: false, error: 'closed' };
  var who = String(c.reporters || '').split(',').filter(Boolean);
  if (who.indexOf(me.row.id) !== -1) return { ok: true, dup: true };
  who.push(me.row.id);
  setCell_('comment', c.id, 'reporters', who.join(','));
  setCell_('comment', c.id, 'reports', String(who.length));
  if (who.length >= COMMENT_REPORT_HIDE && String(c.status).trim() === COMMENT_SHOWN) setCell_('comment', c.id, 'status', '숨김(신고)');
  return { ok: true };
}

// 관리 화면: 댓글 숨기기 / 다시 보이기
function boardCommentAdmin_(data) {
  var adminKey = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!data.key || !adminKey || data.key !== adminKey) return { ok: false, error: 'key' };
  var c = rows_('comment').filter(function (x) { return x.id === data.comment_id; })[0];
  if (!c) return { ok: false, error: 'not found' };
  setCell_('comment', c.id, 'status', data.show ? COMMENT_SHOWN : '숨김(관리자)');
  return { ok: true };
}

// id(T5 = 5번째 줄)의 칸 하나를 씀. 열이 없으면 맨 뒤에 추가
function setCell_(type, id, header, value, maxLen) {
  var sheet = getSheet_(type);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var c = headers.indexOf(header) + 1;
  if (!c) { c = headers.length + 1; sheet.getRange(1, c).setValue(header).setFontWeight('bold'); }
  var r = parseInt(String(id).slice(1), 10);
  var v = String(value == null ? '' : value);
  if (/^[=+\-@]/.test(v)) v = "'" + v;
  sheet.getRange(r, c).setNumberFormat('@').setValue(v.slice(0, maxLen || 2000));
}
