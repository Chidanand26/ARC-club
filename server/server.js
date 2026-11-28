// ARC Club Dashboard — backend (Node.js + Express, no database needed).
// Storage: JSON files under ./data (logs.json, users.json). Swap for a real
// database later if the club outgrows files — the API shape stays the same.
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
// Run:  cp ../.env.example .env   (fill in values)  →  npm install  →  npm start
// Env:  PORT (default 3000), FRONTEND_URL, SESSION_SECRET,
//       GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_CALLBACK_URL
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:8080';
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(express.json());

// ---------- tiny JSON-file store ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');

// Members seed — names/domains only, NO passwords, NO GitHub usernames.
// GitHub usernames are added when each member connects GitHub themselves.
// Roles: the first admin is bootstrapped by POST /api/admin/bootstrap.
const MEMBERS = [
  { name: 'Adarsh', domain: 'Mechanical Design and CAD' },
  { name: 'Amogh', domain: 'Drones and Autonomous Navigation' },
  { name: 'Anurag', domain: 'Perception' },
  { name: 'Chidanand', domain: 'Perception' },
  { name: 'Farah', domain: 'Mechanical Design and CAD' },
  { name: 'Gajanan', domain: 'Mechanical Design and CAD' },
  { name: 'Lakshmi', domain: 'Drones and Autonomous Navigation' },
  { name: 'Mrutyunjay', domain: 'Electronics and Embedded Systems' },
  { name: 'Nisha', domain: 'Mechanical Design and CAD' },
  { name: 'Pavanashree', domain: 'Electronics and Embedded Systems' },
  { name: 'Prithvi', domain: 'Control Systems and Mechatronics' },
  { name: 'Sampoorna', domain: 'Control Systems and Mechatronics' },
  { name: 'Shlok', domain: 'ROS, Simulation and Digital Twin' },
  { name: 'Soumya', domain: 'ROS, Simulation and Digital Twin' },
  { name: 'Srija', domain: 'Electronics and Embedded Systems' },
  { name: 'Srushti', domain: 'AI and Machine Learning' },
  { name: 'Sujal', domain: 'Drones and Autonomous Navigation' },
  { name: 'Supriya', domain: 'AI and Machine Learning' },
];
if (!fs.existsSync(path.join(DATA_DIR, 'users.json'))) {
  writeJson('users.json', MEMBERS.map((m) => ({ ...m, role: 'Member', codeHash: null, githubUsername: null, logRepo: null })));
}
const users = () => readJson('users.json', []);
const saveUsers = (u) => writeJson('users.json', u);
const sessions = new Map(); // token -> { name, role, githubUsername, githubToken }

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const s = sessions.get(token);
  if (!s) return res.status(401).json({ error: 'Not logged in.' });
  req.session = s; req.token = token; next();
}
function requireAdmin(req, res, next) {
  if (req.session.role !== 'Admin') return res.status(403).json({ error: 'Admin only.' });
  next();
}

app.get('/api/health', (req, res) => res.json({ ok: true, githubConfigured: !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) }));
app.get('/api/members', (req, res) => res.json(users().map(({ name, domain, role, githubUsername }) => ({ name, domain, role, githubUsername }))));

// ---------- club-code login ----------
app.post('/api/login', (req, res) => {
  const { name, code } = req.body || {};
  const user = users().find((u) => u.name === name);
  if (!user || !user.codeHash || user.codeHash !== hash(code || '')) {
    return res.status(401).json({ error: 'Wrong code, or no code has been issued for this member yet. Ask a Mentor or the Captain.' });
  }
  const token = newToken();
  sessions.set(token, { name: user.name, role: user.role, githubUsername: user.githubUsername, githubToken: null });
  res.json({ name: user.name, role: user.role, token, githubConnected: false });
});

// First admin bootstrap: only works while no admin exists yet.
// Body: { name, code } — name must be a member; they become Admin.
app.post('/api/admin/bootstrap', (req, res) => {
  const all = users();
  if (all.some((u) => u.role === 'Admin')) return res.status(403).json({ error: 'An admin already exists.' });
  const { name, code } = req.body || {};
  const user = all.find((u) => u.name === name);
  if (!user || !code) return res.status(400).json({ error: 'Valid member name and a code are required.' });
  user.role = 'Admin'; user.codeHash = hash(code); saveUsers(all);
  res.json({ ok: true, message: 'Admin created. Use the Admin tab to set codes for everyone else.' });
});

