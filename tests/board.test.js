// LoKo.i 게시판(Apps Script, 여행인↔현지인 공개 게시판) 테스트: Lib.gs + Code.gs를 가짜 구글 서비스 위에서 실행
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const P = require('./personas2.js');
const build = require('../tools/build-gs.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('✓', name); };

const root = path.join(__dirname, '..');
const ctx = { console, JSON, Date, Math, String, Object, Array, RegExp, parseInt };
let uuid = 0;
ctx.Utilities = { formatDate: () => '2026-12-01', getUuid: () => 'uuid-' + String(++uuid).padStart(28, '0') };
ctx.LanguageApp = { translate: (text, from, to) => '[' + to + '] ' + text };
ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: () => 'ADMIN' }) };
let mails = [], cacheStore = {};
ctx.MailApp = { sendEmail: m => mails.push(m) };
ctx.CacheService = { getScriptCache: () => ({ get: k => cacheStore[k] || null, put: (k, v) => { cacheStore[k] = v; } }) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'apps-script/Lib.gs'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'apps-script/Code.gs'), 'utf8'), ctx);

// 가짜 시트
const TOK = { T1: 'tok_traveler_T1_xxxxxxxxx', T2: 'tok_traveler_T2_xxxxxxxxx', L1: 'tok_local_L1_xxxxxxxxxxxx', L2: 'tok_local_L2_xxxxxxxxxxxx', L6: 'tok_local_L6_unverified_x', L5: 'tok_local_L5_xxxxxxxxxxxx', T9: 'tok_traveler_T9_xxxxxxxxx' };
let sheet, writes, appended;
function reset() {
  // T8은 T1의 중복 신청 → 여기선 빼고 T1로 확인 (중복은 따로 테스트)
  const tr = P.travelers.filter(r => r.id !== 'T8').map(r => ({ ...r, board_public: 'Yes', site_lang: r.country === 'Taiwan' ? 'zh' : 'en', details: '' }));
  tr.find(r => r.id === 'T5').board_public = '';
  tr.find(r => r.id === 'T1').details = 'Pork soup! my insta @meilin_tw or mei.lin@gmail.com, +886 912 345 678';
  const lo = P.locals.map(r => ({ ...r, board_public: 'Yes', site_lang: 'ko', board_note: '' }));
  lo.find(r => r.id === 'L1').board_note = '남포동 돼지국밥 단골집 알려 드려요. 카톡 jieun99';
  lo.find(r => r.id === 'L3').board_public = 'No (내림)';
  Object.entries(TOK).forEach(([id, tok]) => (id[0] === 'T' ? tr : lo).find(r => r.id === id).board_token = tok);
  sheet = { traveler: tr, local: lo, apply: [], comment: [], meet: [] }; writes = []; appended = [];
}
ctx.rows_ = type => sheet[type];
ctx.setCell_ = (type, id, h, v) => { writes.push([type, id, h, v]); sheet[type].find(r => r.id === id)[h] = v; };
ctx.getSheet_ = type => ({
  getLastColumn: () => ctx.COLUMNS[type].length, getLastRow: () => sheet[type].length + 1,
  getRange: (r) => ({ getValues: () => [ctx.COLUMNS[type]], setNumberFormat() { return this; },
    setValues: v => { const o = { id: type[0].toUpperCase() + r }; ctx.COLUMNS[type].forEach((h, j) => o[h] = v[0][j]); sheet[type].push(o); appended.push(o); } })
});
const sq = x => x.filled + '/' + x.cap;
const posts = (today = '2026-12-01') => ctx.boardPosts_(sheet.traveler, sheet.local, today, { apply: sheet.apply });
const board = (p) => ctx.board_(p);

t('Lib.gs가 match.js·trust.js와 같음 (다르면 node tools/build-gs.js)', () =>
  assert.strictEqual(fs.readFileSync(path.join(root, 'apps-script/Lib.gs'), 'utf8'), build()));

t('연락처 지우기: 이메일·@아이디·전화·메신저 ID·링크', () => {
  const s = ctx.scrubContacts_('mail me a.b@gmail.com, IG @jieun.busan, 010-1234-5678, kakao: jieun99, see https://x.com/a');
  assert(!/gmail|jieun|1234|jieun99|x\.com/.test(s), s);
  assert(!/jieun99/.test(ctx.scrubContacts_('카톡 jieun99 로 연락 주세요')));
  ['Pork soup at 2pm, 2 people', 'I want to line up for milmyeon', 'Big fan of Lotte Giants'].forEach(x => assert.strictEqual(ctx.scrubContacts_(x), x));
});

