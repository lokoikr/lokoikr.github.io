// LoKo.i 게시판(Apps Script) 테스트: Code.gs를 가짜 구글 서비스·가짜 시트 위에서 실행
// 회원(이메일 인증 + 사진 + 동의) → 자유 글(날짜·여행인/현지인·지도 지역) → 참여 신청·방·댓글·매너 하트
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('✓', name); };

const root = path.join(__dirname, '..');
const TODAY = '2026-12-01';
const ctx = { console, JSON, Date, Math, String, Object, Array, RegExp, parseInt, parseFloat, Infinity, isNaN };
let uuid = 0, mails = [], cacheStore = {};
const crypto = require('crypto');
ctx.Utilities = { formatDate: () => TODAY, getUuid: () => 'uuid-' + String(++uuid).padStart(28, '0'),
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  computeDigest: (alg, v) => [...crypto.createHash(alg).update(v, 'utf8').digest()], base64Encode: b => Buffer.from(b).toString('base64') };
ctx.LanguageApp = { translate: (text, from, to) => '[' + to + '] ' + text };
ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: () => 'ADMIN' }) };
ctx.MailApp = { sendEmail: m => mails.push(m) };
ctx.CacheService = { getScriptCache: () => ({ get: k => cacheStore[k] || null, put: (k, v) => { cacheStore[k] = v; },
  getAll: ks => Object.fromEntries(ks.map(k => [k, cacheStore[k] == null ? null : cacheStore[k]])), putAll: o => Object.assign(cacheStore, o), removeAll: ks => ks.forEach(k => delete cacheStore[k]), remove: k => { delete cacheStore[k]; } }) };
ctx.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
ctx.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => JSON.parse(s) }) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'apps-script/Code.gs'), 'utf8'), ctx);

// 가짜 시트: id = 탭 첫 글자 + 줄 번호 (M2, P2 …)
let sheet;
const PIC = 'data:image/jpeg;base64,' + 'A'.repeat(400);
function reset() { sheet = { member: [], post: [], apply: [], comment: [] }; mails = []; cacheStore = {}; }
ctx.rows_ = type => sheet[type].map(r => ({ ...r }));
ctx.appendRow_ = (type, row) => { const id = type[0].toUpperCase() + (sheet[type].length + 2); sheet[type].push({ id, ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, String(v)])) }); return id; };
ctx.setCell_ = (type, id, h, v) => { sheet[type].find(r => r.id === id)[h] = String(v); };
const J = x => JSON.parse(JSON.stringify(x)); // vm 객체 → 일반 객체

// 도우미: 가입을 마친 회원
function member(name, extra) {
  const id = 'M' + (sheet.member.length + 2), token = 'tok_' + name.padEnd(24, 'x');
  sheet.member.push({ id, joined_at: '2026-11-30 10:00', status: '정상', email: name + '@mail.com', token, nickname: name, avatar: PIC, contact: 'kakao ' + name,
    country: 'kr', agree_privacy: 'Yes', agree_safety: 'Yes', agree_adult: 'Yes', ...extra });
  return { id, token };
}
const GOOD = { kind: 'traveler', cat: 'meal', title: '돼지국밥 같이 먹어요', body: '남포동에서 점심 같이 드실 분! 12/5 오후 2시쯤.', date_from: '2026-12-05', date_to: '2026-12-07', lat: 35.0979, lng: 129.0300, radius: 1200, room_size: 3 };
const write = (tok, extra) => J(ctx.boardPost_({ token: tok, ...GOOD, ...extra }));
// 사진 번호(av) → 사진으로 되돌림 (화면이 하는 것과 같게)
function unpack(d) { const f = w => { if (w && w.av != null) { w.avatar = d.avatars[w.av]; delete w.av; } }; (d.posts || []).forEach(p => { f(p.author); (p.comments || []).forEach(c => f(c.who)); (p.requests || []).forEach(r => f(r.who)); (p.members || []).forEach(m => f(m.who)); (p.people || []).forEach(m => f(m.who)); }); return d; }
const board = (tok, lang) => unpack(J(ctx.board_({ board: '1', lang: lang || 'ko', t: tok || '' })));
const find = (b, id) => b.posts.find(p => p.id === id);

t('연락처 지우기: 이메일·@아이디·전화·메신저 ID·링크. 날짜·시간은 남김', () => {
  const s = ctx.scrubContacts_('mail me a.b@gmail.com, IG @jieun.busan, 010-1234-5678, +886 912 345 678, kakao: jieun99, see https://x.com/a');
  assert(!/gmail|jieun|1234|912|jieun99|x\.com/.test(s), s);
  assert(!/jieun99/.test(ctx.scrubContacts_('카톡 jieun99 로 연락 주세요')));
  ['2026-12-05 14:00 남포역', '12/5~12/7, 2026.12.05 - 2026.12.07', 'I want to line up for milmyeon', 'Room for 4 people'].forEach(x => assert.strictEqual(ctx.scrubContacts_(x), x));
});

const REG = { username: 'mei_tw', password: 'busan2026', email: ' Mei@Mail.com ', nickname: 'Busan Mei', avatar: PIC, contact: 'LINE meimei', country: 'tw', bio: '부산 바다 좋아하는 대만 사람이에요. LINE: meimei', agree_privacy: true, agree_safety: true, agree_adult: true, lang: 'zh' };
const reg = x => J(ctx.boardRegister_({ ...REG, ...x }));
const linkCode = (m, k) => m.htmlBody.match(new RegExp(k + '=([\\w]+)'))[1];