app.post('/api/admin/set-code', auth, requireAdmin, (req, res) => {
  const { name, code, role } = req.body || {};
  const all = users();
  const user = all.find((u) => u.name === name);
  if (!user || !code) return res.status(400).json({ error: 'Valid member name and a code are required.' });
  user.codeHash = hash(code);
  if (['Member', 'Lead', 'Admin'].includes(role)) user.role = role;
  saveUsers(all);
  res.json({ ok: true });
});

app.post('/api/admin/add-member', auth, requireAdmin, (req, res) => {
  const { name, domain } = req.body || {};
  if (!name || !domain) return res.status(400).json({ error: 'Name and domain are required.' });
  const all = users();
  if (all.some((u) => u.name === name)) return res.status(400).json({ error: 'Member already exists.' });
  all.push({ name, domain, role: 'Member', codeHash: null, githubUsername: null, logRepo: null });
  saveUsers(all); res.json({ ok: true });
});

app.post('/api/admin/remove-member', auth, requireAdmin, (req, res) => {
  const { name } = req.body || {};
  saveUsers(users().filter((u) => u.name !== name));
  res.json({ ok: true });
});

app.post('/api/logout', auth, (req, res) => { sessions.delete(req.token); res.json({ ok: true }); });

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

app.get('/auth/github/callback', async (req, res) => {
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
    sessions.set(token, { name: gh.login, role: 'Member', githubUsername: gh.login, githubToken: tokenData.access_token, githubOnly: true });
    const returnTo = (req.query.state || '').includes('|') ? (req.query.state || '').split('|')[1] : FRONTEND_URL;
    res.redirect(returnTo + (returnTo.includes('?') ? '&' : '?') + 'github=connected&gh_token=' + token);
  } catch (err) {
    res.status(500).send('GitHub login failed: ' + err.message);
  }
});

// Claim a GitHub login into a club member account (after club-code login).
app.post('/api/github/link', auth, (req, res) => {
  const { githubUsername, githubToken, logRepo } = req.body || {};
  if (!githubUsername) return res.status(400).json({ error: 'GitHub username is required.' });
  const all = users();
  const user = all.find((u) => u.name === req.session.name);
  if (!user) return res.status(404).json({ error: 'Member not found.' });
  user.githubUsername = githubUsername;
  user.logRepo = logRepo || `${githubUsername}/arc-logs`;
  saveUsers(all);
  req.session.githubUsername = githubUsername;
  req.session.githubToken = githubToken || req.session.githubToken || null;
  res.json({ ok: true, logRepo: user.logRepo });
});

// ---------- daily logs ----------
app.get('/api/logs', (req, res) => {
  const logs = readJson('logs.json', []);
  const { member, domain, q } = req.query;
  res.json(logs.filter((l) => (!member || l.member === member) && (!domain || l.domain === domain) && (!q || JSON.stringify(l).toLowerCase().includes(String(q).toLowerCase()))));
});

app.post('/api/logs', auth, async (req, res) => {
  const { date, learned, implemented, problems, next } = req.body || {};
  if (!date || !learned || !implemented) return res.status(400).json({ error: 'Date, what you learned and what you implemented are required.' });
  const user = users().find((u) => u.name === req.session.name) || { domain: '' };
  const log = { id: crypto.randomUUID(), date, member: req.session.name, domain: user.domain, learned, implemented, problems: problems || '', next: next || '', syncedToGithub: false, createdAt: new Date().toISOString() };
  const logs = readJson('logs.json', []);
  logs.unshift(log); writeJson('logs.json', logs);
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
      if (put.ok) { log.syncedToGithub = true; writeJson('logs.json', logs); }
      else { console.warn('GitHub log sync failed:', put.status, await put.text().catch(() => '')); }
    } catch (err) { console.warn('GitHub log sync failed:', err.message); }
  }
  res.status(201).json(log);
});

app.get('/', (req, res) => res.json({ ok: true, service: 'arc-club-server', docs: 'See README.md. Frontend lives in /frontend, deploy it to GitHub Pages.' }));

app.listen(PORT, () => console.log(`ARC club server running on http://localhost:${PORT} (frontend: ${FRONTEND_URL})`));