t('공개 글: 동의한 여행인 + 동의한 "확인 완료" 현지인만, 의심·내린 글 제외', () => {
  reset();
  const ids = posts().map(p => p.id);
  assert(ids.includes('T1') && ids.includes('L1'));
  assert(!ids.includes('T5'), '동의 안 한 여행인');
  assert(!ids.includes('T6') && !ids.includes('T7'), '의심 여행인');
  assert(!ids.includes('L6') && !ids.includes('L7'), '확인 전 현지인');
  assert(!ids.includes('L3'), '내린 글');
  posts().forEach(p => assert(['traveler', 'local'].includes(p.type)));
});

t('공개 글에 이름·이메일·연락처·자기소개·사진·성별·사는 구가 없음', () => {
  reset();
  const ps = posts();
  ps.forEach(p => ['name', 'name_en', 'email', 'contact_id', 'contact_method', 'instagram', 'about_me', 'intro', 'photo_id', 'notes', 'gender', 'home_district', 'occupation', 'board_token'].forEach(k => assert(!(k in p), p.id + ' ' + k)));
  assert(!/meilin_tw|mei\.lin@gmail|912 345|jieun99|김지은/.test(JSON.stringify(ps)));
});

t('중복 신청은 하나만, 여행이 끝난 글은 빠짐', () => {
  reset();
  sheet.traveler.push({ ...sheet.traveler.find(r => r.id === 'T1'), id: 'T10' });
  assert.strictEqual(posts().filter(p => p.id === 'T1' || p.id === 'T10').length, 1);
  reset();
  posts('2026-12-20').filter(p => p.type === 'traveler').forEach(p => assert.strictEqual(p.id, 'T9'));
});

t('게시판 열기(토큰 없이): 보는 사람 언어로 번역, 저장본 재사용', () => {
  reset();
  const d = board({ board: '1', lang: 'zh' });
  assert(d.ok && d.lang === 'zh' && !d.me);
  const l1 = d.posts.find(p => p.id === 'L1');
  assert(/^\[zh-TW\] 남포동/.test(l1.note) && !/jieun99/.test(l1.note), l1.note);
  const n = writes.length; assert(n >= 2 && writes.every(w => w[2] === 'note_zh'));
  board({ board: '1', lang: 'zh' }); assert.strictEqual(writes.length, n, '두 번째는 번역 안 함');
  assert.strictEqual(board({ board: '1', lang: 'xx' }).lang, 'en');
});

t('내 링크: 여행인은 현지인 글에, 현지인은 여행인 글에만 점수, 같은 편은 same', () => {
  reset();
  const d = board({ board: '1', lang: 'ko', t: TOK.T1 });
  assert.strictEqual(d.me.type, 'traveler'); assert.strictEqual(d.me.name, 'Mei');
  assert.strictEqual(d.me.fit.T2, 'same');
  assert.strictEqual(typeof d.me.fit.L1, 'number', 'Mei(중국어) ↔ 지은(중국어) 가능');
  const dl = board({ board: '1', lang: 'ko', t: TOK.L1 });
  assert.strictEqual(dl.me.type, 'local'); assert.strictEqual(dl.me.fit.L2, 'same');
  assert.strictEqual(board({ board: '1', t: 'nope_nope_nope_nope_nope' }).bad_token, true);
});

t('조건이 안 맞으면 fit (언어·성별)', () => {
  reset();
  const d = board({ board: '1', lang: 'ko', t: TOK.L2 });   // 준호: 영어만
  const jp = d.posts.find(p => p.id === 'T3');             // Yuki: 일본어만, 같은 성별
  assert(jp, 'T3 공개 글'); assert.strictEqual(d.me.fit.T3, 'fit');
});

