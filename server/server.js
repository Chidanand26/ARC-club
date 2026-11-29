// ARC Club Dashboard — backend (Node.js + Express).
// Storage: Upstash Redis on Vercel (serverless), JSON files + in-memory
// sessions as a local-dev fallback — see store.js. The serverless
// filesystem is ephemeral, so JSON files must NOT be the production store.
//
// Auth (two routes, either works):
//  1. Club-issued codes (fallback, works with zero config): an admin sets a
//     code per member via POST /api/admin/set-code. Codes are stored as
//     SHA-256 hashes, never in plain text. Sessions are random tokens.
//  2. GitHub OAuth (production login): sign in with GitHub. Requires a
//     GitHub OAuth App — see README.md. Without GITHUB_CLIENT_ID /
//     GITHUB_CLIENT_SECRET configured, /auth/github returns a clear error
//     and club-code login keeps working.
//
// Daily-log sync to personal repos:
//  When a logged-in member has connected GitHub, POST /api/logs also writes
//  their log as a Markdown file to their personal repo via the GitHub API
//  (default repo: <username>/arc-logs, path logs/YYYY-MM-DD.md — the member
//  can change the target repo in their profile; see /api/profile). This
//  requires the member's GitHub OAuth token, which only exists after they
//  sign in / connect with GitHub. If there is no token, or the GitHub call
//  fails, the log is still saved in the club dashboard and the response
//  says syncedToGithub: false — sync failure never loses a log.
//
// Run locally:  cp ../.env.example server/.env (fill in values) → npm install → npm start
// Deploy: Vercel Hobby + Upstash Redis Free (see README.md) — no card needed.
// Env:  PORT (default 3000), FRONTEND_URL, SESSION_SECRET (accepted, currently unused —
//       sessions are random tokens, not signed; kept for future signed sessions),
//       GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_CALLBACK_URL,
//       UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const store = require('./store');

const app = express();
const PORT = process.env.PORT || 3000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:8080';
// CORS needs a bare origin (scheme + host), but FRONTEND_URL carries the
// Pages path (https://chidanand26.github.io/ARC-club/). Passing the full URL
// as the allowed origin made browsers reject every fetch from the dashboard
// (ACAO must equal the page's Origin exactly). Derive the origin here.
const FRONTEND_ORIGIN = new URL(FRONTEND_URL).origin;

app.use(cors({ origin: FRONTEND_ORIGIN, credentials: true }));
// 1 MB body limit (default is 100 KB): member photos arrive as data URLs
// of up to ~600 KB, so the default would reject them with a 413.
app.use(express.json({ limit: '1mb' }));

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');

// Express 4 does not forward rejected promises from async handlers, so
// wrap them: a store failure becomes a 500 instead of a hung request.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const s = await store.getSession(token);
    if (!s) return res.status(401).json({ error: 'Not logged in.' });
    req.session = s; req.token = token; next();
  } catch (err) { next(err); }
}
function requireAdminOrMentor(req, res, next) {
  if (req.session.role !== 'Admin' && req.session.role !== 'Mentor') return res.status(403).json({ error: 'Admin or Mentor only.' });
  next();
}

app.get('/api/health', (req, res) => res.json({ ok: true, githubConfigured: !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) }));
app.get('/api/members', ah(async (req, res) => {
  const all = await store.getUsers();
  res.json(all.map(({ name, domain, role, githubUsername }) => ({ name, domain, role, githubUsername })));
}));

// ---------- club-code login ----------
app.post('/api/login', ah(async (req, res) => {
  const { name, code } = req.body || {};
  const all = await store.getUsers();
  const user = all.find((u) => u.name === name);
  if (!user || !user.codeHash || user.codeHash !== hash(code || '')) {
    return res.status(401).json({ error: 'Wrong code, or no code has been issued for this member yet. Ask a Mentor or the Captain.' });
  }
  const token = newToken();
  await store.setSession(token, { name: user.name, role: user.role, githubUsername: user.githubUsername, githubToken: null });
  res.json({ name: user.name, role: user.role, token, githubConnected: false });
}));

