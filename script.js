/* ============================================================
   SDLE Practice Simulation — script.js
   Vanilla JS single-page exam engine.
   ============================================================ */
'use strict';

/* ---------------- Data ---------------- */
const BANK = (window.SDLE_QUESTIONS || []).filter(q => q.question);
const SCORED = BANK.filter(q => q.type === 'mcq' && q.answer !== null);
const SUBJ_ICONS = {
  'Dental Anatomy and Histology':'🦷','Periodontics':'🪥','Endodontics':'🔬',
  'Oral Pathology and Medicine':'🧫','Radiology and Diagnostic Sciences':'🩻',
  'Prosthodontics':'👑','Orthodontics':'🦿','Pediatric Dentistry':'🧒',
  'Operative Dentistry':'🛠️','Oral Surgery':'🔪','Oral Diagnosis':'🩺',
  'Dental Materials':'🧪','Community Dentistry':'🌍','Pharmacology':'💊',
  'Medical Emergencies':'🚑','Infection Control':'🧼','Ethics':'⚖️','General Dentistry':'🦷'
};
const ALL_SUBJECTS = [...new Set(BANK.map(q => q.subject))].sort();
const PASS_MARK = 60;

/* ---------------- Persistent state ---------------- */
const store = {
  load(){ try { return JSON.parse(localStorage.getItem('sdle_v1')) || {}; } catch(e){ return {}; } },
  save(){ localStorage.setItem('sdle_v1', JSON.stringify(S)); }
};
const S = Object.assign({
  attempts: [], bookmarks: [], notes: {}, wrongBank: [],
  answeredIds: [], streak: { last: null, count: 0 },
  daily: { date: null, done: 0, goal: 30 }, theme: null
}, store.load());

/* ---------------- Router ---------------- */
function go(view, sub){
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = document.getElementById('view-' + view);
  if (el) el.classList.add('active');
  document.querySelectorAll('[data-nav]').forEach(b =>
    b.classList.toggle('active', b.dataset.nav === view));
  document.getElementById('navLinks').classList.remove('open');
  window.scrollTo({ top: 0 });
  if (view === 'home') renderHome();
  if (view === 'subjects') renderSubjects();
  if (view === 'dashboard') renderDashboard();
  if (view === 'learn' && sub) learnTab(sub);
}
function toggleMenu(){ document.getElementById('navLinks').classList.toggle('open'); }
function learnTab(t){
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  document.querySelectorAll('.learn-pane').forEach(p => p.classList.add('hidden'));
  document.getElementById('learn-' + t).classList.remove('hidden');
}