t('같이 해요: 저장·연락처 삭제·상대 언어로 번역·중복 한 번', () => {
  reset();
  const r = ctx.boardApply_({ token: TOK.L1, post_id: 'T1', message: '돼지국밥 같이 먹어요! 카톡 jieun99' });
  assert(r.ok && !r.dup, JSON.stringify(r));
  const a = appended[0];
  assert.deepStrictEqual([a.from_id, a.from_type, a.to_id, a.to_type, a.status], ['L1', 'local', 'T1', 'traveler', '신청']);
  assert(!/jieun99/.test(a.message + a.message_tr));
  assert(/^\[zh-TW\]/.test(a.message_tr), a.message_tr);
  assert.strictEqual(ctx.boardApply_({ token: TOK.L1, post_id: 'T1', message: 'again' }).dup, true);
  assert.strictEqual(appended.length, 1);
  assert.deepStrictEqual(board({ board: '1', t: TOK.L1 }).me.applied, ['T1']);
  // 여행인 → 현지인
  const r2 = ctx.boardApply_({ token: TOK.T1, post_id: 'L1', message: 'Hi!' });
  assert(r2.ok); assert.strictEqual(appended[1].to_lang, 'ko');
});

t('같이 해요 막힘: 같은 편·확인 전 현지인·안 보이는 글·잘못된 링크', () => {
  reset();
  assert.strictEqual(ctx.boardApply_({ token: TOK.T1, post_id: 'T2' }).error, 'same');
  assert.strictEqual(ctx.boardApply_({ token: TOK.L6, post_id: 'T1' }).error, 'unverified');
  assert.strictEqual(ctx.boardApply_({ token: TOK.L1, post_id: 'T5' }).error, 'closed');
  assert.strictEqual(ctx.boardApply_({ token: 'nope_nope_nope_nope_nope', post_id: 'T1' }).error, 'invalid');
  assert.strictEqual(appended.length, 0);
});

t('내 글 내리기·다시 올리기', () => {
  reset();
  assert(ctx.boardVisibility_({ token: TOK.T1, show: false }).ok);
  assert(!posts().some(p => p.id === 'T1'));
  ctx.boardVisibility_({ token: TOK.T1, show: true });
  assert(posts().some(p => p.id === 'T1'));
  assert.strictEqual(ctx.boardVisibility_({ token: 'nope_nope_nope_nope_nope', show: false }).error, 'invalid');
});

t('신청서 제출: 개인 링크 토큰을 서버가 만들고, 보낸 토큰·번역 캐시는 무시', () => {
  reset();
  const saved = [];
  ctx.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
  ctx.ContentService = { createTextOutput: s => ({ setMimeType: () => JSON.parse(s) }), MimeType: { JSON: 'json' } };
  const realGet = ctx.getSheet_;
  ctx.getSheet_ = type => ({ getLastColumn: () => 3, getLastRow: () => 1,
    getRange: () => ({ getValues: () => [['submitted_at', 'status', 'name']], setValue() { return this; }, setFontWeight() { return this; }, setNumberFormat() { return this; }, setValues: v => saved.push(v[0]) }) });
  const out = ctx.doPost({ postData: { contents: JSON.stringify({ form_type: 'traveler', name: 'A', board_token: 'hacked', note_ko: 'spam', details_ko: 'spam' }) } });
  assert.strictEqual(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'nope', token: 'x' }) } }).error, 'unknown action');
  assert.strictEqual(ctx.doPost({ postData: { contents: JSON.stringify({ name: 'no form type' }) } }).error, 'form_type');
  const nSaved = saved.length;
  ctx.getSheet_ = realGet;
  assert(out.ok && /^uuid/.test(out.token) && out.token.length >= 20, JSON.stringify(out));
  assert.strictEqual(saved.length, 1, '모르는 요청은 저장 안 됨');
  assert(!JSON.stringify(saved).includes('hacked') && !JSON.stringify(saved).includes('spam'));
});

t('관리자 링크: 키 필요, 여행인·현지인 모두, reset이면 새 토큰', () => {
  reset();
  assert.strictEqual(ctx.boardLink_({ key: 'x', row_id: 'L1' }).error, 'key');
  assert.strictEqual(ctx.boardLink_({ key: 'ADMIN', row_id: 'L1' }).link, 'https://lokoikr.github.io/board.html?t=' + TOK.L1);
  assert(/\?t=uuid/.test(ctx.boardLink_({ key: 'ADMIN', row_id: 'T2', reset: true }).link));
  assert(/\?t=uuid/.test(ctx.boardLink_({ key: 'ADMIN', row_id: 'L4' }).link));
});