t('회원가입: 아이디·비밀번호·이메일·사진·동의 검사 → 인증 메일. 비밀번호는 해시로만 저장', () => {
  reset();
  [[{ username: 'ab' }, 'bad_id'], [{ username: '1abc' }, 'bad_id'], [{ password: 'short1' }, 'bad_pw'], [{ password: 'onlyletters' }, 'bad_pw'], [{ password: 'mei_tw', username: 'mei_tw' }, 'bad_pw'],
   [{ email: 'nope' }, 'bad_email'], [{ country: '' }, 'need_country'], [{ country: 'Taiwan' }, 'need_country'], [{ bio: 'looking for a girlfriend' }, 'bad_bio'], [{ nickname: '010-1234-5678' }, 'bad_nick'], [{ avatar: '' }, 'need_photo'], [{ agree_adult: false }, 'need_agree']]
    .forEach(([x, e]) => assert.strictEqual(reg(x).error, e, JSON.stringify(x)));
  assert.deepStrictEqual(reg({}), { ok: true, sent: true });
  const m = sheet.member[0];
  assert.strictEqual(m.status, '대기'); assert.strictEqual(m.username, 'mei_tw'); assert.strictEqual(m.email, 'mei@mail.com');
  assert(!JSON.stringify(m).includes('busan2026'), '비밀번호 원문 저장 안 함'); assert.strictEqual(m.country, 'tw'); assert(!/meimei/.test(m.bio), '소개에서 연락처 지움'); assert(m.pw_hash.length > 20 && m.pw_salt);
  assert.strictEqual(mails.length, 1); assert(/驗證/.test(mails[0].subject)); assert(mails[0].htmlBody.includes('?verify='));
  assert.strictEqual(reg({ email: 'x@mail.com' }).error, 'id_taken');
  assert.strictEqual(reg({ username: 'MEI_TW', email: 'z@mail.com' }).error, 'id_taken', '대소문자 구분 없음');
});

t('로그인: 메일 인증 전엔 안 됨 → 인증 링크 → 아이디·이메일로 로그인, 틀리면 15분에 5번까지', () => {
  reset(); reg({});
  assert.strictEqual(J(ctx.boardLogin_({ id: 'mei_tw', password: 'busan2026' })).error, 'not_verified');
  assert(board(sheet.member[0].token).bad_token, '인증 전 토큰은 못 씀');
  assert.strictEqual(J(ctx.boardVerify_({ code: 'x'.repeat(30) })).error, 'bad_code');
  const v = J(ctx.boardVerify_({ code: linkCode(mails[0], 'verify') }));
  assert(v.ok && v.token); assert.strictEqual(sheet.member[0].status, '정상'); assert(sheet.member[0].verified_at);
  assert.strictEqual(board(v.token).me.complete, true); assert.strictEqual(board(v.token).me.nick, 'Busan Mei');
  assert.strictEqual(J(ctx.boardLogin_({ id: ' MEI_TW ', password: 'busan2026' })).token, v.token);
  assert.strictEqual(J(ctx.boardLogin_({ id: 'mei@mail.com', password: 'busan2026' })).token, v.token);
  for (let i = 0; i < 5; i++) assert.strictEqual(J(ctx.boardLogin_({ id: 'mei_tw', password: 'wrong999' })).error, 'wrong');
  assert.strictEqual(J(ctx.boardLogin_({ id: 'mei_tw', password: 'busan2026' })).error, 'locked');
  assert.strictEqual(J(ctx.boardLogin_({ id: 'nobody', password: 'busan2026' })).error, 'wrong');
  assert.strictEqual(reg({ username: 'another', email: 'mei@mail.com' }).error, 'email_taken');
});

t('아이디 찾기·비밀번호 찾기: 메일로만 알려 주고, 새 비밀번호를 정하면 다른 기기 로그인은 풀림', () => {
  reset(); reg({}); const tok0 = J(ctx.boardVerify_({ code: linkCode(mails[0], 'verify') })).token;
  assert.deepStrictEqual(J(ctx.boardFindId_({ email: 'nobody@mail.com' })), { ok: true, sent: true });
  assert.strictEqual(mails.length, 1, '없는 이메일엔 메일 안 보냄(답은 같음)');
  ctx.boardFindId_({ email: 'MEI@mail.com', lang: 'ko' }); assert(mails[1].htmlBody.includes('mei_tw')); assert(/아이디/.test(mails[1].subject));
  ctx.boardResetRequest_({ id: 'mei_tw', lang: 'en' });
  const code = linkCode(mails[2], 'reset');
  assert.strictEqual(J(ctx.boardReset_({ code, password: 'abc' })).error, 'bad_pw');
  const r = J(ctx.boardReset_({ code, password: 'newpass77' }));
  assert(r.ok && r.token && r.token !== tok0);
  assert(board(tok0).bad_token, '예전 토큰은 풀림');
  assert.strictEqual(J(ctx.boardReset_({ code, password: 'newpass77' })).error, 'bad_code', '링크는 한 번만');
  assert.strictEqual(J(ctx.boardLogin_({ id: 'mei_tw', password: 'newpass77' })).token, r.token);
  // 1시간 지난 링크
  assert.strictEqual(J(ctx.boardResetRequest_({ id: 'mei_tw' })).error, 'too_many', '같은 이메일 메일은 1시간 3번까지');
  cacheStore = {}; ctx.boardResetRequest_({ id: 'mei_tw' }); sheet.member[0].reset_at = String(Date.now() - 2 * 3600e3);
  assert.strictEqual(J(ctx.boardReset_({ code: linkCode(mails[3], 'reset'), password: 'newpass88' })).error, 'bad_code');
});

