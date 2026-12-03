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
COLUMNS.apply = ['applied_at', 'status', 'from_id', 'from_type', 'from_name', 'to_id', 'to_type', 'to_name', 'message', 'message_tr', 'to_lang'];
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
    if (data.action === 'board_meet') return json_(boardMeet_(data));
    if (data.action === 'board_meet_answer') return json_(boardMeetAnswer_(data));
    if (data.action) return json_({ ok: false, error: 'unknown action' }); // 모르는 요청이 신청서로 저장되지 않게
    if (data.form_type !== 'traveler' && data.form_type !== 'local') return json_({ ok: false, error: 'form_type' });
    var type = data.form_type === 'local' ? 'local' : 'traveler';
    if (data.website) return json_({ ok: true }); // 봇 차단용 숨은 칸

    data.status = '신규';
    // 서버가 정하는 칸은 보낸 값을 버림 (번역 캐시·개인 링크 조작 방지)
    Object.keys(data).forEach(function (k) { if (/^(board_token|board_closed|manner_adj|note_(ko|en|zh)|details_(ko|en))$/.test(k)) delete data[k]; });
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
  var M = LokoMatch, T = LokoTrust, mx = mannerCtx_(extra);
  var tr = T.dedupe(M.active(travelers, today, true).filter(function (t) {
    return isPublic_(t) && T.check(t, 'traveler', travelers).level !== 'risk';
  })).keep;
  var lo = T.dedupe(M.active(locals, '', false).filter(function (l) {
    return isPublic_(l) && isVerified_(l) && T.check(l, 'local', locals).level !== 'risk';
  })).keep;
  function post(row, type) {
    var p = { id: row.id, type: type, posted: String(row.submitted_at || '').slice(0, 10), nick: nick_(row), manner: manner_(row, mx) };
    if (isClosed_(row)) p.closed = true;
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
  var mx = { apply: applies, comments: comments };
  var posts = boardPosts_(travelers, locals, today, mx);
  var byId = {}; travelers.concat(locals).forEach(function (r) { byId[r.id] = r; });
  translateNotes_(posts, lang, byId);
  var out = { ok: true, lang: lang, posts: posts };
  var me = params.t ? me_(params.t, travelers, locals) : null;
  attachComments_(posts, comments, byId, lang, me, mannerCtx_(mx));
  if (params.t) {
    if (!me) out.bad_token = true;
    else {
      var fit = {};
      posts.forEach(function (p) { var c = canJoin_(me, p, travelers, locals, today); fit[p.id] = c.ok ? c.score : c.why; });
      out.me = { id: me.row.id, type: me.type, name: firstName_(me.row.name), nick: nick_(me.row), manner: manner_(me.row, mannerCtx_(mx)), public: isPublic_(me.row), verified: me.type === 'traveler' || isVerified_(me.row), fit: fit,
        applied: applies.filter(function (a) { return a.from_id === me.row.id; }).map(function (a) { return a.to_id; }) };
      var cc = {}; posts.forEach(function (p) { cc[p.id] = canComment_(me, p, travelers, today) || 'ok'; });
      out.me.cc = cc;
      var mine = posts.filter(function (p) { return p.id === me.row.id; })[0];
      out.me.new_comments = mine ? mine.comments.filter(function (c) { return !c.author; }).length : 0;
      out.me.closed = isClosed_(me.row);
      out.me.meets = myMeets_(me, rows_('meet'), byId, mannerCtx_(mx));
    }
  }
  return out;
}

function boardApply_(data) {
  var travelers = rows_('traveler'), locals = rows_('local');
  var me = me_(data.token, travelers, locals);
  if (!me) return { ok: false, error: 'invalid' };
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var post = boardPosts_(travelers, locals, today).filter(function (p) { return p.id === data.post_id; })[0];
  if (!post) return { ok: false, error: 'closed' };
  var c = canJoin_(me, post, travelers, locals, today);
  if (!c.ok) return { ok: false, error: c.why };
  if (rows_('apply').some(function (a) { return a.from_id === me.row.id && a.to_id === post.id; })) return { ok: true, dup: true };
  var other = (post.type === 'traveler' ? travelers : locals).filter(function (r) { return r.id === post.id; })[0];
  var msg = scrubContacts_(data.message).slice(0, 500);
  var toLang = BOARD_LANGS[langOf_(other)], tr = '';
  if (msg) { try { tr = LanguageApp.translate(msg, '', toLang); } catch (err) {} }
  var row = { applied_at: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), status: '신규',
    from_id: me.row.id, from_type: me.type, from_name: me.row.name, to_id: other.id, to_type: post.type, to_name: other.name,
    message: msg, message_tr: tr, to_lang: toLang };
  appendRow_('apply', row);
  if (NOTIFY_EMAIL) MailApp.sendEmail(NOTIFY_EMAIL, '[LoKo.i] 게시판 같이 해요: ' + me.row.name + ' → ' + other.name, '관리 화면에서 소개 카드를 보내 주세요: ' + book_().getUrl());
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
 * 매너 하트: 50에서 시작. 연결 완료 +3, 받은 신고 1건 −1, 신고로 숨겨진 댓글 −2, 관리자 조정(manner_adj, 노쇼·후기 등). 0~99.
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
    if (/연결 완료/.test(a.status || '')) { c.done[a.from_id] = (c.done[a.from_id] || 0) + 1; c.done[a.to_id] = (c.done[a.to_id] || 0) + 1; }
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