t('댓글: 반대편·글쓴이만, 연락처 지움, 데이트 표현·확인 전·같은 편·잘못된 링크는 막힘', () => {
  reset();
  const r = ctx.boardComment_({ token: TOK.L1, post_id: 'T1', text: '오후 3시도 괜찮아요? 카톡 jieun99' });
  assert(r.ok && !r.dup, JSON.stringify(r));
  const c = appended[0];
  assert.deepStrictEqual([c.id[0], c.post_id, c.from_id, c.from_type, c.status], ['C', 'T1', 'L1', 'local', '보임']);
  assert(!/jieun99/.test(c.text), c.text);
  assert.strictEqual(ctx.boardComment_({ token: TOK.L1, post_id: 'T1', text: '오후 3시도 괜찮아요? 카톡 jieun99' }).dup, true, '같은 댓글 두 번');
  assert(ctx.boardComment_({ token: TOK.T1, post_id: 'T1', text: 'Yes, 3pm works!' }).ok, '글쓴이 답글');
  assert.strictEqual(ctx.boardComment_({ token: TOK.T2, post_id: 'T1', text: 'me too' }).error, 'same');
  assert.strictEqual(ctx.boardComment_({ token: TOK.L6, post_id: 'T1', text: 'hi' }).error, 'unverified');
  assert.strictEqual(ctx.boardComment_({ token: TOK.L2, post_id: 'T1', text: 'Looking for a girlfriend' }).error, 'blocked');
  assert.strictEqual(ctx.boardComment_({ token: TOK.L2, post_id: 'T1', text: '   ' }).error, 'empty');
  assert.strictEqual(ctx.boardComment_({ token: TOK.L2, post_id: 'T5', text: 'hi' }).error, 'closed');
  assert.strictEqual(ctx.boardComment_({ token: 'nope_nope_nope_nope_nope', post_id: 'T1', text: 'hi' }).error, 'invalid');
  assert(ctx.boardComment_({ token: TOK.L2, post_id: 'T1', text: 'Which date works for you?' }).ok, '"date"는 막지 않음');
  assert.strictEqual(appended.length, 3);
});

t('게시판의 댓글: 이름 없이 국가·나이대, 보는 사람 언어로 번역·저장본 재사용, 내 글 새 댓글 수', () => {
  reset();
  ctx.boardComment_({ token: TOK.L1, post_id: 'T1', text: '오후 3시 괜찮아요?' });
  ctx.boardComment_({ token: TOK.T1, post_id: 'T1', text: 'Yes!' });
  const d = board({ board: '1', lang: 'zh', t: TOK.T1 });
  const cs = d.posts.find(p => p.id === 'T1').comments;
  assert.strictEqual(cs.length, 2);
  assert(/^\[zh-TW\] 오후/.test(cs[0].text) && cs[0].src === '오후 3시 괜찮아요?');
  assert.deepStrictEqual([cs[0].author, cs[1].author, !!cs[1].mine], [false, true, true]);
  assert.strictEqual(cs[0].who.type, 'local');
  assert(!/김지은|Jieun|jieun|Mei|from_name/.test(JSON.stringify(cs)), JSON.stringify(cs));
  assert.strictEqual(d.me.new_comments, 1);
  assert.strictEqual(d.me.cc.L1, 'ok'); assert.strictEqual(d.me.cc.T2, 'same'); assert.strictEqual(d.me.cc.T1, 'ok');
  const n = writes.filter(w => w[2] === 'text_zh').length; assert.strictEqual(n, 2);
  board({ board: '1', lang: 'zh' }); assert.strictEqual(writes.filter(w => w[2] === 'text_zh').length, 2, '두 번째는 번역 안 함');
  assert(!board({ board: '1', lang: 'en' }).me, '토큰 없이도 댓글은 보임');
  assert.strictEqual(board({ board: '1', lang: 'en' }).posts.find(p => p.id === 'T1').comments.length, 2);
});

t('댓글 숨기기(본인·글쓴이만)·신고 2번이면 숨김·관리자 숨기기/살리기', () => {
  reset();
  ctx.boardComment_({ token: TOK.L1, post_id: 'T1', text: 'hello' });
  const id = appended[0].id, row = () => sheet.comment.find(c => c.id === id);
  assert.strictEqual(ctx.boardCommentHide_({ token: TOK.L2, comment_id: id }).error, 'invalid', '남의 글·남의 댓글');
  assert(ctx.boardCommentHide_({ token: TOK.T1, comment_id: id }).ok); assert.strictEqual(row().status, '숨김(글쓴이)');
  assert.strictEqual(board({ board: '1' }).posts.find(p => p.id === 'T1').comments.length, 0);
  assert.strictEqual(ctx.boardCommentAdmin_({ key: 'x', comment_id: id, show: true }).error, 'key');
  assert(ctx.boardCommentAdmin_({ key: 'ADMIN', comment_id: id, show: true }).ok); assert.strictEqual(row().status, '보임');
  ctx.boardCommentReport_({ token: TOK.T2, comment_id: id });
  assert.strictEqual(ctx.boardCommentReport_({ token: TOK.T2, comment_id: id }).dup, true);
  assert.strictEqual(row().status, '보임');
  ctx.boardCommentReport_({ token: TOK.L2, comment_id: id });
  assert.strictEqual(row().status, '숨김(신고)'); assert.strictEqual(row().reports, '2');
  assert(ctx.boardCommentHide_({ token: TOK.L1, comment_id: id }).ok); assert.strictEqual(row().status, '삭제(본인)');
});