t('예전(비밀번호 없는) 회원: 비밀번호 찾기에서 아이디와 비밀번호를 새로 정함', () => {
  reset(); const a = member('amy');
  assert.strictEqual(J(ctx.boardLogin_({ id: 'amy@mail.com', password: 'whatever1' })).error, 'no_pw');
  assert(board(a.token).me.complete, '예전 토큰은 그대로 씀');
  ctx.boardResetRequest_({ id: 'amy@mail.com' });
  const code = linkCode(mails[0], 'reset');
  assert.strictEqual(J(ctx.boardReset_({ code, password: 'amypass11' })).error, 'bad_id');
  const r = J(ctx.boardReset_({ code, username: 'amy_busan', password: 'amypass11' }));
  assert(r.ok); assert.strictEqual(J(ctx.boardLogin_({ id: 'amy_busan', password: 'amypass11' })).token, r.token);
});

t('프로필에서 비밀번호 바꾸기: 지금 비밀번호가 맞아야 함', () => {
  reset(); reg({}); const tok = J(ctx.boardVerify_({ code: linkCode(mails[0], 'verify') })).token;
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, password_old: 'nope1234', password_new: 'another22' })).error, 'wrong_pw');
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, password_old: 'busan2026', password_new: 'short' })).error, 'bad_pw');
  assert(ctx.boardProfile_({ token: tok, password_old: 'busan2026', password_new: 'another22' }).ok);
  assert(ctx.boardLogin_({ id: 'mei_tw', password: 'another22' }).ok);
  const g = J(ctx.doGet({ parameter: { key: 'ADMIN' } }));
  assert(!/pw_hash|pw_salt|verify_code|reset_code|"token"/.test(JSON.stringify(g.members)), '관리 화면에도 비밀번호 값 없음');
});

t('가입 마무리(예전 회원): 사진 + 필수 동의 3개가 있어야 정상 회원', () => {
  reset(); member('new', { status: '대기', avatar: '', nickname: '', country: '', agree_privacy: '', agree_safety: '', agree_adult: '' });
  const tok = sheet.member[0].token;
  assert.strictEqual(board(tok).me.complete, false);
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, avatar: PIC, agree_privacy: true, agree_safety: true })).error, 'need_agree');
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, agree_privacy: true, agree_safety: true, agree_adult: true })).error, 'need_photo');
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, avatar: 'data:text/html;base64,AAAA', agree_privacy: true, agree_safety: true, agree_adult: true })).error, 'bad_photo');
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, nickname: '010-1234-5678', avatar: PIC, agree_privacy: true, agree_safety: true, agree_adult: true })).error, 'bad_nick');
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, nickname: 'Busan Mei', avatar: PIC, agree_privacy: true, agree_safety: true, agree_adult: true })).error, 'need_country', '국가 필수');
  assert(ctx.boardProfile_({ token: tok, nickname: 'Busan Mei', avatar: PIC, contact: 'LINE meimei', country: 'TW', agree_privacy: true, agree_safety: true, agree_adult: true }).ok);
  const m = sheet.member[0];
  assert.strictEqual(m.status, '정상'); assert.strictEqual(m.agree_adult, 'Yes'); assert(m.agreed_at);
  const me = board(tok).me; assert.strictEqual(me.complete, true); assert.strictEqual(me.nick, 'Busan Mei');
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, remove_avatar: true })).error, 'need_photo', '사진은 지울 수 없고 바꾸기만');
  assert.strictEqual(sheet.member[0].country, 'tw');
  assert.strictEqual(J(ctx.boardProfile_({ token: tok, country: '' })).error, 'need_country', '국가는 비울 수 없음');
  assert(ctx.boardProfile_({ token: tok, nickname: '', bio: '국밥 좋아해요' }).ok);
  assert.strictEqual(board(tok).me.bio, '국밥 좋아해요');
  assert(/^[A-Za-z]+ \d\d$/.test(board(tok).me.nick), '빈 닉네임 → 자동 닉네임');
});