/* ───────── 모집 마감·약속 잡기 ─────────
 * - 글쓴이가 '모집 마감'(board_closed = Yes)하면 글은 게시판에 회색으로 남고, 새 "같이 해요"·댓글·약속은 막힘(글쓴이 답글은 가능).
 * - 약속 제안: 댓글을 쓸 수 있는 반대편 사람 → 글쓴이, 또는 글쓴이 → 댓글 단 사람. 날짜·시간·장소·한마디.
 *   매칭 필수 조건(언어·성별·인원·날짜)이 맞아야 하고, 07:00~21:00 시작, 여행 기간 안, 숙소·집·술집 같은 장소는 막음.
 * - 약속은 두 사람과 관리자만 봄(공개 게시판에 시간·장소를 올리지 않음).
 * - 받은 사람이 수락하면 '확정' → '게시판 지원' 시트에 '약속 확정'으로 올라가고 글은 자동으로 모집 마감.
 *   연결은 계속 @lokoi.kr 인스타 단체 DM.
 */
COLUMNS.meet = ['created_at', 'status', 'post_id', 'from_id', 'from_type', 'from_name', 'to_id', 'to_type', 'to_name', 'date', 'time', 'place', 'note', 'decided_at'];
SHEET_NAMES.meet = '게시판 약속';
var MEET_UNSAFE = /\b(hotel|hostel|motel|airbnb|my (place|home|house|room)|your (place|home|house|room)|bar|club|pub)\b|숙소|호텔|모텔|에어비앤비|게스트하우스|우리 ?집|너네 ?집|자택|술집|클럽|룸|酒店|旅館|民宿|我家|你家|酒吧|夜店/i;

function isClosed_(row) { return /^yes$/i.test(String(row.board_closed || '').trim()); }

// 내 글 모집 마감 / 다시 모집
function boardClose_(data) {
  var me = me_(data.token, rows_('traveler'), rows_('local'));
  if (!me) return { ok: false, error: 'invalid' };
  setCell_(me.type, me.row.id, 'board_closed', data.close ? 'Yes' : '');
  return { ok: true, closed: !!data.close };
}

// 두 사람(여행인·현지인)이 매칭 필수 조건을 통과하는지
function pairFits_(a, aType, b) {
  var t = aType === 'traveler' ? a : b, l = aType === 'traveler' ? b : a;
  return LokoMatch.scorePair(t, l, {}).eligible;
}

function boardMeet_(data) {
  var travelers = rows_('traveler'), locals = rows_('local');
  var me = me_(data.token, travelers, locals);
  if (!me) return { ok: false, error: 'invalid' };
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var post = boardPosts_(travelers, locals, today).filter(function (p) { return p.id === data.post_id; })[0];
  if (!post) return { ok: false, error: 'closed' };
  if (post.closed) return { ok: false, error: 'closed' };
  var why = canComment_(me, post, travelers, today);
  if (why) return { ok: false, error: why };
  var all = {}; travelers.forEach(function (r) { all[r.id] = { row: r, type: 'traveler' }; }); locals.forEach(function (r) { all[r.id] = { row: r, type: 'local' }; });
  var to;
  if (me.row.id === post.id) {
    // 글쓴이 → 댓글 단 사람 (댓글 id로 지정)
    var c = rows_('comment').filter(function (x) { return x.id === data.to_comment && x.post_id === post.id && String(x.status).trim() === COMMENT_SHOWN; })[0];
    if (!c || !all[c.from_id] || c.from_id === me.row.id) return { ok: false, error: 'closed' };
    to = all[c.from_id];
  } else to = all[post.id];
  if (to.type === me.type) return { ok: false, error: 'same' };
  if (!pairFits_(me.row, me.type, to.row)) return { ok: false, error: 'fit' };
  var date = String(data.date || ''), time = String(data.time || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return { ok: false, error: 'bad_date' };
  var trav = me.type === 'traveler' ? me.row : to.row;
  var ar = LokoMatch.normDate(trav.arrive), lv = LokoMatch.normDate(trav.leave);
  if ((ar && date < ar) || (lv && date > lv)) return { ok: false, error: 'bad_date' };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || time < '07:00' || time > '21:00') return { ok: false, error: 'bad_time' };
  var place = scrubContacts_(String(data.place || '').replace(/\s+/g, ' ')).slice(0, 60);
  var note = scrubContacts_(String(data.note || '').replace(/\s+/g, ' ')).slice(0, 200);
  if (place.length < 2) return { ok: false, error: 'bad_place' };
  if (MEET_UNSAFE.test(place + ' ' + note)) return { ok: false, error: 'unsafe' };
  if (COMMENT_BLOCK.test(place + ' ' + note)) return { ok: false, error: 'blocked' };
  var meets = rows_('meet');
  if (meets.some(function (m) { return m.from_id === me.row.id && m.to_id === to.row.id && m.post_id === post.id && m.status === '제안'; })) return { ok: false, error: 'pending' };
  appendRow_('meet', { created_at: nowKst_(), status: '제안', post_id: post.id, from_id: me.row.id, from_type: me.type, from_name: me.row.name,
    to_id: to.row.id, to_type: to.type, to_name: to.row.name, date: date, time: time, place: place, note: note });
  return { ok: true };
}