t('닉네임: 고른 닉네임(연락처·데이트 표현 지움) 또는 자동 닉네임, 실명 아님', () => {
  reset();
  assert.strictEqual(ctx.cleanNick_('  국밥러버  '), '국밥러버');
  assert.strictEqual(ctx.cleanNick_('kakao: jieun99'), '');
  assert.strictEqual(ctx.cleanNick_('sexy girl'), '');
  assert.strictEqual(ctx.cleanNick_('a'), '');
  assert.strictEqual(ctx.cleanNick_('abcdefghijklmnopqrstuv').length, 16);
  sheet.local.find(r => r.id === 'L1').nickname = '남포토박이';
  const ps = posts();
  assert.strictEqual(ps.find(p => p.id === 'L1').nick, '남포토박이');
  const t1 = ps.find(p => p.id === 'T1').nick;
  assert(/^[A-Za-z]+ \d{2}$/.test(t1), t1);
  assert.strictEqual(posts().find(p => p.id === 'T1').nick, t1, '자동 닉네임은 늘 같음');
  ps.forEach(p => assert(!/Mei|김지은|Jieun/.test(p.nick), p.nick));
});

t('매너 하트: 50 시작, 연결 완료 +3, 받은 신고 −1, 신고로 숨김 −2, 관리자 조정, 0~99', () => {
  reset();
  assert(posts().every(p => p.manner === 50));
  const mx = { apply: [{ from_id: 'L1', to_id: 'T1', status: '연결 완료' }, { from_id: 'L2', to_id: 'T1', status: '신규' }],
    comments: [{ from_id: 'L2', reports: '2', status: '숨김(신고)' }, { from_id: 'L2', reports: '1', status: '보임' }] };
  const ps = ctx.boardPosts_(sheet.traveler, sheet.local, '2026-12-01', mx), m = id => ps.find(p => p.id === id).manner;
  assert.strictEqual(m('L1'), 53); assert.strictEqual(m('T1'), 53); assert.strictEqual(m('L2'), 50 - 3 - 2);
  assert.strictEqual(ctx.mannerAdj_({ key: 'x', row_id: 'L1', delta: 5 }).error, 'key');
  assert.strictEqual(ctx.mannerAdj_({ key: 'ADMIN', row_id: 'L1', delta: -10 }).manner, 40);
  assert.strictEqual(sheet.local.find(r => r.id === 'L1').manner_adj, '-10');
  ctx.mannerAdj_({ key: 'ADMIN', row_id: 'L1', delta: -100 });
  assert.strictEqual(posts().find(p => p.id === 'L1').manner, 0);
  const d = board({ board: '1', t: TOK.L1 }); assert.strictEqual(d.me.manner, 0); assert(d.me.nick);
});

t('신청서로 매너 점수를 올릴 수 없음 (manner_adj 무시), 닉네임은 정리해서 저장', () => {
  reset();
  const saved = [];
  ctx.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
  ctx.ContentService = { createTextOutput: s => ({ setMimeType: () => JSON.parse(s) }), MimeType: { JSON: 'json' } };
  const realGet = ctx.getSheet_; let head = ['submitted_at', 'status', 'name'];
  ctx.getSheet_ = type => ({ getLastColumn: () => head.length, getLastRow: () => 1,
    getRange: (r, c) => ({ getValues: () => [head], setValue(v) { return this; }, setFontWeight() { return this; }, setNumberFormat() { return this; }, setValues: v => saved.push(v[0]) }) });
  ctx.doPost({ postData: { contents: JSON.stringify({ form_type: 'local', name: 'A', manner_adj: '99', avatar: 'data:image/jpeg;base64,AAAA', nickname: 'Jay @jay.busan' }) } });
  ctx.getSheet_ = realGet;
  const row = saved[0], j = JSON.stringify(saved);
  assert(!j.includes('99') || !head.includes('manner_adj'), j);
  assert(!head.includes('manner_adj') && !head.includes('avatar'), head.join());
  assert(row.includes('Jay') && !j.includes('jay.busan'), j);
});