t('글쓰기: 가입을 마쳐야 하고, 내용 검사', () => {
  reset(); member('half', { avatar: '' });
  assert.strictEqual(write(sheet.member[0].token).error, 'need_setup');
  const a = member('amy');
  assert.strictEqual(write('bad_token_xxxxxxxxxxxxxx').error, 'invalid');
  [[{ kind: 'guide' }, 'bad_kind'], [{ title: 'a' }, 'bad_title'], [{ body: 'hi' }, 'bad_body'],
   [{ date_from: '2026-11-20', date_to: '2026-11-25' }, 'bad_dates'], [{ date_from: '2026-12-05', date_to: '2026-12-04' }, 'bad_dates'],
   [{ date_from: '2026-12-05', date_to: '2027-02-20' }, 'bad_dates'], [{ date_from: '2026-02-30' }, 'bad_dates'],
   [{ lat: 37.56, lng: 126.97 }, 'bad_area'], [{ lat: '' }, 'bad_area'], [{ body: '같이 데이트 할 분 구해요 진지하게' }, 'blocked']]
    .forEach(([x, e]) => assert.strictEqual(write(a.token, x).error, e, JSON.stringify(x)));
  const r = write(a.token, { body: '국밥 먹어요. 카톡 amy99 / 010-2222-3333 연락 주세요', room_size: 99 });
  assert(r.ok); assert.strictEqual(r.id, 'P2');
  const p = sheet.post[0];
  assert(!/amy99|2222/.test(p.body), p.body);
  assert.strictEqual(p.area, 'jung'); assert.strictEqual(p.room_size, '4', '이상한 인원은 4'); assert.strictEqual(p.member_id, a.id);
  assert.strictEqual(write(a.token, { lat: 35.1587, lng: 129.1604 }).id, 'P3');
  assert.strictEqual(sheet.post[1].area, 'haeundae');
  assert.strictEqual(write(a.token, { date_from: '2026-12-01', date_to: '' }).ok, true, '하루짜리(끝 날짜 없음)도 됨');
});

t('글쓰기: 하루 5개, 모집 중인 글 5개까지', () => {
  reset(); const a = member('amy');
  for (let i = 0; i < 5; i++) assert(write(a.token).ok);
  assert.strictEqual(write(a.token).error, 'limit');
  reset(); const b = member('bob');
  for (let i = 0; i < 5; i++) { write(b.token); sheet.post[i].created_at = '2026-11-2' + i; }
  assert.strictEqual(write(b.token).error, 'too_many_posts');
  sheet.post[0].closed = 'Yes';
  assert(write(b.token).ok, '하나를 마감하면 다시 쓸 수 있음');
});

t('게시판: 공개 글엔 이메일·토큰·연락처가 없고, 제목·내용은 보는 사람 언어로 번역(저장본 재사용)', () => {
  reset(); const a = member('amy', { email: 'amy@secret.com', contact: 'kakao amy_k' }); write(a.token);
  const b = board('', 'en'), p = find(b, 'P2');
  assert.strictEqual(p.title, '[en] 돼지국밥 같이 먹어요'); assert.strictEqual(p.title_src, GOOD.title);
  assert.strictEqual(p.kind, 'traveler'); assert.strictEqual(p.area, 'jung'); assert.strictEqual(p.radius, 1200);
  assert.strictEqual(p.author.nick, 'amy'); assert.strictEqual(p.author.manner, 50); assert.strictEqual(p.author.avatar, PIC);
  assert.strictEqual(p.seats.filled + '/' + p.seats.cap, '1/3');
  const s = JSON.stringify(b);
  assert(!/secret\.com|tok_amy|amy_k|member_id|M2/.test(s), s.slice(0, 300));
  assert.strictEqual(sheet.post[0].title_en, '[en] 돼지국밥 같이 먹어요');
  ctx.LanguageApp.translate = () => { throw new Error('no more calls'); };
  assert.strictEqual(find(board('', 'en'), 'P2').title, '[en] 돼지국밥 같이 먹어요');
  ctx.LanguageApp.translate = (text, from, to) => '[' + to + '] ' + text;
});

t('게시판: 정지·미완료 회원 글, 내린 글(본인만), 삭제 글, 끝난 지 30일 넘은 글은 안 보임', () => {
  reset(); const a = member('amy'), b = member('bob');
  write(a.token); write(a.token); write(a.token); write(b.token);
  ctx.boardPostStatus_({ token: a.token, id: 'P3', op: 'hide' });
  ctx.boardPostStatus_({ token: a.token, id: 'P4', op: 'delete' });
  assert.deepStrictEqual(board('').posts.map(p => p.id).sort(), ['P2', 'P5']);
  const mine = board(a.token).posts.map(p => p.id).sort();
  assert.deepStrictEqual(mine, ['P2', 'P3', 'P5']); assert(find(board(a.token), 'P3').hidden);
  sheet.member[1].status = '정지';
  assert.deepStrictEqual(board('').posts.map(p => p.id), ['P2']);
  sheet.member[1].status = '정상'; sheet.post[3].date_from = '2026-10-01'; sheet.post[3].date_to = '2026-10-31';
  assert(!find(board(''), 'P5'), '30일 지난 글');
  sheet.post[3].date_to = '2026-11-20';
  assert(find(board(''), 'P5').closed, '끝난 글은 마감으로 남음');
  assert.strictEqual(J(ctx.boardPostStatus_({ token: b.token, id: 'P2', op: 'hide' })).error, 'invalid', '남의 글');
});

