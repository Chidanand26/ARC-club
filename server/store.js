// ARC Club Dashboard — storage layer (store.js).
//
// Two backends behind one async API, so the same server.js runs both
// locally and on Vercel serverless:
//
//  1. Upstash Redis (production, Vercel): when UPSTASH_REDIS_REST_URL and
//     UPSTASH_REDIS_REST_TOKEN are set, all data lives in Redis. This is
//     required on Vercel because the serverless filesystem is ephemeral —
//     JSON files written to disk would be wiped on every invocation, and
//     an in-memory sessions Map would be wiped with them.
//  2. JSON files + in-memory sessions (local dev fallback): when the
//     Upstash vars are NOT set, storage behaves exactly like the original
//     server — users.json / logs.json under ./data, sessions in a Map.
//     Same function signatures, no behaviour change.
//
// Keys (Redis):  arc:users            — JSON blob, array of member records
//                arc:logs             — JSON blob, array of log records
//                arc:questions        — JSON blob, array of domain questions
//                arc:meetings         — JSON blob, array of meeting records
//                arc:photos           — JSON blob, { memberName: dataUrl } map
//                arc:session:<token>  — JSON blob, one login session, TTL 7 days
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_KEY = 'arc:users';
const LOGS_KEY = 'arc:logs';
const QUESTIONS_KEY = 'arc:questions';
const MEETINGS_KEY = 'arc:meetings';
const PHOTOS_KEY = 'arc:photos';
const SESSION_PREFIX = 'arc:session:';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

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

const seedUsers = () => MEMBERS.map((m) => ({ ...m, role: 'Member', codeHash: null, githubUsername: null, logRepo: null }));

// ---------- Redis client (lazy, only when configured) ----------
let redis = null;
let redisTried = false;
function getRedis() {
  if (redisTried) return redis;
  redisTried = true;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    // @upstash/redis is REST-based, so it works from serverless functions
    // with no persistent TCP connection. Redis.fromEnv() reads the two
    // UPSTASH_REDIS_REST_* vars above.
    const { Redis } = require('@upstash/redis');
    redis = Redis.fromEnv();
  }
  return redis;
}
function usingRedis() { return !!getRedis(); }

// ---------- local JSON-file fallback ----------
const localSessions = new Map(); // token -> session object (local dev only)
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}
function parseStored(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') { try { return JSON.parse(value); } catch { return null; } }
  return value; // @upstash/redis may already return a parsed object
}

// ---------- users ----------
async function getUsers() {
  const client = getRedis();
  if (client) {
    const stored = parseStored(await client.get(USERS_KEY));
    if (Array.isArray(stored) && stored.length > 0) return stored;
    const seeded = seedUsers();
    await client.set(USERS_KEY, JSON.stringify(seeded));
    return seeded;
  }
  if (!fs.existsSync(path.join(DATA_DIR, 'users.json'))) {
    const seeded = seedUsers();
    writeJson('users.json', seeded);
    return seeded;
  }
  const stored = readJson('users.json', []);
  return Array.isArray(stored) && stored.length > 0 ? stored : seedUsers();
}

async function saveUsers(users) {
  const client = getRedis();
  if (client) { await client.set(USERS_KEY, JSON.stringify(users)); return; }
  writeJson('users.json', users);
}

// ---------- logs ----------
async function getLogs() {
  const client = getRedis();
  if (client) {
    const stored = parseStored(await client.get(LOGS_KEY));
    return Array.isArray(stored) ? stored : [];
  }
  return readJson('logs.json', []);
}

async function saveLogs(logs) {
  const client = getRedis();
  if (client) { await client.set(LOGS_KEY, JSON.stringify(logs)); return; }
  writeJson('logs.json', logs);
}

// ---------- domain questions ----------
async function getQuestions() {
  const client = getRedis();
  if (client) {
    const stored = parseStored(await client.get(QUESTIONS_KEY));
    return Array.isArray(stored) ? stored : [];
  }
  return readJson('questions.json', []);
}

async function saveQuestions(questions) {
  const client = getRedis();
  if (client) { await client.set(QUESTIONS_KEY, JSON.stringify(questions)); return; }
  writeJson('questions.json', questions);
}

// ---------- meetings ----------
async function getMeetings() {
  const client = getRedis();
  if (client) {
    const stored = parseStored(await client.get(MEETINGS_KEY));
    return Array.isArray(stored) ? stored : [];
  }
  return readJson('meetings.json', []);
}

async function saveMeetings(meetings) {
  const client = getRedis();
  if (client) { await client.set(MEETINGS_KEY, JSON.stringify(meetings)); return; }
  writeJson('meetings.json', meetings);
}

// ---------- member photos ----------
async function getPhotos() {
  const client = getRedis();
  if (client) {
    const stored = parseStored(await client.get(PHOTOS_KEY));
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  }
  const stored = readJson('photos.json', {});
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
}

async function savePhotos(photos) {
  const client = getRedis();
  if (client) { await client.set(PHOTOS_KEY, JSON.stringify(photos)); return; }
  writeJson('photos.json', photos);
}

// ---------- sessions ----------
async function getSession(token) {
  if (!token) return null;
  const client = getRedis();
  if (client) return parseStored(await client.get(SESSION_PREFIX + token));
  return localSessions.get(token) || null;
}

async function setSession(token, session) {
  const client = getRedis();
  if (client) { await client.set(SESSION_PREFIX + token, JSON.stringify(session), { ex: SESSION_TTL_SECONDS }); return; }
  localSessions.set(token, session);
}

async function deleteSession(token) {
  if (!token) return;
  const client = getRedis();
  if (client) { await client.del(SESSION_PREFIX + token); return; }
  localSessions.delete(token);
}

module.exports = {
  MEMBERS,
  SESSION_TTL_SECONDS,
  usingRedis,
  getUsers,
  saveUsers,
  getLogs,
  saveLogs,
  getQuestions,
  saveQuestions,
  getMeetings,
  saveMeetings,
  getPhotos,
  savePhotos,
  getSession,
  setSession,
  deleteSession,
};