// 수락·거절(받은 사람), 취소(두 사람 모두)
function boardMeetAnswer_(data) {
  var travelers = rows_('traveler'), locals = rows_('local');
  var me = me_(data.token, travelers, locals);
  if (!me) return { ok: false, error: 'invalid' };
  var m = rows_('meet').filter(function (x) { return x.id === data.meet_id; })[0];
  if (!m) return { ok: false, error: 'closed' };
  var a = data.answer, mine = m.from_id === me.row.id, theirs = m.to_id === me.row.id;
  if (a === 'cancel') {
    if (!(mine || theirs) || !/^(제안|확정)$/.test(m.status)) return { ok: false, error: 'invalid' };
    setCell_('meet', m.id, 'status', '취소'); setCell_('meet', m.id, 'decided_at', nowKst_());
    return { ok: true };
  }
  if (!theirs || m.status !== '제안') return { ok: false, error: 'invalid' };
  if (a === 'decline') { setCell_('meet', m.id, 'status', '거절'); setCell_('meet', m.id, 'decided_at', nowKst_()); return { ok: true }; }
  if (a !== 'accept') return { ok: false, error: 'invalid' };
  setCell_('meet', m.id, 'status', '확정'); setCell_('meet', m.id, 'decided_at', nowKst_());
  appendRow_('apply', { applied_at: nowKst_(), status: '약속 확정', from_id: m.from_id, from_type: m.from_type, from_name: m.from_name,
    to_id: m.to_id, to_type: m.to_type, to_name: m.to_name, message: '약속 ' + m.date + ' ' + m.time + ' · ' + m.place + (m.note ? ' · ' + m.note : ''), message_tr: '', to_lang: '' });
  setCell_(typeOf_(m.post_id), m.post_id, 'board_closed', 'Yes');
  if (NOTIFY_EMAIL) MailApp.sendEmail(NOTIFY_EMAIL, '[LoKo.i] 약속 확정: ' + m.from_name + ' ↔ ' + m.to_name, m.date + ' ' + m.time + ' ' + m.place + ' — 단체 DM으로 연결해 주세요: ' + book_().getUrl());
  return { ok: true };
}

// 나와 관련된 약속만 (상대는 닉네임·하트만)
function myMeets_(me, meets, rowsById, mx) {
  return meets.filter(function (m) { return m.from_id === me.row.id || m.to_id === me.row.id; }).map(function (m) {
    var out = m.from_id === me.row.id, oid = out ? m.to_id : m.from_id, o = rowsById[oid] || {};
    return { id: m.id, post_id: m.post_id, dir: out ? 'out' : 'in', status: m.status, date: m.date, time: m.time, place: m.place, note: m.note,
      other: { type: out ? m.to_type : m.from_type, nick: nick_(o), manner: manner_(o, mx), country: o.country, resident_type: o.resident_type, nationality: o.nationality, age_range: o.age_range } };
  });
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
  if (type === 'traveler') w.country = row.country || '';
  else { w.resident_type = row.resident_type || ''; if (row.nationality) w.nationality = row.nationality; }
  return w;
}

// 이 글에 댓글을 쓸 수 있는지: '' = 가능, 아니면 이유
function canComment_(me, post, travelers, today) {
  if (me.row.id !== post.id && post.type === me.type) return 'same';
  if (post.closed && me.row.id !== post.id) return 'closed';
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
  var post = boardPosts_(travelers, locals, today).filter(function (p) { return p.id === data.post_id; })[0];
  if (!post) return { ok: false, error: 'closed' };
  var why = canComment_(me, post, travelers, today);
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
function setCell_(type, id, header, value) {
  var sheet = getSheet_(type);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var c = headers.indexOf(header) + 1;
  if (!c) { c = headers.length + 1; sheet.getRange(1, c).setValue(header).setFontWeight('bold'); }
  var r = parseInt(String(id).slice(1), 10);
  var v = String(value == null ? '' : value);
  if (/^[=+\-@]/.test(v)) v = "'" + v;
  sheet.getRange(r, c).setNumberFormat('@').setValue(v.slice(0, 2000));
}