t('방: 참여 신청 → 글쓴이 수락 → 같은 방끼리만 연락처, 다 차면 마감, 나가면 다시 모집', () => {
  reset(); const a = member('amy'), b = member('bob'), c = member('cho'), d = member('dan');
  write(a.token, { room_size: 3 });
  assert.strictEqual(J(ctx.boardApply_({ token: a.token, post_id: 'P2' })).error, 'own');
  assert(ctx.boardApply_({ token: b.token, post_id: 'P2', message: '저도 국밥 좋아해요! 010-9999-8888' }).ok);
  assert.strictEqual(J(ctx.boardApply_({ token: b.token, post_id: 'P2' })).dup, true);
  assert(!/9999/.test(sheet.apply[0].message));
  let pa = find(board(a.token), 'P2');
  assert.strictEqual(pa.requests.length, 1); assert.strictEqual(pa.requests[0].who.nick, 'bob');
  assert.strictEqual(board(a.token).me.pending, 1);
  assert(!find(board(b.token), 'P2').members, '수락 전엔 연락처 없음');
  assert(ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A2', answer: 'accept' }).ok);
  const pb = find(board(b.token), 'P2');
  assert.deepStrictEqual(pb.members.map(m => m.contact), ['kakao amy', 'kakao bob']);
  assert.strictEqual(board(b.token).me.status.P2, '참여');
  assert(!find(board(c.token), 'P2').members, '방 밖 사람');
  assert(!/kakao/.test(JSON.stringify(board(''))));
  assert(ctx.boardApply_({ token: c.token, post_id: 'P2' }).ok);
  assert(ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A3', answer: 'accept' }).ok);
  const full = find(board(''), 'P2');
  assert.strictEqual(full.seats.filled + '/' + full.seats.cap, '3/3'); assert(full.closed && full.full);
  assert.strictEqual(J(ctx.boardApply_({ token: d.token, post_id: 'P2' })).error, 'full');
  assert(ctx.boardLeave_({ token: c.token, post_id: 'P2' }).ok);
  assert(!find(board(''), 'P2').closed, '나가면 다시 모집');
  assert(ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A2', answer: 'remove' }).ok);
  assert.strictEqual(J(ctx.boardApply_({ token: b.token, post_id: 'P2' })).error, 'declined', '내보낸 사람은 다시 못 들어옴');
  assert.strictEqual(J(ctx.boardJoinAnswer_({ token: b.token, apply_id: 'A2', answer: 'accept' })).error, 'invalid', '글쓴이만');
});

t('글쓴이 마감·다시 모집, 수정(번역 지움, 인원은 지금보다 작게 못 함)', () => {
  reset(); const a = member('amy'), b = member('bob'), c = member('cho'); write(a.token, { room_size: 4 });
  ctx.boardApply_({ token: b.token, post_id: 'P2' }); ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A2', answer: 'accept' });
  ctx.boardPostStatus_({ token: a.token, id: 'P2', op: 'close' });
  assert(find(board(''), 'P2').closed_manual);
  assert.strictEqual(J(ctx.boardApply_({ token: c.token, post_id: 'P2' })).error, 'closed');
  ctx.boardPostStatus_({ token: a.token, id: 'P2', op: 'reopen' });
  assert(!find(board(''), 'P2').closed);
  board('', 'en'); assert(sheet.post[0].title_en);
  assert(write(a.token, { id: 'P2', title: '국밥 + 국제시장', lat: 35.1587, lng: 129.1604 }).ok);
  assert.strictEqual(sheet.post.length, 1); assert.strictEqual(sheet.post[0].title, '국밥 + 국제시장');
  assert.strictEqual(sheet.post[0].title_en, ''); assert.strictEqual(sheet.post[0].area, 'haeundae'); assert(sheet.post[0].edited_at);
  assert.strictEqual(write(a.token, { id: 'P2', room_size: 2, title: '국밥 + 국제시장' }).ok, true);
  ctx.boardApply_({ token: c.token, post_id: 'P2' });
  assert.strictEqual(write(b.token, { id: 'P2' }).error, 'invalid', '남의 글은 못 고침');
});

t('모임 약속: 글쓴이만, 날짜·시간(07~21시)·공개 장소', () => {
  reset(); const a = member('amy'), b = member('bob'); write(a.token);
  const plan = x => J(ctx.boardPlan_({ token: a.token, post_id: 'P2', date: '2026-12-05', time: '14:00', place: '남포역 1번 출구', ...x }));
  assert.strictEqual(plan({ date: '2026-11-30' }).error, 'bad_date');
  assert.strictEqual(plan({ time: '22:00' }).error, 'bad_time');
  assert.strictEqual(plan({ place: '해운대 호텔 로비' }).error, 'unsafe');
  assert.strictEqual(plan({ place: '' }).error, 'bad_place');
  assert.strictEqual(J(ctx.boardPlan_({ token: b.token, post_id: 'P2', date: '2026-12-05', time: '14:00', place: '남포역' })).error, 'invalid');
  assert(plan({}).ok);
  ctx.boardApply_({ token: b.token, post_id: 'P2' }); ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A2', answer: 'accept' });
  assert.strictEqual(find(board(b.token), 'P2').plan.place, '남포역 1번 출구');
  assert(!find(board(''), 'P2').plan);
  assert(ctx.boardPlan_({ token: a.token, post_id: 'P2' }).cleared);
});

t('댓글: 가입 마친 사람, 마감 글은 방 사람만, 글쓴이 표시·번역·신고 2번 숨김', () => {
  reset(); const a = member('amy'), b = member('bob'), c = member('cho'), d = member('dan'); write(a.token, { room_size: 2 });
  const half = member('half', { avatar: '' }).token;
  assert.strictEqual(J(ctx.boardComment_({ token: half, post_id: 'P2', text: '안녕하세요' })).error, 'need_setup');
  assert(ctx.boardComment_({ token: b.token, post_id: 'P2', text: '몇 시에 만나요? 카톡 bob12' }).ok);
  assert(ctx.boardComment_({ token: a.token, post_id: 'P2', text: '2시요!' }).ok);
  assert.strictEqual(J(ctx.boardComment_({ token: c.token, post_id: 'P2', text: '같이 데이트해요' })).error, 'blocked');
  let cm = find(board(b.token, 'en'), 'P2').comments;
  assert.strictEqual(cm.length, 2); assert(!/bob12/.test(cm[0].src)); assert(cm[0].mine); assert(cm[1].author && !cm[0].author);
  assert(cm[0].text.startsWith('[en]'));
  ctx.boardApply_({ token: b.token, post_id: 'P2' }); ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A2', answer: 'accept' });
  assert.strictEqual(J(ctx.boardComment_({ token: c.token, post_id: 'P2', text: '자리 있나요' })).error, 'closed');
  assert.strictEqual(board(c.token).me.cc.P2, 'closed'); assert.strictEqual(board(b.token).me.cc.P2, 'ok');
  ctx.boardCommentReport_({ token: c.token, comment_id: 'C3' }); ctx.boardCommentReport_({ token: c.token, comment_id: 'C3' });
  assert.strictEqual(sheet.comment[1].status, '보임', '한 사람은 한 번');
  ctx.boardCommentReport_({ token: d.token, comment_id: 'C3' });
  assert.strictEqual(sheet.comment[1].status, '숨김(신고)');
  assert.strictEqual(J(ctx.boardCommentHide_({ token: c.token, comment_id: 'C2' })).error, 'invalid');
  assert(ctx.boardCommentHide_({ token: a.token, comment_id: 'C2' }).ok); assert.strictEqual(sheet.comment[0].status, '숨김(글쓴이)');
  assert.strictEqual(find(board(''), 'P2').comments.length, 0);
});

t('매너 하트: 50 시작, 같이 만난 방(날짜 지남) 양쪽 +3, 신고 −1, 신고 숨김 −2, 관리자 조정', () => {
  reset(); const a = member('amy'), b = member('bob'), c = member('cho'), d = member('dan');
  write(a.token, { date_from: '2026-12-01', date_to: '2026-12-01' });
  ctx.boardApply_({ token: b.token, post_id: 'P2' }); ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A2', answer: 'accept' });
  assert.strictEqual(board(b.token).me.manner, 50, '오늘 모임은 아직');
  sheet.post[0].date_to = '2026-11-30';
  assert.strictEqual(board(b.token).me.manner, 53); assert.strictEqual(board(a.token).me.manner, 53);
  sheet.post[0].date_to = '2026-12-03';
  ctx.boardComment_({ token: c.token, post_id: 'P2', text: '질문 있어요' }) ;
  sheet.post[0].closed = '';
  write(b.token); ctx.boardComment_({ token: c.token, post_id: 'P3', text: '질문 있어요' });
  ctx.boardCommentReport_({ token: a.token, comment_id: 'C2' }); ctx.boardCommentReport_({ token: d.token, comment_id: 'C2' });
  assert.strictEqual(board(c.token).me.manner, 46, '신고 2건 −2, 숨김 −2');
  assert.strictEqual(J(ctx.adminMember_({ key: 'bad', member_id: c.id, delta: -10 })).error, 'key');
  assert.strictEqual(J(ctx.adminMember_({ key: 'ADMIN', member_id: c.id, delta: -10 })).manner, 36);
  assert.strictEqual(board(c.token).posts[0].author.manner >= 0, true);
});

t('관리 화면: 키가 있어야 하고, 토큰은 안 내보냄. 글 숨기기·회원 정지', () => {
  reset(); const a = member('amy'); write(a.token);
  const g = J(ctx.doGet({ parameter: { key: 'ADMIN' } }));
  assert.strictEqual(g.members.length, 1); assert(!('token' in g.members[0])); assert.strictEqual(g.members[0].email, 'amy@mail.com'); assert.strictEqual(g.posts[0].seats.cap, 3);
  assert.strictEqual(J(ctx.doGet({ parameter: { key: 'nope' } })).service, 'LoKo.i board');
  assert(ctx.adminPost_({ key: 'ADMIN', post_id: 'P2' }).ok); assert.strictEqual(board('').posts.length, 0);
  ctx.adminPost_({ key: 'ADMIN', post_id: 'P2', show: true }); assert.strictEqual(board('').posts.length, 1);
  ctx.adminMember_({ key: 'ADMIN', member_id: a.id, status: '정지' });
  assert.strictEqual(board('').posts.length, 0); assert(board(a.token).bad_token, '정지되면 로그인 풀림');
});

t('doPost: 모르는 요청은 저장하지 않음', () => {
  reset();
  assert.deepStrictEqual(J(ctx.doPost({ postData: { contents: JSON.stringify({ name: 'x', form_type: 'traveler' }) } })), { ok: false, error: 'unknown action' });
  assert.strictEqual(J(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'board_signup', email: 'z@z.co' }) } })).error, 'unknown action', '예전 메일 링크 가입은 없앰');
  assert.strictEqual(J(ctx.doPost({ postData: { contents: JSON.stringify({ ...REG, action: 'board_register' }) } })).ok, true);
  assert.strictEqual(sheet.member.length, 1); assert.strictEqual(sheet.post.length, 0);
});

