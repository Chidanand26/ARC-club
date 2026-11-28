# ARC Dashboard

**ARC — Automation & Robotics Club, KLE Technological University, Hubballi.**
Built by ARC members, for ARC members.

The club dashboard: 8 core learning paths for every member, a learning path
for each of the 7 domains, the MicroDuck first project (simulation-first
miniature bipedal autonomous robot), domain teams, the semester plan, and
daily logs — with a login system and GitHub sync so each member's work also
builds up their own GitHub profile.

Live repo: https://github.com/Chidanand26/ARC-club

## What's inside

```
ARC-club/
├── frontend/                 # Static site — no build step, deployable to GitHub Pages
│   ├── index.html            # Dashboard (Today, Core Paths, Domain Paths, MicroDuck, Teams, Logs, Plan, Admin)
│   ├── styles.css
│   ├── app.js                # Renders data.json; login + logs (browser or backend API)
│   ├── data.js               # Points at data.json; edit data.json to change content
│   └── data.json             # ALL content: 8 core levels, 7 domain paths (46 resources),
│                             #   MicroDuck, 7 teams / 18 members, semester plan
├── server/                   # Node.js + Express backend (login, logs API, GitHub sync)
│   ├── server.js
│   ├── package.json
│   └── data/                 # Runtime JSON storage (logs.json, users.json) — not committed
├── .github/workflows/pages.yml   # Deploys frontend/ to GitHub Pages on every push to main
├── .env.example              # Copy to server/.env — never commit a real .env
├── CONTRIBUTING.md
└── LICENSE (MIT)
```

### Content (already in `frontend/data.json` — edit that file, not the code)
- **8 core learning paths** for every member: Immersive Linear Algebra, Falstad, Ciechanowski Gears, Inverse Kinematics, Kalman Filter in Pictures, MuJoCo Demo, Karpathy ConvNetJS RL demo, LeRobot Visualize Dataset.
- **7 domain learning paths** (beginner → advanced, free first, all links verified live 28 Nov 2026), each with a ★ Start Here: Mechanical/CAD (FreeCAD), Electronics (ESP32 servo), Control (Modern Robotics), Perception (OpenCV), AI/ML (Kaggle Learn), ROS/Sim (ROS 2 Jazzy), Navigation (PythonRobotics).
- **MicroDuck** — simulation-first bipedal robot: 8-week roadmap, tech stack, 10-point hardware-purchase checklist, 100-point evaluation (learning 20, implementation 30, demo 25, documentation 15, collaboration 10).
- **Teams** — 18 members, alphabetical within each domain, with per-member MicroDuck tasks.
- **Semester plan** — Phase 0 Skillmax (now–Dec 2026), Phase 1 MicroDuck (Jan–May 2027), Phase 2 ARC Yard (7×7 ft MoCap workspace; AMRs/drones/arms already almost ready, not rebuilt, plus humanoid and a quadruped built in that phase), Phase 3 Big Humanoid (~1 year).

## Login — how it works

No public sign-up. Two login routes; either works, and the app works with
neither configured (browse-only + browser-local logs).

1. **Club-issued codes (fallback, works with zero config).** A Mentor or the
   Captain is the admin. On first run, the first admin is created via
   `POST /api/admin/bootstrap` (or the Admin tab in frontend-only mode) and
   sets a code for each member. Members log in with their name + code.
   Roles: **Member** (own plan/tasks/progress/logs), **Lead** (checks in on
   their domain teammates), **Admin — Mentor + Captain** (add/remove members,
   set/reset codes, set goals, see everything). No passwords are invented for
   members — an admin sets each code and gives it to that member privately.
2. **GitHub OAuth (production login).** Members sign in with GitHub
   ("Sign in with GitHub"). Requires the OAuth App below. Once connected,
   a member's daily logs are also written to their personal repo.

## Deploy — step by step (zero investment)

### 1. Push this code to the repo
```bash
cd ARC-club
git init
git add .
git commit -m "ARC dashboard: MicroDuck, domain paths, login, daily logs"
git branch -M main
git remote add origin https://github.com/Chidanand26/ARC-club.git
git push -u origin main
```
(The repo currently exists and is empty, so the first push creates `main`.)

### 2. Frontend → GitHub Pages (free)
1. GitHub repo → **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` — `.github/workflows/pages.yml` validates `data.json`
   and deploys `frontend/` automatically. Your site will be at
   `https://chidanand26.github.io/ARC-club/`.
4. In frontend-only mode (no backend), login and logs work in the browser
   (localStorage). That is fine for a demo; for real multi-device login,
   deploy the backend (step 3) and set `window.ARC_API_BASE` in
   `frontend/app.js` to your backend URL.

### 3. Backend → Render free tier (free)
1. https://render.com → New → **Web Service** → connect the `ARC-club` repo.
2. Root Directory: `server`. Build Command: `npm install`. Start Command: `npm start`.
3. Environment variables (Render → Environment): copy the names from
   `.env.example` — `FRONTEND_URL` (your GitHub Pages URL), `SESSION_SECRET`
   (a long random string, e.g. `openssl rand -hex 32`), and the GitHub
   OAuth values from step 4.
4. Note the backend URL, e.g. `https://arc-club-api.onrender.com`, and set
   `window.ARC_API_BASE = 'https://arc-club-api.onrender.com'` at the top
   of `frontend/app.js`, then push again. (Render free tier sleeps after
   inactivity — the first request after a pause can take ~30 s.)

### 4. GitHub OAuth App (for "Sign in with GitHub" + log sync)
1. GitHub → your profile → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Application name: `ARC Club Dashboard`. Homepage URL: your frontend URL
   (e.g. `https://chidanand26.github.io/ARC-club/`).
   Authorization callback URL: `<your-backend-url>/auth/github/callback`
   (e.g. `https://arc-club-api.onrender.com/auth/github/callback`).
3. Copy the **Client ID** and generate a **Client Secret**; put them in the
   backend as `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and set
   `GITHUB_CALLBACK_URL` to the callback URL above.
4. Without these set, `/auth/github` returns a clear "not configured" message
   and club-code login keeps working — nothing breaks.

### 5. How members connect GitHub (and how logs sync to personal repos)
1. Member logs in (club code or GitHub), then clicks **Connect GitHub**.
2. They authorise the ARC OAuth App. Their GitHub username is linked to
   their club member record — usernames are never invented; each member
   connects their own account.
3. Their daily log target defaults to `<their-username>/arc-logs`
   (a repo in their own account; they create it once, or an admin can).
   The member can change the target repo in their profile.
4. Every daily log they save is then written twice: once in the club
   dashboard, and once as `logs/YYYY-MM-DD.md` in their personal repo —
   so their GitHub profile shows real, dated work. If GitHub sync fails
   (no token, repo missing, API error), the club log is still saved and the
   response says `syncedToGithub: false` — sync failure never loses a log.

## Run locally
```bash
# Frontend only (no backend needed)
python3 -m http.server --directory frontend 8080
# → open http://localhost:8080

# With backend
cp .env.example server/.env   # fill in values
cd server && npm install && npm start
# → backend on http://localhost:3000
# → set window.ARC_API_BASE = 'http://localhost:3000' in frontend/app.js
```

## Still needed from the club (not in this repo)
- **The 18 members' GitHub usernames** — each member connects their own
  account; no usernames are invented here.
- **The GitHub OAuth App** (step 4) — created in the club's GitHub account.
- **First admin** — the first Mentor/Captain sets their code on first run;
  they then issue codes to everyone else.

## Contributing
See `CONTRIBUTING.md`. Content edits go in `frontend/data.json`.
Learning-path links must be checked live before they are added.
