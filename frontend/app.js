// ARC Dashboard — frontend app.
// Content comes from data.json. Login/logs work in two modes:
//  1. Backend mode: if window.ARC_API_BASE is set (e.g. your Render URL),
//     login, logs and GitHub sync go through the /server API.
//  2. Frontend-only mode (GitHub Pages with no backend): club-code login
//     and daily logs are stored in this browser (localStorage). This is
//     fine for a single device, but for real multi-device login run the
//     backend — see README.md.
window.ARC_API_BASE = window.ARC_API_BASE || 'https://arc-club-opal.vercel.app'; // live backend (Vercel Hobby + Upstash Redis)

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let DATA = null;
let session = JSON.parse(localStorage.getItem('arc_session') || 'null');

// ---------- data ----------
async function loadData() {
  const res = await fetch(window.ARC_DATA_URL || 'data.json');
  if (!res.ok) throw new Error('Could not load data.json (' + res.status + ')');
  DATA = await res.json();
  renderAll();
}
function allMembers() {
  const out = [];
  DATA.teams.forEach((t) => t.members.forEach((m) => out.push({ ...m, domain: t.domain, slug: t.slug })));
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
function memberDomain(name) { const m = allMembers().find((x) => x.name === name); return m ? m.domain : ''; }

// ---------- tabs ----------
document.getElementById('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tab]'); if (!btn) return;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
  document.querySelectorAll('main .tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + btn.dataset.tab));
});