t('속도: 로그인 안 한 목록은 캐시에서, 무엇이든 바뀌면 캐시를 지움. 같은 사진은 한 번만 보냄', () => {
  reset(); const a = member('amy'); write(a.token); write(a.token);
  const raw = J(ctx.board_({ board: '1', lang: 'ko' }));
  assert.strictEqual(raw.avatars.length, 1, '같은 사람 사진은 한 번'); assert.strictEqual(raw.posts[0].author.av, 0); assert(!raw.posts[0].author.avatar);
  let reads = 0; const orig = ctx.rows_; ctx.rows_ = type => { reads++; return orig(type); };
  const g1 = J(ctx.doGet({ parameter: { board: '1', lang: 'ko' } })); const r1 = reads;
  const g2 = J(ctx.doGet({ parameter: { board: '1', lang: 'ko' } }));
  assert(r1 > 0); assert.strictEqual(reads, r1, '두 번째는 시트를 안 읽음'); assert.deepStrictEqual(g1, g2);
  ctx.doPost({ postData: { contents: JSON.stringify({ action: 'board_post_status', token: a.token, id: 'P2', op: 'close' }) } });
  const g3 = J(ctx.doGet({ parameter: { board: '1', lang: 'ko' } }));
  assert(reads > r1, '글이 바뀌면 다시 읽음'); assert(g3.posts.find(p => p.id === 'P2').closed);
  J(ctx.doGet({ parameter: { board: '1', lang: 'ko', t: a.token } })); const r3 = reads;
  J(ctx.doGet({ parameter: { board: '1', lang: 'ko', t: a.token } }));
  assert(reads > r3, '로그인한 사람 목록은 캐시 안 씀(내 정보·연락처가 들어 있어서)');
  ctx.rows_ = orig;
});

