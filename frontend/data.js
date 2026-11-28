// ARC Dashboard — content data lives in data.json (single source of truth).
// Edit data.json to change club content (levels, domain paths, teams, plan,
// MicroDuck) without touching any code. This file only exposes the fetch
// helper used by app.js; it contains no content of its own.
//
// If you open index.html directly from disk (file://), fetch() of data.json
// may be blocked by the browser — serve the folder instead, e.g.:
//   npx serve frontend        or:   python3 -m http.server --directory frontend
// GitHub Pages serves data.json normally, so no action is needed there.
window.ARC_DATA_URL = 'data.json';