// First admin bootstrap: only works while no admin exists yet.
// Body: { name, code } — name must be a member; they become Admin.
// Opening /api/admin/bootstrap in a browser sends a GET, but bootstrap is
// POST-only — explain that instead of Express's bare "Cannot GET".
app.get('/api/admin/bootstrap', (req, res) => res.status(405).json({ error: 'Use POST with { name, code } — or open the admin page at /admin.html on the dashboard site.' }));
app.post('/api/admin/bootstrap', ah(async (req, res) => {
  const all = await store.getUsers();
  if (all.some((u) => u.role === 'Admin')) return res.status(403).json({ error: 'An admin already exists.' });
  const { name, code } = req.body || {};
  const user = all.find((u) => u.name === name);
  if (!user || !code) return res.status(400).json({ error: 'Valid member name and a code are required.' });
  user.role = 'Admin'; user.codeHash = hash(code); await store.saveUsers(all);
  res.json({ ok: true, message: 'Admin created. Use the Admin tab to set codes for everyone else.' });
}));

app.post('/api/admin/set-code', auth, requireAdminOrMentor, ah(async (req, res) => {
  const { name, code, role } = req.body || {};
  const all = await store.getUsers();
  const user = all.find((u) => u.name === name);
  if (!user || !code) return res.status(400).json({ error: 'Valid member name and a code are required.' });
  user.codeHash = hash(code);
  if (['Member', 'Mentor', 'Admin', 'Lead'].includes(role)) user.role = role;
  await store.saveUsers(all);
  res.json({ ok: true });
}));

app.post('/api/admin/add-member', auth, requireAdminOrMentor, ah(async (req, res) => {
  const { name, domain } = req.body || {};
  if (!name || !domain) return res.status(400).json({ error: 'Name and domain are required.' });
  const all = await store.getUsers();
  if (all.some((u) => u.name === name)) return res.status(400).json({ error: 'Member already exists.' });
  all.push({ name, domain, role: 'Member', codeHash: null, githubUsername: null, logRepo: null });
  await store.saveUsers(all); res.json({ ok: true });
}));

// Add a member / mentor (admin or mentor). Body: { name, domain, code, role }.
// Domain must be one of the 7 real team names — or "Mentors" for a mentor
// with no domain team (only valid when role is Mentor). Returns the
// created member — the code is never echoed.
const TEAM_NAMES = [...new Set(store.MEMBERS.map((m) => m.domain))];
app.post('/api/admin/members', auth, requireAdminOrMentor, ah(async (req, res) => {
  const { name, domain, code, role } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName) return res.status(400).json({ error: 'A member name is required.' });
  if (!TEAM_NAMES.includes(domain) && !(domain === 'Mentors' && role === 'Mentor')) return res.status(400).json({ error: 'Unknown domain — pick one of the club\'s 7 teams, or "Mentors" for a mentor with no domain team.' });
  if (!code) return res.status(400).json({ error: 'A login code is required.' });
  if (!['Member', 'Mentor', 'Admin'].includes(role)) return res.status(400).json({ error: 'Role must be Member, Mentor or Admin.' });
  const all = await store.getUsers();
  if (all.some((u) => u.name.toLowerCase() === cleanName.toLowerCase())) return res.status(400).json({ error: 'Member already exists.' });
  const member = { name: cleanName, domain, role, codeHash: hash(code), githubUsername: null, logRepo: null };
  all.push(member); await store.saveUsers(all);
  res.status(201).json({ name: member.name, domain: member.domain, role: member.role, githubUsername: null });
}));

app.post('/api/admin/remove-member', auth, requireAdminOrMentor, ah(async (req, res) => {
  const { name } = req.body || {};
  const all = await store.getUsers();
  await store.saveUsers(all.filter((u) => u.name !== name));
  res.json({ ok: true });
}));

app.post('/api/logout', auth, ah(async (req, res) => { await store.deleteSession(req.token); res.json({ ok: true }); }));

// ---------- GitHub OAuth ----------
// 1. Frontend goes to GET /auth/github  →  redirect to github.com/login/oauth/authorize
// 2. GitHub redirects to GET /auth/github/callback?code=…  →  exchange code
//    for an access token, fetch the GitHub username, link it to the member
//    (matched by the name they were logged in as, or by a ?member= query),
//    then redirect back to the frontend with ?github=connected.
app.get('/auth/github', (req, res) => {
  if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET) {
    return res.status(501).send('GitHub login is not configured on this deployment yet. Ask an admin to create the GitHub OAuth App and set GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET (see README.md). Club-code login still works.');
  }
  const state = newToken();
  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: process.env.GITHUB_CALLBACK_URL || `http://localhost:${PORT}/auth/github/callback`,
    scope: 'read:user repo',
    state,
  });
  if (req.query.returnTo) params.set('state', state + '|' + req.query.returnTo);
  res.redirect('https://github.com/login/oauth/authorize?' + params.toString());
});