t('조회수: 글쓴이 본인은 안 셈, 같은 사람은 6시간에 한 번, 로그인 안 한 사람은 기기 id로', () => {
  reset(); const a = member('amy'), b = member('bob'); write(a.token);
  assert.strictEqual(J(ctx.boardView_({ post_id: 'P2', token: a.token })).own, true);
  assert(ctx.boardView_({ post_id: 'P2', token: b.token }).ok);
  assert.strictEqual(J(ctx.boardView_({ post_id: 'P2', token: b.token })).dup, true);
  assert(ctx.boardView_({ post_id: 'P2', vid: 'device-123456' }).ok);
  assert.strictEqual(J(ctx.boardView_({ post_id: 'P2', vid: 'x' })).error, 'invalid');
  assert.strictEqual(board('').posts[0].views, 2);
  assert.strictEqual(board('').members_n, 2);
  // 조회 때문에 목록 캐시는 1분에 한 번만 지움
  ctx.doGet({ parameter: { board: '1', lang: 'ko' } }); assert(cacheStore['board:ko:n'], '캐시 있음');
  assert.strictEqual(cacheStore['viewbump'], '1', '방금 조회로 1분 표시가 있음');
  ctx.doPost({ postData: { contents: JSON.stringify({ action: 'board_view', post_id: 'P2', vid: 'device-999999' }) } });
  assert(cacheStore['board:ko:n'], '1분 안의 조회는 캐시를 안 지움');
  delete cacheStore['viewbump'];
  ctx.doPost({ postData: { contents: JSON.stringify({ action: 'board_view', post_id: 'P2', vid: 'device-888888' }) } });
  assert(!cacheStore['board:ko:n'], '1분 지나면 지워서 새 조회수가 보임');
});

t('글: 만나는 시간(07~21시, 선택)·장소(공개 장소, 선택)', () => {
  reset(); const a = member('amy');
  assert.strictEqual(write(a.token, { meet_time: '22:30' }).error, 'bad_time');
  assert.strictEqual(write(a.token, { meet_time: '6:00' }).error, 'bad_time');
  assert.strictEqual(write(a.token, { place: '해운대 호텔 로비' }).error, 'unsafe');
  assert(write(a.token, { meet_time: '14:00', place: '남포역 1번 출구' }).ok);
  assert(write(a.token).ok, '시간·장소 없이도 됨');
  const b = board('');
  assert.strictEqual(find(b, 'P2').time, '14:00'); assert.strictEqual(find(b, 'P2').place, '남포역 1번 출구');
  assert(!find(b, 'P3').time && !find(b, 'P3').place);
});

