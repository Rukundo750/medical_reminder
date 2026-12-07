/**
 * Express application: security middleware, sessions, API routes and the
 * static frontend (HTML/CSS/Bootstrap/JS from ../frontend/public).
 */
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const env = require('./config/env');
const i18n = require('./i18n');
const apiRoutes = require('./routes/api');
const { notFound, errorHandler } = require('./middlewares/errorHandler');

const app = express();
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend', 'public');

app.disable('x-powered-by');

// Behind a hosting proxy (Render, Railway...) trust X-Forwarded-* so secure
// cookies and client IPs (rate limiting) work. Set TRUST_PROXY=1 there.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// Security headers incl. a Content-Security-Policy that blocks inline scripts (XSS, SRS 4.1).
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
    },
  },
}));

app.use(express.json({ limit: '100kb' }));
// Translate response messages into the user's language (X-Lang header / saved preference).
app.use('/api', i18n.middleware);

// Sessions stored in MySQL (table "sessions" is created automatically).
const sessionStore = new MySQLStore({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  ssl: env.db.ssl,
  clearExpired: true,
  checkExpirationInterval: 15 * 60 * 1000,
  expiration: env.session.maxAgeMs,
});

app.use(session({
  name: 'glmr.sid',
  secret: env.session.secret,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,           // not readable from JavaScript
    sameSite: 'strict',       // not sent on cross-site requests (CSRF protection)
    secure: env.isProduction, // HTTPS only in production
    maxAge: env.session.maxAgeMs,
  },
}));

// API responses must never be cached (they contain patient data).
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.get('/api/health', (req, res) => res.json({ success: true, status: 'ok' }));
app.use('/api', apiRoutes);
app.use('/api', notFound);

// Frontend
app.use(express.static(FRONTEND_DIR, { extensions: ['html'] }));
app.use(notFound);
app.use(errorHandler);

app.locals.sessionStore = sessionStore;

module.exports = app;