t('모집 마감: 글은 남고(closed), 같이 해요·댓글·약속 막힘, 글쓴이 답글은 됨, 다시 모집', () => {
  reset();
  assert(ctx.boardClose_({ token: TOK.T1, close: true }).ok);
  const p = posts().find(p => p.id === 'T1'); assert.strictEqual(p.closed, true, '게시판에 남음');
  assert.strictEqual(ctx.boardApply_({ token: TOK.L1, post_id: 'T1', message: 'hi' }).error, 'closed');
  assert.strictEqual(ctx.boardComment_({ token: TOK.L1, post_id: 'T1', text: 'hi' }).error, 'closed');
  assert(ctx.boardComment_({ token: TOK.T1, post_id: 'T1', text: 'Thanks all, closed!' }).ok, '글쓴이 답글');
  assert.strictEqual(board({ board: '1', t: TOK.L1 }).me.fit.T1, 'closed');
  assert.strictEqual(board({ board: '1', t: TOK.T1 }).me.closed, true);
  ctx.boardClose_({ token: TOK.T1, close: false });
  assert(!posts().find(p => p.id === 'T1').closed);
  assert.strictEqual(ctx.boardClose_({ token: 'nope_nope_nope_nope_nope', close: true }).error, 'invalid');
});

t('방 인원: 기본(여행인 = 일행+1, 현지인 = 1+최대 인원), 2/4처럼 채운 수', () => {
  reset();
  const ps = posts(), p = id => ps.find(x => x.id === id);
  assert.strictEqual(sq(p('T1').seats), '1/2');
  assert.strictEqual(sq(p('L1').seats), '1/3', 'max_group 2 → 1+2');
  assert.strictEqual(sq(p('L2').seats), '1/6', '5+ → 1+5');
  sheet.traveler.find(r => r.id === 'T1').room_size = '4';
  assert.strictEqual(sq(posts().find(x => x.id === 'T1').seats), '1/4');
});

t('참여: 신청 → 글쓴이 수락 → 같은 방끼리만 연락처, 다 차면 자동 마감, 나가면 다시 모집', () => {
  reset();
  assert(ctx.boardApply_({ token: TOK.L1, post_id: 'T1', message: '국밥 같이 가요! 카톡 jieun99' }).ok);
  let d = board({ board: '1', t: TOK.T1 }), t1 = d.posts.find(p => p.id === 'T1');
  assert.strictEqual(t1.requests.length, 1); assert.strictEqual(d.me.pending, 1);
  assert(!/jieun99/.test(t1.requests[0].message));
  assert(!JSON.stringify(t1).includes('010-1111-2222'), '수락 전엔 연락처 없음');
  assert(!board({ board: '1', t: TOK.L1 }).posts.find(p => p.id === 'T1').requests, '신청 목록은 글쓴이만');
  const aid = t1.requests[0].id;
  assert.strictEqual(ctx.boardJoinAnswer_({ token: TOK.L1, apply_id: aid, answer: 'accept' }).error, 'invalid', '신청자는 수락 못 함');
  assert(ctx.boardJoinAnswer_({ token: TOK.T1, apply_id: aid, answer: 'accept' }).ok);
  d = board({ board: '1', t: TOK.T1 }); t1 = d.posts.find(p => p.id === 'T1');
  assert.strictEqual(sq(t1.seats), '2/2'); assert(t1.closed && t1.full);
  assert.strictEqual(t1.members.length, 2);
  assert(/010-1111-2222/.test(t1.members[1].contact) && /jieun_busan/.test(t1.members[1].contact), '글쓴이는 참여자 연락처를 봄');
  const asL1 = board({ board: '1', t: TOK.L1 }).posts.find(p => p.id === 'T1');
  assert(/meilin_tw/.test(asL1.members[0].contact), '참여자도 글쓴이 연락처를 봄');
  assert.strictEqual(board({ board: '1', t: TOK.L1 }).me.status.T1, '참여');
  const pub = board({ board: '1' }).posts.find(p => p.id === 'T1');
  assert(!pub.members && !pub.requests && !JSON.stringify(pub).includes('meilin_tw'), '공개 게시판엔 연락처·참여자 없음');
  assert(!JSON.stringify(board({ board: '1', t: TOK.L5 })).includes('meilin_tw'), '다른 사람은 못 봄');
  assert.strictEqual(ctx.boardApply_({ token: TOK.L5, post_id: 'T1', message: 'hi' }).error, 'closed', '꽉 참');
  assert(ctx.boardComment_({ token: TOK.L1, post_id: 'T1', text: '내일 2시에 봬요!' }).ok, '참여자는 꽉 찬 방에도 댓글');
  assert.strictEqual(ctx.boardComment_({ token: TOK.L5, post_id: 'T1', text: 'hi' }).error, 'closed');
  // 나가면 다시 모집
  assert(ctx.boardLeave_({ token: TOK.L1, post_id: 'T1' }).ok);
  assert(!posts().find(p => p.id === 'T1').closed);
  assert(ctx.boardApply_({ token: TOK.L5, post_id: 'T1' }).ok);
});