t('댓글 → 참여자로 추가: 글쓴이만 고름, 끌려온 사람은 나가기, 스스로 나간 뒤엔 그 댓글로 다시 못 끌어옴', () => {
  reset(); const a = member('amy'), b = member('bob', { bio: '러닝 좋아해요' }), c = member('cho'), d = member('dan');
  write(a.token, { room_size: 3 });
  ctx.boardComment_({ token: b.token, post_id: 'P2', text: '저 참여하고 싶어요!' });          // C2
  ctx.boardComment_({ token: a.token, post_id: 'P2', text: '환영해요' });                    // C3
  ctx.boardComment_({ token: c.token, post_id: 'P2', text: '저도요' });                      // C4
  ctx.boardComment_({ token: d.token, post_id: 'P2', text: '저도 갈래요' });                  // C5
  assert.strictEqual(J(ctx.boardAddMember_({ token: c.token, comment_id: 'C2' })).error, 'invalid', '글쓴이만');
  assert.strictEqual(J(ctx.boardAddMember_({ token: a.token, comment_id: 'C3' })).error, 'own');
  assert(ctx.boardAddMember_({ token: a.token, comment_id: 'C2' }).ok);
  assert.strictEqual(J(ctx.boardAddMember_({ token: a.token, comment_id: 'C2' })).dup, true);
  let pub = find(board(''), 'P2');
  assert.deepStrictEqual(pub.people.map(x => x.who.nick), ['bob'], '참여자는 공개 목록에');
  assert.strictEqual(pub.people[0].who.bio, '러닝 좋아해요'); assert.strictEqual(pub.people[0].who.avatar, PIC);
  assert(!/kakao/.test(JSON.stringify(pub)), '공개 목록엔 연락처 없음');
  assert(pub.comments.find(x => x.id === 'C2').member);
  assert.deepStrictEqual(find(board(b.token), 'P2').members.map(m => m.contact), ['kakao amy', 'kakao bob'], '같은 방은 연락처');
  assert.strictEqual(board(b.token).me.status.P2, '참여');
  assert(ctx.boardAddMember_({ token: a.token, comment_id: 'C4' }).ok);
  assert.strictEqual(J(ctx.boardAddMember_({ token: a.token, comment_id: 'C5' })).error, 'full', '3/3');
  assert(ctx.boardLeave_({ token: b.token, post_id: 'P2' }).ok, '끌려온 사람도 나가기');
  assert.strictEqual(J(ctx.boardAddMember_({ token: a.token, comment_id: 'C2' })).error, 'left', '스스로 나가면 같은 댓글로 다시 못 끌어옴');
  assert(find(board(a.token), 'P2').comments.find(x => x.id === 'C2').left);
  assert(ctx.boardAddMember_({ token: a.token, comment_id: 'C5' }).ok, '자리가 나면 다른 사람');
  assert(ctx.boardJoinAnswer_({ token: a.token, apply_id: 'A4', answer: 'remove' }).ok, '글쓴이는 내보내기');
  assert.deepStrictEqual(find(board(''), 'P2').people.map(x => x.who.nick), ['cho']);
});

t('대댓글: 댓글에만 한 단계, 같은 글, 숨긴 댓글엔 안 됨', () => {
  reset(); const a = member('amy'), b = member('bob'); write(a.token); write(a.token);
  ctx.boardComment_({ token: b.token, post_id: 'P2', text: '몇 시예요?' });                   // C2
  assert(ctx.boardComment_({ token: a.token, post_id: 'P2', text: '2시요', parent_id: 'C2' }).ok);   // C3
  assert.strictEqual(J(ctx.boardComment_({ token: b.token, post_id: 'P2', text: '네', parent_id: 'C3' })).error, 'bad_parent', '답글에 답글 X');
  assert.strictEqual(J(ctx.boardComment_({ token: b.token, post_id: 'P3', text: '네', parent_id: 'C2' })).error, 'bad_parent', '다른 글');
  assert.strictEqual(J(ctx.boardComment_({ token: b.token, post_id: 'P2', text: '네', parent_id: 'C99' })).error, 'bad_parent');
  const cm = find(board(''), 'P2').comments;
  assert.strictEqual(cm.find(x => x.id === 'C3').parent, 'C2'); assert(!cm.find(x => x.id === 'C2').parent);
  ctx.boardCommentHide_({ token: b.token, comment_id: 'C2' });
  assert.strictEqual(J(ctx.boardComment_({ token: a.token, post_id: 'P2', text: '또', parent_id: 'C2' })).error, 'bad_parent');
});

t('큰 사진: 목록엔 작은 사진 + pid만, 누르면 ?photo= 로 받음. 사진 바꾸면 같이 바뀜', () => {
  reset(); const a = member('amy');
  const BIG = 'data:image/jpeg;base64,' + 'B'.repeat(30000), BIG2 = 'data:image/jpeg;base64,' + 'C'.repeat(30000);
  assert(ctx.boardProfile_({ token: a.token, avatar: PIC, photo: BIG }).ok);
  write(a.token); const w = find(board(''), 'P2').author;
  assert.strictEqual(w.pid, 'M2'); assert(!JSON.stringify(board('')).includes('BBBB'), '목록엔 큰 사진 없음');
  assert.strictEqual(J(ctx.doGet({ parameter: { photo: 'M2' } })).photo, BIG);
  assert(ctx.boardProfile_({ token: a.token, avatar: PIC, photo: BIG2 }).ok);
  assert.strictEqual(J(ctx.doGet({ parameter: { photo: 'M2' } })).photo, BIG2, '캐시도 바뀜');
  assert(ctx.boardProfile_({ token: a.token, avatar: PIC }).ok);
  assert(!find(board(''), 'P2').author.pid, '큰 사진 없이 바꾸면 비움');
  assert.strictEqual(J(ctx.doGet({ parameter: { photo: 'M9' } })).ok, false);
  assert(!J(ctx.doGet({ parameter: { key: 'ADMIN' } })).members[0].photo, '관리 화면엔 안 실음');
});

console.log(n + ' tests passed');