app.get('/auth/github/callback', ah(async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).send('GitHub login failed: no code returned.');
  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_id: process.env.GITHUB_CLIENT_ID, client_secret: process.env.GITHUB_CLIENT_SECRET, code }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error(tokenData.error_description || 'Token exchange failed.');
    const userRes = await fetch('https://api.github.com/user', { headers: { Authorization: 'Bearer ' + tokenData.access_token, 'User-Agent': 'arc-club-dashboard' } });
    const gh = await userRes.json();
    // Link GitHub username to the member who is logged in (by name cookie
    // is not available cross-site, so the frontend passes ?member= in state
    // or the member links from their profile after login). For now, store
    // the link in a short-lived session keyed by the GitHub username and
    // let the frontend claim it via POST /api/github/link.
    const token = newToken();
    await store.setSession(token, { name: gh.login, role: 'Member', githubUsername: gh.login, githubToken: tokenData.access_token, githubOnly: true });
    const returnTo = (req.query.state || '').includes('|') ? (req.query.state || '').split('|')[1] : FRONTEND_URL;
    res.redirect(returnTo + (returnTo.includes('?') ? '&' : '?') + 'github=connected&gh_token=' + token);
  } catch (err) {
    res.status(500).send('GitHub login failed: ' + err.message);
  }
}));

// Claim a GitHub login into a club member account (after club-code login).
// Body: { githubUsername, githubToken?, logRepo? } — or { gh_token } to claim
// the one-time GitHub session created by /auth/github/callback, which the
// frontend receives as ?github=connected&gh_token=… and hands back here.
app.post('/api/github/link', auth, ah(async (req, res) => {
  let { githubUsername, githubToken, logRepo } = req.body || {};
  if (req.body && req.body.gh_token) {
    const ghSession = await store.getSession(req.body.gh_token);
    if (!ghSession || !ghSession.githubUsername) return res.status(400).json({ error: 'GitHub sign-in expired — connect GitHub again.' });
    githubUsername = ghSession.githubUsername;
    githubToken = ghSession.githubToken || githubToken || null;
    await store.deleteSession(req.body.gh_token); // one-time claim
  }
  if (!githubUsername) return res.status(400).json({ error: 'GitHub username is required.' });
  const all = await store.getUsers();
  const user = all.find((u) => u.name === req.session.name);
  if (!user) return res.status(404).json({ error: 'Member not found.' });
  user.githubUsername = githubUsername;
  user.logRepo = logRepo || `${githubUsername}/arc-logs`;
  await store.saveUsers(all);
  req.session.githubUsername = githubUsername;
  req.session.githubToken = githubToken || req.session.githubToken || null;
  await store.setSession(req.token, req.session);
  res.json({ ok: true, logRepo: user.logRepo });
}));

// ---------- daily logs ----------
app.get('/api/logs', ah(async (req, res) => {
  const logs = await store.getLogs();
  const { member, domain, q } = req.query;
  res.json(logs.filter((l) => (!member || l.member === member) && (!domain || l.domain === domain) && (!q || JSON.stringify(l).toLowerCase().includes(String(q).toLowerCase()))));
}));

app.post('/api/logs', auth, ah(async (req, res) => {
  const { date, learned, implemented, problems, next } = req.body || {};
  if (!date || !learned || !implemented) return res.status(400).json({ error: 'Date, what you learned and what you implemented are required.' });
  const all = await store.getUsers();
  const user = all.find((u) => u.name === req.session.name) || { domain: '' };
  const log = { id: crypto.randomUUID(), date, member: req.session.name, domain: user.domain, learned, implemented, problems: problems || '', next: next || '', syncedToGithub: false, createdAt: new Date().toISOString() };
  const logs = await store.getLogs();
  logs.unshift(log); await store.saveLogs(logs);
  // Sync to the member's personal repo — best effort, never blocks saving.
  if (req.session.githubToken && user.githubUsername) {
    try {
      const [owner, repo] = (user.logRepo || `${user.githubUsername}/arc-logs`).split('/');
      const filePath = `logs/${date}.md`;
      const content = Buffer.from(`# Daily log — ${date}\n\n**Member:** ${log.member}\n**Domain:** ${log.domain}\n\n## What I learned\n${learned}\n\n## What I implemented\n${implemented}\n\n## Problems faced\n${problems || '—'}\n\n## Next plan\n${next || '—'}\n`).toString('base64');
      const api = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
      const headers = { Authorization: 'Bearer ' + req.session.githubToken, 'User-Agent': 'arc-club-dashboard', Accept: 'application/vnd.github+json' };
      const existing = await fetch(api, { headers });
      const body = { message: `ARC daily log ${date} — ${log.member}`, content };
      if (existing.ok) { const cur = await existing.json(); body.sha = cur.sha; }
      const put = await fetch(api, { method: 'PUT', headers, body: JSON.stringify(body) });
      if (put.ok) { log.syncedToGithub = true; await store.saveLogs(logs); }
      else { console.warn('GitHub log sync failed:', put.status, await put.text().catch(() => '')); }
    } catch (err) { console.warn('GitHub log sync failed:', err.message); }
  }
  res.status(201).json(log);
}));