// ---------- render ----------
function renderAll() {
  renderToday(); renderCore(); renderDomains(); renderMicroduck(); renderTeams(); renderLogs(); renderPlan(); renderAdmin(); fillNameSelects(); updateAuthUI();
}
function renderToday() {
  $('#todayIntro').textContent = DATA.club.tagline + ' — Phase 0 Skillmax runs now to Dec 2026. Pick your core path, then your domain path.';
  $('#todayCards').innerHTML = DATA.semesterPlan.map((p) => `<div class="card"><span class="tag">${esc(p.dates)}</span><h3>${esc(p.title)}</h3><p>${esc(p.goal)}</p><p class="muted small">${esc(p.gate)}</p></div>`).join('');
  $('#todayNext').innerHTML = '<strong>Next step:</strong> ' + esc(DATA.microduck.roadmap[0].title) + ' — ' + esc(DATA.microduck.roadmap[0].detail);
}
function renderCore() {
  $('#coreCards').innerHTML = DATA.coreLevels.map((l) => `<div class="card"><span class="badge">${esc(l.level)}</span><h3>${esc(l.name)}</h3><p class="muted">${esc(l.title)}</p><p>${esc(l.note)}</p><p><a href="${esc(l.url)}" target="_blank" rel="noopener">Open resource →</a></p>${(l.videos || []).length ? `<p class="muted small" style="margin:.6rem 0 .3rem">▶ Videos</p>` + l.videos.map((v) => `<p class="small" style="margin:.25rem 0"><a href="${esc(v.url)}" target="_blank" rel="noopener">▶ ${esc(v.title)}</a><br><span class="muted">${esc(v.provider)}${v.duration ? ' · ' + esc(v.duration) : ''}</span></p>`).join('') : ''}</div>`).join('');
}
let activeDomain = 'mechanical'; // first domain slug; renderDomains() looks it up after data loads (was DATA.domainPaths[0] at load time, when DATA is still null — that killed the whole script)
function renderDomains() {
  $('#domainPicker').innerHTML = DATA.domainPaths.map((p) => `<button data-slug="${p.slug}" class="${p.slug === activeDomain ? 'active' : ''}">${esc(p.domain)}</button>`).join('');
  const p = DATA.domainPaths.find((x) => x.slug === activeDomain);
  $('#domainDetail').innerHTML = `<h3>${esc(p.domain)}</h3><p><span class="badge">★ Start Here: ${esc(p.startHere)}</span></p>${p.note ? `<p class="muted">${esc(p.note)}</p>` : ''}` +
    p.resources.map((r) => `<div class="resource"><h4><a href="${esc(r.url)}" target="_blank" rel="noopener">${r.kind === 'video' ? '▶ ' : ''}${esc(r.title)}</a>${r.startHere ? ' <span class="badge">★ Start Here</span>' : ''}${r.kind === 'video' ? ' <span class="badge">Video</span>' : ''}</h4><p class="muted small">${esc(r.provider)} · ${esc(r.level)} · ${esc(r.cost)}${r.duration ? ' · ' + esc(r.duration) : ''}</p><p>${esc(r.why)}</p></div>`).join('');
}
document.getElementById('domainPicker').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-slug]'); if (!b) return;
  activeDomain = b.dataset.slug; renderDomains();
});
function renderMicroduck() {
  const m = DATA.microduck;
  $('#microduckIntro').innerHTML = `<p><strong>${esc(m.subtitle)}</strong> (${esc(m.inspiration)}).</p><p>${esc(m.objective)}</p><ul>${m.philosophy.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  $('#capabilities').innerHTML = m.capabilities.map((c) => `<li>${esc(c.name)} <span class="tag">${esc(c.priority)}</span></li>`).join('');
  $('#roadmap').innerHTML = m.roadmap.map((r) => `<li><strong>${esc(r.week)} — ${esc(r.title)}.</strong> ${esc(r.detail)} <em>${esc(r.milestone)}</em></li>`).join('');
  $('#techStack').innerHTML = '<tr><th>Domain</th><th>Tools</th></tr>' + m.techStack.map((t) => `<tr><td>${esc(t.domain)}</td><td>${esc(t.tools)}</td></tr>`).join('');
  $('#hardwareChecklist').innerHTML = m.hardwareChecklist.map((c) => `<li>${esc(c.requirement)} <span class="tag">${esc(c.responsible)}</span></li>`).join('');
  $('#evaluation').innerHTML = '<tr><th>Criterion</th><th>Marks</th></tr>' + m.evaluation.map((e) => `<tr><td>${esc(e.criterion)}</td><td>${e.marks}</td></tr>`).join('') + '<tr><td><strong>Total</strong></td><td><strong>100</strong></td></tr>';
  $('#rules').innerHTML = m.rules.map((r) => `<li>${esc(r)}</li>`).join('');
  $('#repoStructure').textContent = m.repoStructure + '\n\n' + m.integrationNote;
}
function renderTeams() {
  $('#teamsList').innerHTML = DATA.teams.map((t) => `<div class="card" style="margin-bottom:1rem"><h3>${esc(t.domain)}</h3><p class="muted small">Deliverables: ${t.deliverables.map(esc).join(' · ')}</p><p class="muted small">Final output: ${esc(t.finalOutput)}</p><ul>${t.members.map((m) => `<li><strong>${esc(m.name)}</strong> — ${esc(m.task)}</li>`).join('')}</ul></div>`).join('');
}
function renderPlan() {
  $('#planCards').innerHTML = DATA.semesterPlan.map((p) => `<div class="card"><span class="tag">${esc(p.dates)}</span><h3>${esc(p.phase)}</h3><p>${esc(p.goal)}</p><p class="muted small">${esc(p.gate)}</p></div>`).join('');
}

// ---------- logs ----------
function localLogs() { return JSON.parse(localStorage.getItem('arc_logs') || '[]'); }
function saveLocalLog(log) { const logs = localLogs(); logs.unshift(log); localStorage.setItem('arc_logs', JSON.stringify(logs)); }
async function fetchLogs() {
  if (window.ARC_API_BASE) { try { const r = await fetch(window.ARC_API_BASE + '/api/logs'); if (r.ok) return await r.json(); } catch (e) { /* fall through to local */ } }
  return localLogs();
}
async function renderLogs() {
  const logs = await fetchLogs();
  const fm = $('#logFilterMember').value, fd = $('#logFilterDomain').value, q = ($('#logSearch').value || '').toLowerCase();
  const shown = logs.filter((l) => (!fm || l.member === fm) && (!fd || l.domain === fd) && (!q || JSON.stringify(l).toLowerCase().includes(q)));
  $('#logsList').innerHTML = shown.length ? shown.map((l) => `<div class="log"><strong>${esc(l.member)}</strong> · ${esc(l.domain)} · ${esc(l.date)}${l.syncedToGithub ? ' · <span class="tag">synced to personal repo</span>' : ''}<p><strong>Learned:</strong> ${esc(l.learned)}</p><p><strong>Implemented:</strong> ${esc(l.implemented)}</p>${l.problems ? `<p><strong>Problems:</strong> ${esc(l.problems)}</p>` : ''}${l.next ? `<p><strong>Next:</strong> ${esc(l.next)}</p>` : ''}</div>`).join('') : '<p class="muted">No logs yet — be the first to log today.</p>';
}
function fillNameSelects() {
  const members = allMembers();
  $('#loginName').innerHTML = members.map((m) => `<option value="${esc(m.name)}">${esc(m.name)} — ${esc(m.domain)}</option>`).join('');
  $('#logMember').innerHTML = members.map((m) => `<option value="${esc(m.name)}">${esc(m.name)}</option>`).join('');
  $('#logFilterMember').innerHTML = '<option value="">All members</option>' + members.map((m) => `<option value="${esc(m.name)}">${esc(m.name)}</option>`).join('');
  $('#logFilterDomain').innerHTML = '<option value="">All domains</option>' + DATA.teams.map((t) => `<option value="${esc(t.domain)}">${esc(t.domain)}</option>`).join('');
  const today = new Date(); $('#logDate').value = today.toISOString().slice(0, 10);
}
$('#logForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const log = { date: $('#logDate').value, member: $('#logMember').value, domain: memberDomain($('#logMember').value), learned: $('#logLearned').value.trim(), implemented: $('#logImplemented').value.trim(), problems: $('#logProblems').value.trim(), next: $('#logNext').value.trim(), syncedToGithub: false, createdAt: new Date().toISOString() };
  let synced = false;
  if (window.ARC_API_BASE && session && session.githubConnected) {
    try { const r = await fetch(window.ARC_API_BASE + '/api/logs', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.token }, body: JSON.stringify(log) }); if (r.ok) { const out = await r.json(); synced = !!out.syncedToGithub; log.syncedToGithub = synced; } } catch (err) { /* fall through */ }
  }
  if (!window.ARC_API_BASE || !session) saveLocalLog(log);
  $('#logStatus').textContent = synced ? 'Saved — and synced to your personal GitHub repo.' : 'Saved in the club dashboard.' + (session && session.githubConnected ? ' (GitHub sync failed — check the backend.)' : ' Connect GitHub to also sync it to your personal repo.');
  e.target.reset(); fillNameSelects(); renderLogs();
});
['logFilterMember', 'logFilterDomain', 'logSearch'].forEach((id) => document.getElementById(id).addEventListener('input', renderLogs));

// ---------- auth: club code (fallback) + GitHub OAuth ----------
function updateAuthUI() {
  const chip = $('#userChip');
  if (session) { chip.textContent = session.name + ' · ' + session.role + (session.githubConnected ? ' · GitHub connected' : ''); chip.classList.remove('hidden'); $('#loginBtn').classList.add('hidden'); $('#logoutBtn').classList.remove('hidden'); if (session.role === 'Admin') $('#adminTab').classList.remove('hidden'); }
  else { chip.classList.add('hidden'); $('#loginBtn').classList.remove('hidden'); $('#logoutBtn').classList.add('hidden'); $('#adminTab').classList.add('hidden'); }
}
$('#loginBtn').addEventListener('click', () => $('#loginOverlay').classList.remove('hidden'));
$('#closeLogin').addEventListener('click', () => $('#loginOverlay').classList.add('hidden'));
$('#logoutBtn').addEventListener('click', () => { session = null; localStorage.removeItem('arc_session'); updateAuthUI(); });
$('#doLogin').addEventListener('click', async () => {
  const name = $('#loginName').value, code = $('#loginCode').value;
  const err = $('#loginError');
  if (window.ARC_API_BASE) {
    try { const r = await fetch(window.ARC_API_BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, code }) }); if (r.ok) { session = await r.json(); localStorage.setItem('arc_session', JSON.stringify(session)); $('#loginOverlay').classList.add('hidden'); updateAuthUI(); renderAdmin(); const pendingGh = localStorage.getItem('arc_gh_token'); if (pendingGh) { claimGithub(pendingGh).then((ok) => { const gh = $('#githubStatus'); if (gh) gh.textContent = ok ? 'GitHub connected — future logs will also sync to your personal repo.' : 'GitHub sign-in worked, but linking it to your club account failed — try Connect GitHub again.'; }); } return; } const d = await r.json().catch(() => ({})); err.textContent = d.error || 'Login failed.'; err.classList.remove('hidden'); return; } catch (e) { /* fall through to local check */ }
  }
  // Frontend-only fallback: codes are set by an admin in the Admin tab and
  // stored (hashed) in this browser. First run: the first admin sets a code.
  const codes = JSON.parse(localStorage.getItem('arc_codes') || '{}');
  const hash = await sha256(code);
  if (codes[name] && codes[name].hash === hash) { session = { name, role: codes[name].role || 'Member', token: 'local', githubConnected: false }; localStorage.setItem('arc_session', JSON.stringify(session)); $('#loginOverlay').classList.add('hidden'); updateAuthUI(); renderAdmin(); }
  else if (!codes[name] && Object.keys(codes).length === 0) { err.textContent = 'No admin code exists yet — use the Admin tab to set the first Mentor/Captain code.'; err.classList.remove('hidden'); }
  else { err.textContent = 'Wrong code, or no code has been issued for this member yet. Ask a Mentor or the Captain.'; err.classList.remove('hidden'); }
});
async function sha256(text) { const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)); return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
$('#githubLogin').addEventListener('click', () => {
  if (!window.ARC_API_BASE) { alert('GitHub login needs the backend configured. Set window.ARC_API_BASE in app.js to your deployed backend URL (see README.md), or use a club-issued code for now.'); return; }
  window.location.href = window.ARC_API_BASE + '/auth/github';
});
$('#connectGithub').addEventListener('click', () => {
  if (!session) { alert('Log in first, then connect GitHub.'); return; }
  if (!window.ARC_API_BASE) { alert('GitHub sync needs the backend configured. Set window.ARC_API_BASE in app.js to your deployed backend URL (see README.md).'); return; }
  window.location.href = window.ARC_API_BASE + '/auth/github?returnTo=' + encodeURIComponent(window.location.href);
});

// ---------- admin (local fallback; server-backed when ARC_API_BASE is set) ----------
function renderAdmin() {
  const panel = $('#adminPanel'); if (!panel) return;
  const members = allMembers();
  const codes = JSON.parse(localStorage.getItem('arc_codes') || '{}');
  panel.innerHTML = '<p class="muted">Set a club-issued login code per member. Do not invent passwords — give each code to that member privately, once.</p>' +
    members.map((m) => { const c = codes[m.name]; return `<div class="card" style="margin-bottom:.6rem"><strong>${esc(m.name)}</strong> · ${esc(m.domain)} · ${c ? 'CODE SET (' + esc(c.role || 'Member') + ')' : 'NO CODE'}<div class="row"><input type="password" placeholder="New code for ${esc(m.name)}" data-code-for="${esc(m.name)}"><select data-role-for="${esc(m.name)}"><option>Member</option><option>Lead</option><option>Admin</option></select><button class="btn primary" data-set-code="${esc(m.name)}">Set code</button></div></div>`; }).join('');
  panel.querySelectorAll('[data-set-code]').forEach((b) => b.addEventListener('click', async () => {
    const name = b.dataset.setCode;
    const input = panel.querySelector(`[data-code-for="${CSS.escape(name)}"]`);
    const roleSel = panel.querySelector(`[data-role-for="${CSS.escape(name)}"]`);
    if (!input.value) { alert('Enter a code first.'); return; }
    const codes2 = JSON.parse(localStorage.getItem('arc_codes') || '{}');
    codes2[name] = { hash: await sha256(input.value), role: roleSel.value };
    localStorage.setItem('arc_codes', JSON.stringify(codes2));
    alert('Code set for ' + name + ' (' + roleSel.value + '). Give it to them privately — do not post it in a group chat.');
    renderAdmin();
  }));
}

// Claim a GitHub sign-in (from /auth/github/callback) into the logged-in
// club member record, so daily logs can sync to their personal repo.
// Returns true when the link is live on the server.
async function claimGithub(ghToken) {
  if (!window.ARC_API_BASE || !session || !session.token || session.token === 'local') return false;
  try {
    const r = await fetch(window.ARC_API_BASE + '/api/github/link', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.token }, body: JSON.stringify({ gh_token: ghToken }) });
    if (!r.ok) return false;
    const out = await r.json().catch(() => ({}));
    session.githubConnected = true;
    session.logRepo = out.logRepo || session.logRepo;
    localStorage.setItem('arc_session', JSON.stringify(session));
    localStorage.removeItem('arc_gh_token');
    updateAuthUI();
    return true;
  } catch (e) { return false; }
}

// Handle GitHub OAuth return: backend redirects to /?github=connected&gh_token=…
const params = new URLSearchParams(window.location.search);
if (params.get('github') === 'connected') {
  const ghToken = params.get('gh_token');
  const gh = $('#githubStatus');
  if (ghToken && session) {
    claimGithub(ghToken).then((ok) => { if (gh) gh.textContent = ok ? 'GitHub connected — future logs will also sync to your personal repo.' : 'GitHub sign-in worked, but linking it to your club account failed — try Connect GitHub again.'; });
  } else if (ghToken) {
    // GitHub authorised, but no club login yet: stash the one-time token and
    // claim it right after the member logs in with their club code.
    localStorage.setItem('arc_gh_token', ghToken);
    if (gh) gh.textContent = 'GitHub authorised — now log in with your club code to link it to your club account.';
    $('#loginOverlay').classList.remove('hidden');
  }
  // Clean the one-time token out of the address bar.
  window.history.replaceState({}, '', window.location.pathname);
}

loadData().catch((err) => { document.querySelector('main').innerHTML = '<p class="error">Failed to load dashboard data: ' + esc(err.message) + '. Serve the frontend folder over HTTP (see data.js) or deploy to GitHub Pages.</p>'; });

// ---------- animation layer (open-source only, graceful degradation) ----------
// Libraries: GSAP 3.12.5 + ScrollTrigger via jsDelivr CDN — GSAP is 100% free
// including all plugins since v3.13 (Webflow, Standard License, commercial
// use included). Everything below checks for gsap first: if the CDN fails,
// the page stays fully readable and the IntersectionObserver fallback runs.
// Lottie (MIT) and Three.js (MIT) were evaluated and deliberately NOT used:
// Lottie needs an authored .json animation file and adds ~77 KB gz for no
// gain over GSAP/canvas here; Three.js (~150 KB+) is overkill — a 2D canvas
// particle field gives the same vibe at a fraction of the weight.
// v3 additions: scroll progress bar, pointer-follow glow, hero parallax,
// tab-switch pop animation. All of them degrade to nothing when their
// element or the pointer is unavailable — no content depends on them.
(function () {
  const reduced = (window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false);
  const finePointer = (window.matchMedia ? window.matchMedia('(pointer: fine)').matches : false);
  const smallScreen = (window.matchMedia ? window.matchMedia('(max-width: 640px)').matches : false);
  const hasIO = typeof IntersectionObserver !== 'undefined';
  // Run cb when el enters view; if IntersectionObserver is unavailable
  // (old browsers / test DOMs), run it immediately so nothing stays hidden.
  function onVisible(el, cb) {
    if (!hasIO) { cb(); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { cb(); io.disconnect(); } }), { threshold: .3 });
    io.observe(el);
  }

  // Hero CTA buttons switch tabs (the #tabs listener only covers the nav).
  document.querySelectorAll('[data-goto-tab]').forEach((b) => b.addEventListener('click', () => {
    const tab = document.querySelector('#tabs button[data-tab="' + b.dataset.gotoTab + '"]');
    if (tab) tab.click();
    document.querySelector('main').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  }));

  // Animated counters — real counts from data.json, counted up on view.
  const counters = document.querySelectorAll('.count');
  const runCounter = (el) => {
    const target = parseInt(el.dataset.count, 10); if (!target) return;
    if (reduced) { el.textContent = target; return; }
    const start = performance.now(), dur = 1400;
    const tick = (t) => { const p = Math.min(1, (t - start) / dur); el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  const counterIO = hasIO ? new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { runCounter(e.target); counterIO.unobserve(e.target); } }), { threshold: .4 }) : null;
  counters.forEach((c) => { if (counterIO) counterIO.observe(c); else runCounter(c); });

  // Ticker — real roadmap/plan items from data.json, not fake activity.
  function buildTicker() {
    if (!DATA) return;
    const items = DATA.semesterPlan.map((p) => '<span><b>' + esc(p.phase) + '</b> — ' + esc(p.dates) + '</span>')
      .concat(DATA.microduck.roadmap.map((r) => '<span><b>' + esc(r.week) + '</b> — ' + esc(r.title) + '</span>'));
    const half = items.join('<span> &nbsp;·&nbsp; </span>');
    const track = document.getElementById('tickerTrack');
    if (track) track.innerHTML = half + '<span> &nbsp;·&nbsp; </span>' + half;
  }

  // Evaluation bars — real marks from data.json, animate width on view.
  function renderEvalBars() {
    if (!DATA) return;
    const box = document.getElementById('evalBars'); if (!box) return;
    box.innerHTML = DATA.microduck.evaluation.map((e) => '<div class="eval-bar"><span>' + esc(e.criterion) + '</span><div class="eval-track"><div class="eval-fill" data-w="' + e.marks + '"></div></div><strong>' + e.marks + '</strong></div>').join('');
    onVisible(box, () => box.querySelectorAll('.eval-fill').forEach((f) => { f.style.width = (parseInt(f.dataset.w, 10) * 3) + '%'; }));
  }

  // Scroll reveal: GSAP for the hero only; cards use IntersectionObserver.
  // (GSAP from() on cards in hidden tabs would leave them invisible, since
  // ScrollTrigger cannot measure display:none elements — so cards never
  // depend on GSAP. If GSAP fails entirely, the hero simply stays static.)
  function revealAll() {
    const els = document.querySelectorAll('.card, .resource, .log, .counter');
    els.forEach((el) => el.classList.add('reveal'));
    if (!hasIO) { els.forEach((el) => el.classList.add('in')); }
    else {
      const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 });
      els.forEach((el) => io.observe(el));
    }
    if (window.gsap && !reduced) {
      gsap.from('.hero-logo-wrap', { scale: .7, opacity: 0, duration: 1, ease: 'back.out(1.6)' });
      gsap.from('.hero-giant', { opacity: 0, duration: 1.4, ease: 'power2.out' });
      gsap.from('.hero-eyebrow', { y: -12, opacity: 0, duration: .6, ease: 'power2.out', delay: .1 });
      gsap.from('.hero-line', { y: 40, opacity: 0, duration: .8, stagger: .12, ease: 'power3.out', delay: .15 });
      gsap.from('.hero-sub, .hero-cta', { y: 20, opacity: 0, duration: .7, stagger: .1, ease: 'power2.out', delay: .4 });
      gsap.from('.counter', { y: 24, opacity: 0, duration: .6, stagger: .08, ease: 'power2.out', delay: .55 });
      gsap.from('.scroll-cue', { opacity: 0, duration: .8, delay: 1 });
    }
  }

  // 3D tilt on cards (desktop + fine pointer only, never on touch/reduced motion).
  function bindTilt() {
    if (!finePointer || reduced || smallScreen) return;
    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest && e.target.closest('.card');
      document.querySelectorAll('.card.tilting').forEach((c) => { if (c !== card) { c.style.transform = ''; c.classList.remove('tilting'); } });
      if (!card) return;
      const r = card.getBoundingClientRect();
      const rx = ((e.clientY - r.top) / r.height - .5) * -7;
      const ry = ((e.clientX - r.left) / r.width - .5) * 7;
      card.classList.add('tilting');
      card.style.transform = 'perspective(700px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) translateY(-4px)';
    });
  }

  // Custom cursor ring follows the mouse (fine pointers only).
  function bindCursor() {
    if (!finePointer || reduced) return;
    const dot = document.querySelector('.cursor-dot'), ring = document.querySelector('.cursor-ring');
    if (!dot || !ring) return;
    let x = -100, y = -100, rx = -100, ry = -100;
    document.addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; dot.style.left = x + 'px'; dot.style.top = y + 'px'; });
    (function loop() { rx += (x - rx) * .16; ry += (y - ry) * .16; ring.style.left = rx + 'px'; ring.style.top = ry + 'px'; requestAnimationFrame(loop); })();
    document.addEventListener('pointerover', (e) => { if (e.target.closest('a, button, select, input, textarea')) ring.classList.add('hovering'); });
    document.addEventListener('pointerout', (e) => { if (e.target.closest('a, button, select, input, textarea')) ring.classList.remove('hovering'); });
  }

  // Lightweight red/white particle field on canvas (no library, ~60 lines).
  function bindParticles() {
    const canvas = document.getElementById('particles'); if (!canvas || reduced) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return; // no 2D canvas (e.g. test DOMs) — skip silently
    let w, h, pts = [];
    const N = smallScreen ? 36 : 70;
    function resize() { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; }
    resize(); window.addEventListener('resize', resize);
    for (let i = 0; i < N; i++) pts.push({ x: Math.random(), y: Math.random(), vx: (Math.random() - .5) * .0006, vy: (Math.random() - .5) * .0006, r: Math.random() * 1.8 + .6, red: Math.random() < .28 });
    (function draw() {
      ctx.clearRect(0, 0, w, h);
      pts.forEach((p) => {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > 1) p.vx *= -1; if (p.y < 0 || p.y > 1) p.vy *= -1;
        ctx.beginPath(); ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.red ? 'rgba(255,42,35,.75)' : 'rgba(255,255,255,.4)'; ctx.fill();
      });
      // connect near neighbours with faint red lines
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const dx = (pts[i].x - pts[j].x) * w, dy = (pts[i].y - pts[j].y) * h, d = Math.hypot(dx, dy);
        if (d < 110) { ctx.beginPath(); ctx.moveTo(pts[i].x * w, pts[i].y * h); ctx.lineTo(pts[j].x * w, pts[j].y * h); ctx.strokeStyle = 'rgba(225,6,0,' + (0.14 * (1 - d / 110)).toFixed(3) + ')'; ctx.stroke(); }
      }
      requestAnimationFrame(draw);
    })();
  }

  // Scroll progress bar — thin red gradient at the very top of the page.
  function bindScrollProgress() {
    const bar = document.getElementById('scrollbar'); if (!bar) return;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (max > 0 ? (window.scrollY / max) * 100 : 0) + '%';
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  // Pointer-follow glow + hero parallax (fine pointers, no reduced motion).
  // Applied to wrappers, never to the elements GSAP animates, so the two
  // never fight. The glow div is display:none on touch (see styles.css).
  function bindHeroParallax() {
    if (!finePointer || reduced) return;
    const glow = document.getElementById('glow');
    const wrap = document.querySelector('.hero-logo-wrap');
    const giant = document.querySelector('.hero-giant');
    let gx = -260, gy = -260, tx = -260, ty = -260;
    document.addEventListener('pointermove', (e) => { tx = e.clientX - 260; ty = e.clientY - 260; });
    (function loop() {
      gx += (tx - gx) * .08; gy += (ty - gy) * .08;
      if (glow) { glow.style.left = gx + 'px'; glow.style.top = gy + 'px'; }
      requestAnimationFrame(loop);
    })();
    const hero = document.querySelector('.hero'); if (!hero || !wrap) return;
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - .5, dy = (e.clientY - r.top) / r.height - .5;
      wrap.style.transform = 'translate(' + (dx * 14).toFixed(1) + 'px,' + (dy * 10).toFixed(1) + 'px)';
      if (giant) giant.style.marginLeft = (dx * -18).toFixed(1) + 'px';
    });
    hero.addEventListener('pointerleave', () => { wrap.style.transform = ''; if (giant) giant.style.marginLeft = ''; });
  }

  // Tab-switch pop: re-animate the newly shown tab's cards on every switch
  // so sections never just blink in. Pure CSS animation; removing the class
  // first (with a reflow) lets it re-run on repeat visits.
  function bindTabPop() {
    const tabs = document.getElementById('tabs'); if (!tabs) return;
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]'); if (!btn) return;
      const section = document.getElementById('tab-' + btn.dataset.tab); if (!section) return;
      section.querySelectorAll('.card, .resource, .log').forEach((el) => {
        el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      });
    });
  }

  // Re-run reveal/bars/ticker after data renders (renderAll is async).
  const dataReady = setInterval(() => { if (window.DATA || DATA) { clearInterval(dataReady); buildTicker(); renderEvalBars(); revealAll(); } }, 120);
  setTimeout(() => clearInterval(dataReady), 8000);
  bindTilt(); bindCursor(); bindParticles(); bindScrollProgress(); bindHeroParallax(); bindTabPop();
})();
