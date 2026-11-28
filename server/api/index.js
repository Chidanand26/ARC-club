// Vercel serverless entry point: export the Express app; Vercel invokes it
// per request. No app.listen() here — server.js only listens when run
// directly (node server.js).
const app = require('../server');

module.exports = app;