t('거절·내보내기·방 크기·마감 우선', () => {
  reset();
  ctx.boardApply_({ token: TOK.L1, post_id: 'T1' });
  const aid = sheet.apply[0].id;
  assert(ctx.boardJoinAnswer_({ token: TOK.T1, apply_id: aid, answer: 'decline' }).ok);
  assert.strictEqual(ctx.boardApply_({ token: TOK.L1, post_id: 'T1' }).error, 'declined');
  assert.strictEqual(ctx.boardRoom_({ token: TOK.T1, size: 1 }).error, 'bad_size');
  assert(ctx.boardRoom_({ token: TOK.T1, size: 3 }).ok);
  const r5 = ctx.boardApply_({ token: TOK.L5, post_id: 'T1' }); assert(r5.ok, JSON.stringify(r5));
  const a5 = sheet.apply[1].id;
  ctx.boardJoinAnswer_({ token: TOK.T1, apply_id: a5, answer: 'accept' });
  assert.strictEqual(sq(posts().find(p => p.id === 'T1').seats), '2/3');
  assert.strictEqual(ctx.boardRoom_({ token: TOK.T1, size: 2 }).ok, true, '채운 수와 같게는 됨');
  assert.strictEqual(ctx.boardRoom_({ token: TOK.T1, size: 3 }).ok, true);
  assert(ctx.boardJoinAnswer_({ token: TOK.T1, apply_id: a5, answer: 'remove' }).ok);
  assert.strictEqual(sq(posts().find(p => p.id === 'T1').seats), '1/3');
  ctx.boardClose_({ token: TOK.T1, close: true });
  assert(posts().find(p => p.id === 'T1').closed && !posts().find(p => p.id === 'T1').full, '직접 마감');
});

t('모임 약속: 글쓴이만 정하고 참여자만 봄, 시간·장소 검사, 비우면 지움', () => {
  reset();
  const base = { token: TOK.T1, date: '2026-12-05', time: '14:00', place: '남포역 1번 출구', note: '국밥 → 국제시장' };
  assert.strictEqual(ctx.boardPlan_({ ...base, time: '22:00' }).error, 'bad_time');
  assert.strictEqual(ctx.boardPlan_({ ...base, date: '2026-12-20' }).error, 'bad_date', '여행 기간 밖');
  assert.strictEqual(ctx.boardPlan_({ ...base, place: 'my hotel lobby' }).error, 'unsafe');
  assert(ctx.boardPlan_(base).ok);
  ctx.boardApply_({ token: TOK.L1, post_id: 'T1' });
  assert(!board({ board: '1', t: TOK.L1 }).posts.find(p => p.id === 'T1').plan, '신청만 한 사람은 못 봄');
  ctx.boardJoinAnswer_({ token: TOK.T1, apply_id: sheet.apply[0].id, answer: 'accept' });
  assert.strictEqual(board({ board: '1', t: TOK.L1 }).posts.find(p => p.id === 'T1').plan.place, '남포역 1번 출구');
  assert(!JSON.stringify(board({ board: '1' })).includes('남포역 1번 출구'), '공개 안 됨');
  assert(ctx.boardPlan_({ token: TOK.T1 }).cleared);
  assert.strictEqual(board({ board: '1', t: TOK.T1 }).posts.find(p => p.id === 'T1').plan, null);
});