/* ---------------- Theme ---------------- */
function applyTheme(){
  const t = S.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = t;
  document.getElementById('themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
}
function toggleTheme(){
  S.theme = (document.documentElement.dataset.theme === 'dark') ? 'light' : 'dark';
  store.save(); applyTheme();
}

/* ---------------- Home ---------------- */
function renderHome(){
  const st = document.getElementById('homeStats');
  st.innerHTML = [
    [BANK.length.toLocaleString(), 'Questions'],
    [ALL_SUBJECTS.length, 'Subjects'],
    [PASS_MARK + '%', 'Passing Score'],
    ['~1 min', 'Per Question'],
    ['3 Levels', 'Difficulty']
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');

  const seen = S.answeredIds.length;
  const pct = Math.round(seen / BANK.length * 100);
  document.getElementById('homeProgress').innerHTML =
    `<p><b>${seen.toLocaleString()}</b> of <b>${BANK.length.toLocaleString()}</b> questions attempted (${pct}%)</p>
     <div class="subj-bar"><i style="width:${pct}%"></i></div>`;

  const rec = S.attempts.slice(-4).reverse();
  document.getElementById('homeRecent').innerHTML = rec.length
    ? rec.map(a => `<div class="hist-row"><span>${a.mode} · ${a.total} Q</span>
        <span class="hist-score ${a.percent >= PASS_MARK ? 'pass' : 'fail'}">${a.percent}%</span></div>`).join('')
    : '<p class="page-sub">No attempts yet — start your first exam!</p>';

  updateDaily(0);
  document.getElementById('homeStreak').innerHTML =
    `<div class="big-number">${S.streak.count} 🔥</div><p>day streak</p>
     <p>Today: <b>${S.daily.done}/${S.daily.goal}</b> questions</p>
     <div class="subj-bar"><i style="width:${Math.min(100, S.daily.done / S.daily.goal * 100)}%"></i></div>`;
  document.getElementById('mockTag').textContent =
    Math.min(300, SCORED.length) + ' Q · ' + Math.min(300, SCORED.length) + ' min';
}

/* ---------------- Subjects ---------------- */
function renderSubjects(){
  const counts = {};
  BANK.forEach(q => counts[q.subject] = (counts[q.subject] || 0) + 1);
  const mastery = subjectMastery();
  document.getElementById('subjectsGrid').innerHTML = ALL_SUBJECTS.map(s => {
    const m = mastery[s];
    const pct = m ? Math.round(m.correct / m.total * 100) : 0;
    return `<div class="subj-card glass" onclick="startSubject('${s.replace(/'/g, "\\'")}')">
      <span class="subj-icon">${SUBJ_ICONS[s] || '🦷'}</span>
      <h4>${s}</h4>
      <div class="subj-meta">${counts[s]} questions${m ? ' · ' + pct + '% mastery' : ''}</div>
      <div class="subj-bar"><i style="width:${pct}%"></i></div>
    </div>`;
  }).join('');
}
function subjectMastery(){
  const m = {};
  S.attempts.forEach(a => Object.entries(a.bySubject || {}).forEach(([s, v]) => {
    m[s] = m[s] || { correct: 0, total: 0 };
    m[s].correct += v.correct; m[s].total += v.total;
  }));
  return m;
}

/* ================= EXAM ENGINE ================= */
let EX = null;   // active exam state
let timerInt = null;

function shuffle(a){ a = a.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function buildExam(cfg){
  let pool = cfg.pool || (cfg.includeRecall ? BANK : SCORED);
  if (cfg.subjects && cfg.subjects.length) pool = pool.filter(q => cfg.subjects.includes(q.subject));
  if (cfg.difficulty && cfg.difficulty.length < 3) pool = pool.filter(q => cfg.difficulty.includes(q.difficulty));
  if (!pool.length){ alert('No questions match this selection.'); return; }
  const qs = shuffle(pool).slice(0, cfg.count || pool.length);
  EX = {
    cfg, qs, i: 0,
    answers: new Array(qs.length).fill(null),   // option index chosen
    submitted: new Array(qs.length).fill(false),
    selfMark: new Array(qs.length).fill(null),  // for recall questions
    flags: new Set(), times: new Array(qs.length).fill(0),
    startedAt: Date.now(), qStart: Date.now(),
    remaining: cfg.minutes ? cfg.minutes * 60 : null, totalTime: cfg.minutes ? cfg.minutes * 60 : null,
    paused: false, finished: false
  };
  go('exam'); renderPalette(); renderQ(); startTimer();
}

function quickStart(mode){
  if (mode === 'practice')
    buildExam({ mode: 'Practice', feedback: true, includeRecall: true, count: 30, minutes: 0 });
  if (mode === 'timed')
    buildExam({ mode: 'Timed', feedback: false, count: 50, minutes: 50 });
  if (mode === 'mock'){
    const n = Math.min(300, SCORED.length);
    buildExam({ mode: 'Mock SDLE', feedback: false, count: n, minutes: n });
  }
}
function startSubject(s){
  buildExam({ mode: 'Practice · ' + s, feedback: true, includeRecall: true, subjects: [s], count: 30, minutes: 0 });
}
function startBookmarked(){
  const pool = BANK.filter(q => S.bookmarks.includes(q.id));
  if (!pool.length) return alert('No bookmarked questions yet.');
  buildExam({ mode: 'Bookmarked Review', feedback: true, pool, count: pool.length, minutes: 0 });
}
function startWrongBank(){
  const pool = BANK.filter(q => S.wrongBank.includes(q.id));
  if (!pool.length) return alert('No incorrect questions saved yet.');
  buildExam({ mode: 'Incorrect Review', feedback: true, pool, count: pool.length, minutes: 0 });
}
function openCustom(){
  const p = document.getElementById('customPanel');
  p.classList.remove('hidden');
  const box = document.getElementById('customSubjects');
  if (!box.children.length)
    box.innerHTML = ALL_SUBJECTS.map(s =>
      `<button class="chip on" data-s="${s}">${SUBJ_ICONS[s] || ''} ${s}</button>`).join('');
  box.querySelectorAll('.chip').forEach(c => c.onclick = () => c.classList.toggle('on'));
  document.querySelectorAll('#customDiff .chip').forEach(c => c.onclick = () => c.classList.toggle('on'));
  p.scrollIntoView({ behavior: 'smooth' });
}
function startCustom(){
  const subjects = [...document.querySelectorAll('#customSubjects .chip.on')].map(c => c.dataset.s);
  const difficulty = [...document.querySelectorAll('#customDiff .chip.on')].map(c => c.dataset.d);
  const count = +document.getElementById('customCount').value;
  const minutes = +document.getElementById('customTime').value;
  const feedback = document.getElementById('customFeedback').checked;
  const includeRecall = document.getElementById('customRecall').checked;
  buildExam({ mode: 'Custom', subjects, difficulty, count, minutes, feedback, includeRecall });
}

/* ---------- rendering a question ---------- */
function curQ(){ return EX.qs[EX.i]; }

function renderQ(){
  const q = curQ();
  EX.qStart = Date.now();
  document.getElementById('exQnum').textContent = `Q ${EX.i + 1}/${EX.qs.length}`;
  document.getElementById('exSubject').textContent = q.subject;
  document.getElementById('exDiff').textContent = q.difficulty;
  document.getElementById('exProgress').style.width =
    (EX.answers.filter((a, i) => a !== null || EX.selfMark[i] !== null).length / EX.qs.length * 100) + '%';
  document.getElementById('qText').textContent = q.question || '(image question)';
  document.getElementById('qImages').innerHTML =
    (q.images || []).map(im => `<img src="${im}" alt="Question image" loading="lazy" onclick="this.classList.toggle('zoomed')">`).join('');

  const box = document.getElementById('qOptions');
  const fb = document.getElementById('qFeedback');
  fb.classList.add('hidden'); fb.innerHTML = '';

  if (q.type === 'recall'){
    renderRecall(q, box);
  } else {
    box.innerHTML = q.options.map((o, idx) => `
      <button class="opt" role="radio" data-i="${idx}" onclick="chooseOpt(${idx})">
        <span class="letter">${'ABCDE'[idx]}</span><span>${escapeHtml(o)}</span>
      </button>`).join('');
    restoreOptState();
  }
  document.getElementById('bookmarkBtn').textContent = S.bookmarks.includes(q.id) ? '★' : '☆';
  document.getElementById('bookmarkBtn').classList.toggle('on', S.bookmarks.includes(q.id));
  document.getElementById('flagBtn').classList.toggle('on', EX.flags.has(EX.i));
  document.getElementById('btnPrev').disabled = EX.i === 0;
  const submitted = EX.submitted[EX.i];
  document.getElementById('btnSubmit').textContent =
    (EX.cfg.feedback && !submitted && q.type === 'mcq') ? 'Submit Answer'
    : (EX.i === EX.qs.length - 1 ? 'Finish' : 'Next Question');
  renderPalette();
}

function renderRecall(q, box){
  const revealed = EX.submitted[EX.i];
  const ansText = q.options.length ? q.options.map((o,i)=>'• '+o).join('\n') : '(answer not recorded in source file)';
  box.innerHTML = revealed
    ? `<div class="q-feedback"><h4>Recorded answer</h4>
        <div class="fb-sec" style="white-space:pre-wrap">${escapeHtml(ansText)}</div>
        ${q.explanation ? `<div class="fb-sec"><b>Notes:</b> ${escapeHtml(q.explanation)}</div>` : ''}
        <div class="fb-sec"><b>Self-assessment:</b>
          <button class="btn btn-ghost" onclick="selfMark(true)">✅ I knew it</button>
          <button class="btn btn-ghost" onclick="selfMark(false)">❌ I missed it</button>
          ${EX.selfMark[EX.i] === true ? ' <b>Marked correct</b>' : EX.selfMark[EX.i] === false ? ' <b>Marked incorrect</b>' : ''}
        </div></div>`
    : `<p class="page-sub">Recall question — think of your answer, then reveal.</p>
       <button class="btn btn-primary recall-reveal" onclick="revealRecall()">Show Answer</button>`;
}
function revealRecall(){ EX.submitted[EX.i] = true; markSeen(curQ().id); renderQ(); }
function selfMark(ok){
  EX.selfMark[EX.i] = ok;
  const id = curQ().id;
  if (!ok && !S.wrongBank.includes(id)) S.wrongBank.push(id);
  if (ok) S.wrongBank = S.wrongBank.filter(x => x !== id);
  store.save(); renderQ();
}

function restoreOptState(){
  const chosen = EX.answers[EX.i];
  const q = curQ();
  document.querySelectorAll('.opt').forEach(el => {
    const idx = +el.dataset.i;
    el.classList.toggle('selected', idx === chosen);
    if (EX.submitted[EX.i] && EX.cfg.feedback){
      el.disabled = true;
      if (idx === q.answer) el.classList.add('correct');
      else if (idx === chosen) el.classList.add('wrong');
    }
  });
  if (EX.submitted[EX.i] && EX.cfg.feedback) showFeedback();
}

function chooseOpt(idx){
  if (EX.submitted[EX.i] && EX.cfg.feedback) return;
  EX.answers[EX.i] = idx;
  markSeen(curQ().id);
  if (!EX.cfg.feedback){          // timed style: select silently
    document.querySelectorAll('.opt').forEach(el =>
      el.classList.toggle('selected', +el.dataset.i === idx));
    renderPalette();
    document.getElementById('exProgress').style.width =
      (EX.answers.filter(a => a !== null).length / EX.qs.length * 100) + '%';
  } else {
    document.querySelectorAll('.opt').forEach(el =>
      el.classList.toggle('selected', +el.dataset.i === idx));
  }
}

function submitOrNext(){
  const q = curQ();
  if (EX.cfg.feedback && q.type === 'mcq' && !EX.submitted[EX.i]){
    if (EX.answers[EX.i] === null) return alert('Select an answer first.');
    EX.submitted[EX.i] = true;
    EX.times[EX.i] += (Date.now() - EX.qStart) / 1000;
    const ok = EX.answers[EX.i] === q.answer;
    if (!ok && !S.wrongBank.includes(q.id)) S.wrongBank.push(q.id);
    if (ok) S.wrongBank = S.wrongBank.filter(x => x !== q.id);
    updateDaily(1); store.save();
    restoreOptState();
    return;
  }
  if (EX.i === EX.qs.length - 1) confirmFinish(); else nextQ();
}

function showFeedback(){
  const q = curQ();
  const ok = EX.answers[EX.i] === q.answer;
  const fb = document.getElementById('qFeedback');
  fb.classList.remove('hidden');
  fb.classList.toggle('bad', !ok);
  const correctTxt = q.answer !== null ? `${'ABCDE'[q.answer]}. ${q.options[q.answer]}` : 'Not recorded';
  fb.innerHTML = `
    <h4>${ok ? '✅ Correct!' : '❌ Incorrect'}</h4>
    <div class="fb-sec"><b>Correct answer:</b> ${escapeHtml(correctTxt)}</div>
    ${q.explanation ? `<div class="fb-sec"><b>Explanation & clinical reasoning:</b> ${escapeHtml(q.explanation)}</div>` : ''}
    <div class="fb-sec"><b>Reference:</b> Community-recalled answer (Mar–June 2026 file, p.${q.page}). Verify against your standard textbook before relying on it.</div>
    <div class="fb-sec"><b>Learning tip:</b> ${ok
      ? 'Reinforce it — explain out loud why the distractors are wrong.'
      : 'Add this to your review list and re-attempt it in 2 days; spaced repetition fixes exactly this kind of miss.'}</div>`;
}

/* ---------- navigation ---------- */
function nextQ(){ saveQTime(); if (EX.i < EX.qs.length - 1){ EX.i++; renderQ(); } }
function prevQ(){ saveQTime(); if (EX.i > 0){ EX.i--; renderQ(); } }
function jumpQ(i){ saveQTime(); EX.i = i; renderQ(); }
function saveQTime(){ if (EX && !EX.submitted[EX.i]) EX.times[EX.i] += (Date.now() - EX.qStart) / 1000; }
function toggleFlag(){ EX.flags.has(EX.i) ? EX.flags.delete(EX.i) : EX.flags.add(EX.i); renderQ(); }
function toggleBookmark(){
  const id = curQ().id;
  S.bookmarks.includes(id) ? S.bookmarks = S.bookmarks.filter(x => x !== id) : S.bookmarks.push(id);
  store.save(); renderQ();
}
function renderPalette(){
  document.getElementById('palette').innerHTML = EX.qs.map((q, i) => {
    const cls = ['pq'];
    if (i === EX.i) cls.push('current');
    else if (EX.answers[i] !== null || EX.selfMark[i] !== null || (q.type==='recall' && EX.submitted[i])) cls.push('answered');
    if (EX.flags.has(i)) cls.push('flagged');
    return `<button class="${cls.join(' ')}" onclick="jumpQ(${i})" aria-label="Question ${i + 1}">${i + 1}</button>`;
  }).join('');
}

/* ---------- notes ---------- */
function openNote(){
  document.getElementById('noteText').value = S.notes[curQ().id] || '';
  document.getElementById('noteModal').classList.remove('hidden');
}
function saveNote(){
  const t = document.getElementById('noteText').value.trim();
  if (t) S.notes[curQ().id] = t; else delete S.notes[curQ().id];
  store.save(); closeModal('noteModal');
}
function closeModal(id){ document.getElementById(id).classList.add('hidden'); }

/* ---------- timer ---------- */
function startTimer(){
  clearInterval(timerInt);
  const ring = document.getElementById('ringFg');
  ring.style.strokeDasharray = 107;
  timerInt = setInterval(() => {
    if (!EX || EX.paused || EX.finished) return;
    if (EX.remaining !== null){
      EX.remaining--;
      if (EX.remaining <= 0){ finishExam(); return; }
      document.getElementById('exTimer').textContent = fmtTime(EX.remaining);
      const frac = EX.remaining / EX.totalTime;
      ring.style.strokeDashoffset = 107 * (1 - frac);
      ring.style.stroke = frac < .1 ? 'var(--bad)' : frac < .25 ? 'var(--warn)' : 'var(--teal)';
    } else {
      document.getElementById('exTimer').textContent = fmtTime(Math.floor((Date.now() - EX.startedAt) / 1000));
    }
  }, 1000);
  document.getElementById('exTimer').textContent = EX.remaining !== null ? fmtTime(EX.remaining) : '00:00';
}
function fmtTime(s){
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}
function togglePause(){
  EX.paused = !EX.paused;
  document.getElementById('pauseBtn').textContent = EX.paused ? '▶' : '⏸';
  document.getElementById('qCard').style.opacity = EX.paused ? .25 : 1;
  document.getElementById('qCard').style.pointerEvents = EX.paused ? 'none' : 'auto';
}
function toggleFullscreen(){
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
}

/* ---------- finishing ---------- */
function confirmFinish(){
  const un = EX.answers.filter((a, i) => a === null && EX.qs[i].type === 'mcq').length;
  if (un > 0 && !confirm(`${un} question(s) unanswered. Finish anyway?`)) return;
  finishExam();
}
function finishExam(){
  if (!EX || EX.finished) return;
  EX.finished = true; saveQTime(); clearInterval(timerInt);
  const bySubject = {};
  let correct = 0, incorrect = 0, skipped = 0, scoredTotal = 0, answeredCt = 0;
  EX.qs.forEach((q, i) => {
    let res = null;
    if (q.type === 'mcq' && q.answer !== null){
      scoredTotal++;
      if (EX.answers[i] === null) { skipped++; res = 'skip'; }
      else { answeredCt++; if (EX.answers[i] === q.answer){ correct++; res = 'ok'; } else { incorrect++; res = 'no'; if (!S.wrongBank.includes(q.id)) S.wrongBank.push(q.id); } }
    } else if (EX.selfMark[i] !== null){
      scoredTotal++; answeredCt++;
      if (EX.selfMark[i]){ correct++; res = 'ok'; } else { incorrect++; res = 'no'; }
    }
    if (res){
      bySubject[q.subject] = bySubject[q.subject] || { correct: 0, total: 0 };
      bySubject[q.subject].total++;
      if (res === 'ok') bySubject[q.subject].correct++;
    }
    markSeen(q.id);
  });
  const percent = scoredTotal ? Math.round(correct / scoredTotal * 100) : 0;
  const avgTime = answeredCt ? (EX.times.reduce((a, b) => a + b, 0) / Math.max(1, answeredCt)) : 0;
  const attempt = {
    date: new Date().toISOString(), mode: EX.cfg.mode, total: scoredTotal,
    correct, incorrect, skipped, percent, avgTime: Math.round(avgTime), bySubject,
    wrongIds: EX.qs.filter((q, i) => q.type === 'mcq' && EX.answers[i] !== null && EX.answers[i] !== q.answer).map(q => q.id)
  };
  S.attempts.push(attempt);
  updateDaily(answeredCt); bumpStreak(); store.save();
  renderResults(attempt);
  go('results');
  if (percent >= PASS_MARK && scoredTotal >= 5) confettiBurst();
}
function markSeen(id){ if (!S.answeredIds.includes(id)) S.answeredIds.push(id); }
function updateDaily(n){
  const today = new Date().toDateString();
  if (S.daily.date !== today){ S.daily.date = today; S.daily.done = 0; }
  S.daily.done += n;
}
function bumpStreak(){
  const today = new Date().toDateString();
  const yest = new Date(Date.now() - 864e5).toDateString();
  if (S.streak.last === today) return;
  S.streak.count = (S.streak.last === yest) ? S.streak.count + 1 : 1;
  S.streak.last = today;
}

/* ---------------- Results ---------------- */
let lastAttempt = null;
function renderResults(a){
  lastAttempt = a;
  document.getElementById('resPercent').textContent = a.percent + '%';
  const grade = a.percent >= 90 ? 'A' : a.percent >= 80 ? 'B' : a.percent >= 70 ? 'C' : a.percent >= PASS_MARK ? 'D' : 'F';
  document.getElementById('resGrade').textContent = 'Grade ' + grade;
  const ring = document.getElementById('scoreRing');
  requestAnimationFrame(() => ring.style.strokeDashoffset = 327 * (1 - a.percent / 100));
  ring.style.stroke = a.percent >= PASS_MARK ? 'var(--good)' : 'var(--bad)';
  const pb = document.getElementById('passBanner');
  pb.textContent = a.percent >= PASS_MARK ? '🎉 PASSED' : 'NOT PASSED — keep practicing';
  pb.className = 'pass-banner ' + (a.percent >= PASS_MARK ? 'pass' : 'fail');
  document.getElementById('resStats').innerHTML = [
    [a.total, 'Total'], [a.correct, 'Correct'], [a.incorrect, 'Incorrect'],
    [a.skipped, 'Skipped'], [a.avgTime + 's', 'Avg / Q'], [a.mode, 'Mode']
  ].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
  document.getElementById('certBtn').style.display = a.percent >= PASS_MARK ? '' : 'none';

  drawPie(a); drawBar(a); drawRadar(a);

  const rows = Object.entries(a.bySubject).map(([s, v]) => ({ s, pct: Math.round(v.correct / v.total * 100), ...v }))
    .sort((x, y) => x.pct - y.pct);
  const weak = rows.slice(0, 3), strong = rows.slice(-3).reverse();
  document.getElementById('resRecs').innerHTML = `
    <p><b>Weakest subjects:</b> ${weak.map(r => `${r.s} (${r.pct}%)`).join(', ') || '—'}</p>
    <p><b>Strongest subjects:</b> ${strong.map(r => `${r.s} (${r.pct}%)`).join(', ') || '—'}</p>
    <p>Focus your next two study sessions on the weakest subjects above, then rerun a custom exam limited to them and aim for +15%.</p>`;
}
function reviewIncorrect(){
  if (!lastAttempt || !lastAttempt.wrongIds.length) return alert('Nothing to review — no incorrect answers!');
  const pool = BANK.filter(q => lastAttempt.wrongIds.includes(q.id));
  buildExam({ mode: 'Review Incorrect', feedback: true, pool, count: pool.length, minutes: 0 });
}

/* ---------- canvas charts (vanilla) ---------- */
function chartCtx(id){
  const c = document.getElementById(id);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.font = '12px sans-serif';
  return [c, ctx];
}
const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function drawPie(a){
  const [c, ctx] = chartCtx('pieChart');
  const data = [[a.correct, cssVar('--good'), 'Correct'], [a.incorrect, cssVar('--bad'), 'Incorrect'], [a.skipped, '#94a3b8', 'Skipped']];
  const total = Math.max(1, data.reduce((s, d) => s + d[0], 0));
  let ang = -Math.PI / 2; const cx = 120, cy = 120, r = 85;
  data.forEach(([v, col]) => {
    const a2 = ang + v / total * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, ang, a2); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ang = a2;
  });
  ctx.fillStyle = cssVar('--card'); ctx.beginPath(); ctx.arc(cx, cy, 48, 0, 7); ctx.fill();
  ctx.fillStyle = cssVar('--text'); ctx.textAlign = 'center'; ctx.font = 'bold 20px sans-serif';
  ctx.fillText(a.percent + '%', cx, cy + 7);
  ctx.font = '13px sans-serif'; ctx.textAlign = 'left';
  data.forEach(([v, col, lab], i) => {
    ctx.fillStyle = col; ctx.fillRect(240, 70 + i * 26, 14, 14);
    ctx.fillStyle = cssVar('--text'); ctx.fillText(`${lab}: ${v}`, 260, 82 + i * 26);
  });
}
function drawBar(a){
  const [c, ctx] = chartCtx('barChart');
  const rows = Object.entries(a.bySubject).map(([s, v]) => [s, Math.round(v.correct / v.total * 100)]).slice(0, 8);
  if (!rows.length) return;
  const bw = Math.min(46, (c.width - 40) / rows.length - 10);
  rows.forEach(([s, pct], i) => {
    const x = 30 + i * (bw + 12);
    const h = pct / 100 * (c.height - 70);
    const g = ctx.createLinearGradient(0, c.height - 40 - h, 0, c.height - 40);
    g.addColorStop(0, '#0fa3a3'); g.addColorStop(1, '#13315c');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(x, c.height - 40 - h, bw, h, 6); ctx.fill();
    ctx.fillStyle = cssVar('--text'); ctx.textAlign = 'center';
    ctx.fillText(pct + '%', x + bw / 2, c.height - 46 - h);
    ctx.save(); ctx.translate(x + bw / 2, c.height - 28); ctx.rotate(-.5);
    ctx.textAlign = 'right'; ctx.fillText(s.length > 14 ? s.slice(0, 13) + '…' : s, 0, 0); ctx.restore();
  });
}
function drawRadar(a){
  const [c, ctx] = chartCtx('radarChart');
  const rows = Object.entries(a.bySubject).map(([s, v]) => [s, v.correct / v.total]).slice(0, 8);
  if (rows.length < 3){ ctx.fillStyle = cssVar('--muted'); ctx.fillText('Need 3+ subjects for radar view', 20, 40); return; }
  const cx = c.width / 2, cy = c.height / 2 + 6, R = Math.min(cx, cy) - 44;
  const n = rows.length;
  for (let ring = 1; ring <= 4; ring++){
    ctx.beginPath();
    for (let i = 0; i <= n; i++){
      const ang = i / n * Math.PI * 2 - Math.PI / 2;
      const r = R * ring / 4;
      ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    }
    ctx.strokeStyle = 'rgba(128,160,190,.3)'; ctx.stroke();
  }
  ctx.beginPath();
  rows.forEach(([s, v], i) => {
    const ang = i / n * Math.PI * 2 - Math.PI / 2;
    ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(ang) * R * v, cy + Math.sin(ang) * R * v);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(15,163,163,.30)'; ctx.fill();
  ctx.strokeStyle = '#0fa3a3'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = cssVar('--text'); ctx.font = '11px sans-serif';
  rows.forEach(([s], i) => {
    const ang = i / n * Math.PI * 2 - Math.PI / 2;
    ctx.textAlign = Math.cos(ang) > .3 ? 'left' : Math.cos(ang) < -.3 ? 'right' : 'center';
    ctx.fillText(s.length > 16 ? s.slice(0, 15) + '…' : s, cx + Math.cos(ang) * (R + 12), cy + Math.sin(ang) * (R + 14));
  });
}

/* ---------------- Dashboard ---------------- */
const ACHIEVEMENTS = [
  ['first', '🎬 First Exam', s => s.attempts.length >= 1],
  ['ten', '🔟 10 Attempts', s => s.attempts.length >= 10],
  ['pass', '✅ First Pass', s => s.attempts.some(a => a.percent >= PASS_MARK)],
  ['ninety', '🏆 Scored 90%+', s => s.attempts.some(a => a.percent >= 90 && a.total >= 20)],
  ['hundredq', '💯 100 Questions', s => s.answeredIds.length >= 100],
  ['fivehundred', '🚀 500 Questions', s => s.answeredIds.length >= 500],
  ['streak3', '🔥 3-Day Streak', s => s.streak.count >= 3],
  ['streak7', '⚡ 7-Day Streak', s => s.streak.count >= 7],
  ['mock', '🎓 Full Mock Done', s => s.attempts.some(a => a.mode === 'Mock SDLE')]
];
function renderDashboard(){
  updateDaily(0);
  document.getElementById('dashStreak').innerHTML =
    `<div class="big-number">${S.streak.count} 🔥</div><p>consecutive study days</p>`;
  document.getElementById('dashGoal').innerHTML =
    `<div class="goal-ring">${S.daily.done}/${S.daily.goal}</div><p>questions today</p>
     <div class="subj-bar"><i style="width:${Math.min(100, S.daily.done / S.daily.goal * 100)}%"></i></div>
     <label class="lbl">Daily goal: <input type="number" min="5" max="300" value="${S.daily.goal}" style="width:70px"
       onchange="S.daily.goal=+this.value||30;store.save();renderDashboard()"></label>`;
  document.getElementById('dashAch').innerHTML = ACHIEVEMENTS.map(([id, label, fn]) =>
    `<span class="ach ${fn(S) ? 'won' : ''}">${label}</span>`).join('');

  const m = subjectMastery();
  document.getElementById('dashSubjects').innerHTML = Object.keys(m).length
    ? Object.entries(m).sort((a, b) => (a[1].correct / a[1].total) - (b[1].correct / b[1].total))
      .map(([s, v]) => {
        const pct = Math.round(v.correct / v.total * 100);
        return `<div class="mastery-row"><span style="min-width:150px">${SUBJ_ICONS[s] || ''} ${s}</span>
          <div class="subj-bar"><i style="width:${pct}%"></i></div><b>${pct}%</b></div>`;
      }).join('')
    : '<p class="page-sub">Complete an exam to see per-subject mastery.</p>';

  document.getElementById('dashHistory').innerHTML = S.attempts.length
    ? S.attempts.slice(-10).reverse().map(a =>
      `<div class="hist-row"><span>${new Date(a.date).toLocaleDateString()} · ${a.mode}</span>
       <span>${a.correct}/${a.total}</span>
       <span class="hist-score ${a.percent >= PASS_MARK ? 'pass' : 'fail'}">${a.percent}%</span></div>`).join('')
    : '<p class="page-sub">No attempts yet.</p>';

  document.getElementById('bmCount').textContent = S.bookmarks.length;
  document.getElementById('wrongCount').textContent = S.wrongBank.length;

  const weak = Object.entries(m).map(([s, v]) => [s, v.correct / v.total]).sort((a, b) => a[1] - b[1]).slice(0, 3);
  document.getElementById('dashPlanner').innerHTML = `
    <p><b>This week's plan</b></p>
    <p>1. ${S.daily.goal} questions daily (mixed subjects).</p>
    <p>2. Re-attempt the incorrect bank every 2 days (${S.wrongBank.length} waiting).</p>
    <p>3. Target subjects: ${weak.length ? weak.map(w => w[0]).join(', ') : 'complete a first exam to personalize'}.</p>
    <p>4. One timed 50-question block at the weekend.</p>`;
}

/* ---------------- Certificate ---------------- */
function openCertificate(){
  if (!lastAttempt) return;
  const name = prompt('Name to print on the certificate:', 'Dr. ') || 'Candidate';
  document.getElementById('certBody').innerHTML = `
    <h2>🏆 Certificate of Completion</h2>
    <p>This certifies that</p>
    <div class="cert-name">${escapeHtml(name)}</div>
    <p>completed a <b>${lastAttempt.mode}</b> on the SDLE Practice Simulation platform
       scoring <b>${lastAttempt.percent}%</b> (${lastAttempt.correct}/${lastAttempt.total})
       on ${new Date(lastAttempt.date).toLocaleDateString()}.</p>
    <p style="font-size:.75rem;color:var(--muted)">Educational practice simulation — not an official SCFHS credential.</p>
    <div class="q-actions">
      <button class="btn btn-primary" onclick="window.print()">🖨️ Print / Save PDF</button>
      <button class="btn btn-ghost" onclick="closeModal('certModal')">Close</button>
    </div>`;
  document.getElementById('certModal').classList.remove('hidden');
}

/* ---------------- Confetti ---------------- */
function confettiBurst(){
  const c = document.getElementById('confetti');
  const ctx = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const parts = Array.from({ length: 160 }, () => ({
    x: Math.random() * c.width, y: -20 - Math.random() * c.height * .5,
    vy: 2 + Math.random() * 3.5, vx: -1.5 + Math.random() * 3,
    s: 5 + Math.random() * 7, r: Math.random() * Math.PI,
    col: ['#0fa3a3', '#13315c', '#f59e0b', '#16a34a', '#e05656', '#7fd8d8'][Math.floor(Math.random() * 6)]
  }));
  let t = 0;
  (function tick(){
    ctx.clearRect(0, 0, c.width, c.height);
    parts.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.r += .08;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.col; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * .6); ctx.restore();
    });
    if (++t < 240) requestAnimationFrame(tick); else ctx.clearRect(0, 0, c.width, c.height);
  })();
}

/* ---------------- Keyboard & swipe ---------------- */
document.addEventListener('keydown', e => {
  if (!document.getElementById('view-exam').classList.contains('active') || !EX) return;
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight') nextQ();
  else if (e.key === 'ArrowLeft') prevQ();
  else if (/^[1-5]$/.test(e.key)){ const i = +e.key - 1; if (curQ().options[i] !== undefined) chooseOpt(i); }
  else if (e.key === 'Enter') submitOrNext();
  else if (e.key.toLowerCase() === 'f') toggleFlag();
  else if (e.key.toLowerCase() === 'b') toggleBookmark();
});
let touchX = null;
document.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
document.addEventListener('touchend', e => {
  if (touchX === null || !EX) return;
  if (!document.getElementById('view-exam').classList.contains('active')) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 90){ dx < 0 ? nextQ() : prevQ(); }
  touchX = null;
}, { passive: true });

/* ---------------- Utils & init ---------------- */
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }

if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
  navigator.serviceWorker.register('service-worker.js').catch(() => {});

applyTheme();
go('home');
