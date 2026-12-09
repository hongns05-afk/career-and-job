// ws-common.js : 새 활동지 공용 도우미
//  - 학번 입력(숫자 5자리), 반려 사유 보여 주기와 이전 내용 불러오기
//  - 이 기기 임시 저장: 쓰는 내용을 자동으로 저장해 두었다가 새로고침해도 이어 쓰기
//  - 💾 중간 저장: 학번별로 Firebase에 저장해서 다음 시간에 어느 기기에서든 이어 쓰기
//  - 🖼️ 이미지로 저장: 제출 전에도 언제든 지금 화면을 PNG 한 장으로 저장
//  - 제출(같은 학번 중복 막기) 후 done-kit.js의 제출 완료 화면
//
// 활동지에서 쓰는 법:
//   const ws = await setupWorksheet({
//     unit: '3단원-2', subPath: 'worksheet3_2_submissions', midPath: 'worksheet3_2_drafts',
//     draftKey: 'worksheet3_2_draft', fileLabel: '플랫큐브',
//     collect: () => ({ ... }),            // 지금 쓴 내용을 객체로
//     fill: (state) => { ... },            // 객체 내용을 화면에 채우기
//     hasContent: (state) => true/false, // 이어 쓸 만한 내용이 있는지
//     check: () => '',                     // 제출 가능하면 '', 아니면 버튼에 보여 줄 안내 글
//     build: () => ({ summary, detail, blocks:[[제목, 내용], ...] }),  // 현황판에 보일 내용
//   });
//   입력이 바뀔 때마다 ws.changed() 를 불러 주세요.

const firebaseConfig = {
  apiKey: "AIzaSyB52DHJG7_ZDvUaZLzTc4raXE5ClU8ut9c",
  authDomain: "activity3-bcbca.firebaseapp.com",
  databaseURL: "https://activity3-bcbca-default-rtdb.firebaseio.com",
  projectId: "activity3-bcbca",
  storageBucket: "activity3-bcbca.firebasestorage.app",
  messagingSenderId: "698284558768",
  appId: "1:698284558768:web:8f8877735a2580af8a6e75"
};

const CSS = `
.ws-banner { display:none; padding:12px 15px; border-radius:12px; margin-bottom:16px; font-weight:bold; font-size:0.92rem; line-height:1.5; word-break:keep-all; }
.ws-banner.ws-rej { background:#fff7ed; border:2px solid #fb923c; color:#9a3412; }
.ws-banner.ws-mid { background:#ecfdf5; border:2px solid #34d399; color:#065f46; }
.ws-banner.ws-local { background:#eff6ff; border:2px solid #93c5fd; color:#1e3a8a; }
.ws-banner .ws-btns { display:flex; gap:8px; flex-wrap:wrap; margin-top:8px; }
.ws-banner button { padding:8px 14px; border:none; border-radius:8px; font-weight:bold; cursor:pointer; color:#fff; background:#2563eb; font-size:0.9rem; }
.ws-banner.ws-rej button { background:#ea580c; }
.ws-banner.ws-mid button { background:#059669; }
.ws-banner button.ws-plain { background:#94a3b8; }
.ws-tools { display:flex; gap:10px; flex-wrap:wrap; margin-top:24px; }
.ws-tools button { flex:1 1 200px; padding:13px; border:none; border-radius:10px; font-size:1rem; font-weight:bold; cursor:pointer; color:#fff; }
.ws-tools .ws-mid-btn { background:#059669; }
.ws-tools .ws-img-btn { background:#7c3aed; }
.ws-tools button:disabled { opacity:.6; cursor:wait; }
.ws-note { font-size:0.82rem; color:#64748b; text-align:center; margin-top:8px; word-break:keep-all; }
`;