// ---------- domain questions ----------
// GET /api/questions is public (optionally ?domain=<slug>); POST needs a
// logged-in member session. Domain must be one of the 7 real slugs and
// the question must be non-empty. Stored like logs (arc:questions).
const QUESTION_DOMAINS = ['mechanical', 'electronics', 'control', 'perception', 'ai-ml', 'ros-sim', 'navigation'];
app.get('/api/questions', ah(async (req, res) => {
  const all = await store.getQuestions();
  const { domain } = req.query;
  res.json(domain ? all.filter((q) => q.domain === domain) : all);
}));

app.post('/api/questions', auth, ah(async (req, res) => {
  const { domain, question } = req.body || {};
  if (!QUESTION_DOMAINS.includes(domain)) return res.status(400).json({ error: 'Unknown domain.' });
  const text = String(question || '').trim();
  if (!text) return res.status(400).json({ error: 'Question cannot be empty.' });
  if (text.length > 500) return res.status(400).json({ error: 'Question is too long (500 characters max).' });
  const q = { id: crypto.randomUUID(), domain, question: text, member: req.session.name, createdAt: new Date().toISOString() };
  const all = await store.getQuestions();
  all.unshift(q); await store.saveQuestions(all);
  res.status(201).json(q);
}));

// ---------- member photos ----------
// GET /api/photos is public (the Teams page is the club overview). POST
// stores the photo for the LOGGED-IN member only. Photos are data-URL
// images, max ~600 KB of binary data (~820,000 chars as base64). Stored
// like logs/questions (arc:photos). Photos are club-visible — the team
// page is public — so the frontend says so in the upload hint.
const MAX_PHOTO_CHARS = 820000;
const PHOTO_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
app.get('/api/photos', ah(async (req, res) => {
  res.json(await store.getPhotos());
}));

app.post('/api/photos', auth, ah(async (req, res) => {
  const { photo } = req.body || {};
  if (typeof photo !== 'string' || !PHOTO_RE.test(photo)) return res.status(400).json({ error: 'Photo must be a PNG, JPEG, WebP or GIF image.' });
  if (photo.length > MAX_PHOTO_CHARS) return res.status(400).json({ error: 'Photo is too large — keep it under ~600 KB.' });
  const photos = await store.getPhotos();
  photos[req.session.name] = photo;
  await store.savePhotos(photos);
  res.json({ ok: true });
}));

// ---------- meetings ----------
// GET /api/meetings is public (the Meetings page is member-visible). POST
// needs a logged-in Admin or Mentor session. A meeting needs a title and a
// parseable date+time; purpose / expected outcome are optional text.
// Stored like logs/questions (arc:meetings).
app.get('/api/meetings', ah(async (req, res) => {
  res.json(await store.getMeetings());
}));

app.post('/api/meetings', auth, requireAdminOrMentor, ah(async (req, res) => {
  const { title, date, purpose, expectedOutcome } = req.body || {};
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return res.status(400).json({ error: 'A meeting title is required.' });
  if (!date || isNaN(new Date(date))) return res.status(400).json({ error: 'A valid meeting date and time are required.' });
  const m = { id: crypto.randomUUID(), title: cleanTitle, date, purpose: String(purpose || '').trim(), expectedOutcome: String(expectedOutcome || '').trim(), createdBy: req.session.name, createdAt: new Date().toISOString() };
  const all = await store.getMeetings();
  all.unshift(m); await store.saveMeetings(all);
  res.status(201).json(m);
}));

app.get('/', (req, res) => res.json({ ok: true, service: 'arc-club-server', docs: 'See README.md. Frontend lives in /frontend, deploy it to GitHub Pages.' }));

// Error handler for async store failures (see `ah` above).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error.' });
});

module.exports = app;

// Only listen when run directly (node server.js). On Vercel, api/index.js
// requires this module and Vercel invokes the exported app instead.
if (require.main === module) {
  app.listen(PORT, () => console.log(`ARC club server running on http://localhost:${PORT} (frontend: ${FRONTEND_URL})`));
}