t('매너 하트: 참여가 확정되고 모임 날짜가 지나면 양쪽 +3', () => {
  reset();
  ctx.boardApply_({ token: TOK.L1, post_id: 'T1' });
  ctx.boardJoinAnswer_({ token: TOK.T1, apply_id: sheet.apply[0].id, answer: 'accept' });
  const byId = {}; sheet.traveler.concat(sheet.local).forEach(r => byId[r.id] = r);
  const before = ctx.boardPosts_(sheet.traveler, sheet.local, '2026-12-01', { apply: sheet.apply, byId, today: '2026-12-01' });
  assert.strictEqual(before.find(p => p.id === 'L1').manner, 50);
  const after = ctx.boardPosts_(sheet.traveler, sheet.local, '2026-12-06', { apply: sheet.apply, byId, today: '2026-12-06' });
  assert.strictEqual(after.find(p => p.id === 'L1').manner, 53);
  assert.strictEqual(after.find(p => p.id === 'T1').manner, 53);
});

t('로그인: 이메일 링크(대소문자 무시), 모르는 이메일도 같은 답, 1시간 3번 제한', () => {
  reset(); mails = []; cacheStore = {};
  const em = sheet.traveler.find(r => r.id === 'T1').email;
  assert.strictEqual(ctx.boardLogin_({ email: 'not-an-email' }).error, 'bad_email');
  const r0 = ctx.boardLogin_({ email: 'nobody@example.com' });
  assert(r0.ok && r0.sent && mails.length === 0, '등록 안 된 이메일도 같은 답, 메일은 안 감');
  const r1 = ctx.boardLogin_({ email: '  ' + em.toUpperCase() + ' ', lang: 'ko' });
  assert(r1.ok && mails.length === 1, JSON.stringify(r1));
  assert(mails[0].to === em.toLowerCase() && mails[0].htmlBody.includes('board.html?t=' + TOK.T1), mails[0].htmlBody);
  assert(/로그인/.test(mails[0].subject));
  ctx.boardLogin_({ email: em }); ctx.boardLogin_({ email: em });
  assert.strictEqual(ctx.boardLogin_({ email: em }).error, 'too_many');
  // 토큰이 없던 사람은 새로 만듦
  cacheStore = {}; mails = [];
  const t2 = sheet.traveler.find(r => r.id === 'T3'); delete t2.board_token;
  ctx.boardLogin_({ email: t2.email });
  assert(t2.board_token && mails[0].htmlBody.includes(t2.board_token));
});

t('프로필: 닉네임 바꾸기·사진(공개 게시판·댓글에 보임)·지우기, 잘못된 값 막기', () => {
  reset();
  const pic = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
  assert.strictEqual(ctx.boardProfile_({ token: 'nope_nope_nope_nope_nope', nickname: 'x' }).error, 'invalid');
  assert.strictEqual(ctx.boardProfile_({ token: TOK.L1, nickname: 'kakao: jieun99' }).error, 'bad_nick');
  assert(ctx.boardProfile_({ token: TOK.L1, nickname: '남포토박이', avatar: pic }).ok);
  assert.strictEqual(sheet.local.find(r => r.id === 'L1').avatar.length, pic.length, '2000자 넘어도 잘리지 않음');
  const p1 = posts().find(p => p.id === 'L1'); assert.strictEqual(p1.nick, '남포토박이'); assert.strictEqual(p1.avatar, pic);
  ctx.boardComment_({ token: TOK.L1, post_id: 'T1', text: '안녕하세요' });
  assert.strictEqual(board({ board: '1' }).posts.find(p => p.id === 'T1').comments[0].who.avatar, pic);
  assert.strictEqual(board({ board: '1', t: TOK.L1 }).me.avatar, pic);
  assert.strictEqual(ctx.boardProfile_({ token: TOK.L1, avatar: 'javascript:alert(1)' }).error, 'bad_photo');
  assert.strictEqual(ctx.boardProfile_({ token: TOK.L1, avatar: 'data:image/jpeg;base64,' + 'A'.repeat(40000) }).error, 'bad_photo');
  assert(ctx.boardProfile_({ token: TOK.L1, remove_avatar: true }).ok);
  assert(!posts().find(p => p.id === 'L1').avatar);
  assert(ctx.boardProfile_({ token: TOK.L1, nickname: '' }).ok, '비우면 자동 닉네임');
  assert(/^[A-Za-z]+ \d{2}$/.test(posts().find(p => p.id === 'L1').nick));
});

console.log(n + ' tests passed');