const $ = (id) => document.getElementById(id);
const isId = (v) => /^[0-9]{5}$/.test(v || '');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export async function setupWorksheet(cfg) {
  const root = document.querySelector('.container');
  const idInput = $('studentNum');
  const submitBtn = $('submitBtn');
  const SUBMIT_TEXT = '활동지 제출하기';
  let DK = null;

  // ---------- 화면 준비 (안내 띠, 중간 저장·이미지 저장 버튼) ----------
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  const localBanner = el('div', 'ws-banner ws-local');
  const midBanner = el('div', 'ws-banner ws-mid');
  const rejBanner = el('div', 'ws-banner ws-rej');
  [localBanner, midBanner, rejBanner].forEach(b => b.setAttribute('data-nocapture', ''));
  const infoBox = idInput.closest('.student-info') || idInput;
  infoBox.after(localBanner, midBanner, rejBanner);

  const tools = el('div', 'ws-tools');
  tools.setAttribute('data-nocapture', '');
  const midBtn = el('button', 'ws-mid-btn', '💾 중간 저장 (다음 시간에 이어 쓰기)');
  const imgBtn = el('button', 'ws-img-btn', '🖼️ 이미지로 저장');
  midBtn.type = imgBtn.type = 'button';
  tools.append(midBtn, imgBtn);
  const note = el('div', 'ws-note');
  note.setAttribute('data-nocapture', '');
  note.innerHTML = '시간 안에 다 못 했다면 <b>중간 저장</b>을 누르세요. 다음 시간에 어느 기기에서든 학번만 넣으면 이어서 할 수 있어요.';
  submitBtn.before(tools, note);

  // ---------- 이 기기 임시 저장 ----------
  let submittedOk = false;
  let filling = false;
  function saveLocal() {
    if (submittedOk) return;
    try { localStorage.setItem(cfg.draftKey, JSON.stringify({ studentId: idInput.value, state: cfg.collect() })); } catch (e) { /* 저장 공간이 없어도 괜찮음 */ }
  }
  function clearLocal() { try { localStorage.removeItem(cfg.draftKey); } catch (e) {} }
  let localTimer = null;
  function saveLocalSoon() { clearTimeout(localTimer); localTimer = setTimeout(saveLocal, 600); }
  window.addEventListener('pagehide', saveLocal);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveLocal(); });

  function applyState(state) {
    filling = true;
    try { cfg.fill(state || {}); } finally { filling = false; }
    if (DK) DK.growAll();
    changed();
  }

  // 여러 학생이 같은 기기를 쓸 수 있으니, 바로 채우지 않고 먼저 물어봅니다.
  (function offerLocal() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(cfg.draftKey) || 'null'); } catch (e) {}
    if (!d || !d.state || !cfg.hasContent(d.state)) return;
    const who = isId(d.studentId) ? ` (학번 ${d.studentId})` : '';
    localBanner.textContent = `📝 이 기기에 하던 내용이 있어요${who}. 내가 하던 거라면 이어서 하세요.`;
    const btns = el('div', 'ws-btns');
    const go = el('button', '', '이어서 하기');
    const del = el('button', 'ws-plain', '지우고 새로 하기');
    go.type = del.type = 'button';
    go.addEventListener('click', () => {
      localBanner.style.display = 'none';
      if (isId(d.studentId) && !idInput.value) { idInput.value = d.studentId; onIdChange(); }
      applyState(d.state);
    });
    del.addEventListener('click', () => { localBanner.style.display = 'none'; clearLocal(); });
    btns.append(go, del);
    localBanner.appendChild(btns);
    localBanner.style.display = 'block';
  })();

  // ---------- 제출 버튼 상태 ----------
  function changed() {
    if (!filling) {
      if (localBanner.style.display === 'block' && cfg.hasContent(cfg.collect())) localBanner.style.display = 'none';
      saveLocalSoon();
    }
    if (submittedOk) return;
    const msg = !isId(idInput.value.trim()) ? '학번 5자리를 입력해 주세요' : cfg.check();
    submitBtn.disabled = !!msg;
    submitBtn.className = msg ? 'submit-btn' : 'submit-btn active';
    submitBtn.textContent = msg ? '제출하려면: ' + msg : SUBMIT_TEXT;
  }

  // ---------- 이미지로 저장 (제출 전에도 언제든) ----------
  try { DK = await import('./done-kit.js'); } catch (e) { console.warn('done-kit.js 불러오기 실패', e); }
  if (DK) DK.initAutoGrow(root);

  imgBtn.addEventListener('click', async () => {
    if (!DK || !DK.saveImage) { alert('이미지 저장 기능을 불러오지 못했어요. 화면 캡처를 이용해 주세요.'); return; }
    const label = imgBtn.textContent;
    imgBtn.disabled = true;
    imgBtn.textContent = '저장 중...';
    try {
      DK.addMirrors(root);
      await DK.saveImage(root, cfg.fileLabel + '_' + (idInput.value.trim() || '학번') + '.png');
    } catch (err) {
      console.error(err);
      alert('이미지 저장에 실패했어요. 화면 캡처를 이용해 주세요.');
    } finally {
      DK.removeMirrors(root);
      imgBtn.disabled = false;
      imgBtn.textContent = label;
    }
  });

  // ---------- Firebase ----------
  let fb = null;
  try {
    const appMod = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js");
    const dbMod = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
    fb = { ...appMod, ...dbMod };
  } catch (e) {
    alert('인터넷 연결을 확인해 주세요. (제출과 중간 저장 기능을 불러오지 못했어요)');
  }
  const db = fb ? fb.getDatabase(fb.initializeApp(firebaseConfig)) : null;

  function permissionHelp(err) {
    const msg = String(err && (err.code || err.message) || '');
    return /permission/i.test(msg)
      ? '\n\n(데이터베이스가 이 활동지의 저장을 막고 있어요. 선생님께 알려 주세요: Firebase 규칙에 ' + cfg.subPath + ', ' + cfg.midPath + ' 추가 필요)'
      : '';
  }

  let kit = null;
  if (DK && db) {
    kit = DK.createDoneKit({
      db, path: cfg.subPath, root,
      getFileName: () => cfg.fileLabel + '_' + (idInput.value.trim() || '학번'),
      onReopen: () => { submittedOk = false; changed(); }
    });
  }

  // ---------- 학번 입력: 반려 확인 / 중간 저장 확인 ----------
  let token = 0;
  async function onIdChange() {
    idInput.value = idInput.value.replace(/[^0-9]/g, '').slice(0, 5);
    changed();
    const id = idInput.value;
    const my = ++token;
    rejBanner.style.display = 'none';
    midBanner.style.display = 'none';
    if (!isId(id) || !db) return;

    try {
      const snap = await fb.get(fb.ref(db, cfg.midPath + '/' + id));
      if (my === token && snap.exists()) {
        const d = snap.val();
        midBanner.textContent = `💾 ${d.savedAt || '지난 시간'}에 중간 저장한 내용이 있어요.`;
        const btns = el('div', 'ws-btns');
        const go = el('button', '', '이어서 하기');
        go.type = 'button';
        go.addEventListener('click', () => {
          midBanner.style.display = 'none';
          localBanner.style.display = 'none';
          applyState(d.state);
        });
        btns.appendChild(go);
        midBanner.appendChild(btns);
        midBanner.style.display = 'block';
      }
    } catch (e) { /* 확인에 실패해도 활동에는 영향 없음 */ }

    try {
      const snap = await fb.get(fb.ref(db, cfg.subPath));
      if (my !== token || !snap.exists()) return;
      const mine = Object.values(snap.val()).filter(it => it.studentId === id || it.studentInfo === id);
      const hasActive = mine.some(it => it.status !== 'rejected');
      const rej = mine.filter(it => it.status === 'rejected').sort((a, b) => (b.rejectedAt || 0) - (a.rejectedAt || 0))[0];
      if (!hasActive && rej) {
        rejBanner.textContent = '↩️ 선생님이 제출을 반려했어요. ' + (rej.rejectReason ? '사유: ' + rej.rejectReason + ' — ' : '') + '내용을 고쳐서 다시 제출해 주세요.';
        const btns = el('div', 'ws-btns');
        const go = el('button', '', '📝 이전에 한 내용 불러오기');
        go.type = 'button';
        go.addEventListener('click', () => { rejBanner.style.display = 'none'; applyState(rej.state); });
        btns.appendChild(go);
        rejBanner.appendChild(btns);
        rejBanner.style.display = 'block';
      }
    } catch (e) { /* 같은 이유로 무시 */ }
  }
  idInput.addEventListener('input', onIdChange);

  // ---------- 💾 중간 저장 ----------
  midBtn.addEventListener('click', async () => {
    const id = idInput.value.trim();
    if (!isId(id)) { alert('중간 저장을 하려면 먼저 학번 5자리를 입력해 주세요.'); idInput.focus(); return; }
    if (!db) { alert('인터넷 연결을 확인해 주세요.'); return; }
    const label = midBtn.textContent;
    midBtn.disabled = true;
    midBtn.textContent = '저장 중...';
    try {
      await fb.set(fb.ref(db, cfg.midPath + '/' + id), {
        studentId: id, state: cfg.collect(),
        savedAt: new Date().toLocaleString('ko-KR'), timestamp: Date.now()
      });
      midBanner.style.display = 'none';
      alert('💾 중간 저장했어요!\n다음 시간에 학번 ' + id + '을(를) 입력하면 "이어서 하기"가 나타나요.');
      midBtn.textContent = '✅ 중간 저장했어요';
      setTimeout(() => { midBtn.textContent = label; }, 3000);
    } catch (err) {
      midBtn.textContent = label;
      alert('중간 저장 중 오류가 났어요: ' + err.message + permissionHelp(err));
    }
    midBtn.disabled = false;
  });

  // ---------- 제출 ----------
  submitBtn.addEventListener('click', async () => {
    if (submitBtn.disabled) return;
    const id = idInput.value.trim();
    if (!isId(id)) { alert('학번은 숫자 5자리로 입력해 주세요. (예: 10305)'); return; }
    if (!db) { alert('인터넷 연결을 확인해 주세요.'); return; }
    submitBtn.disabled = true;
    submitBtn.textContent = '제출 중... 🚀';
    try {
      const snap = await fb.get(fb.ref(db, cfg.subPath));
      if (snap.exists() && Object.values(snap.val()).some(it => (it.studentId === id || it.studentInfo === id) && it.status !== 'rejected')) {
        alert('이미 해당 학번으로 제출된 데이터가 있어요!\n내용을 고쳐야 한다면 선생님께 반려를 요청해 주세요.');
        submitBtn.disabled = false;
        submitBtn.textContent = SUBMIT_TEXT;
        return;
      }
      const newRef = fb.push(fb.ref(db, cfg.subPath));
      await fb.set(newRef, {
        unit: cfg.unit, studentInfo: id, studentId: id,
        ...cfg.build(), state: cfg.collect(),
        submittedAt: new Date().toLocaleString('ko-KR'), timestamp: Date.now()
      });
      submittedOk = true;
      clearTimeout(localTimer);
      clearLocal();
      midBanner.style.display = 'none';
      try { await fb.remove(fb.ref(db, cfg.midPath + '/' + id)); } catch (_) { /* 중간 저장이 없어도 괜찮음 */ }
      submitBtn.textContent = '제출 완료 ✅';
      submitBtn.className = 'submit-btn';
      if (kit) kit.show(newRef.key);
      else { alert('제출이 완료되었습니다!'); location.href = 'index.html'; }
    } catch (err) {
      console.error(err);
      alert('제출 중 오류가 났어요: ' + err.message + permissionHelp(err));
      submitBtn.disabled = false;
      submitBtn.textContent = SUBMIT_TEXT;
    }
  });

  if (idInput.value) onIdChange(); else changed();
  return { changed };
}
