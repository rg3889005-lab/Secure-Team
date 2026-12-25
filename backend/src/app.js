'use strict';

const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

// Load environment variables from backend/.env or root .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const organizationRoutes = require('./routes/organizations');
const projectRoutes = require('./routes/projects');
const taskRoutes = require('./routes/tasks');
const chatRoutes = require('./routes/chat');
const fileRoutes = require('./routes/files');
const documentRoutes = require('./routes/documents');
const whiteboardRoutes = require('./routes/whiteboards');
const meetingRoutes = require('./routes/meetings');
const notificationRoutes = require('./routes/notifications');
const invitationRoutes = require('./routes/invitations');
const securityRoutes = require('./routes/security');
const searchRoutes = require('./routes/search');
const aiRoutes = require('./routes/ai');
const adminRoutes = require('./routes/admin');
const { buildOpenApiSpec } = require('./docs/openapi');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const connectDB = require('./config/database');
const { getFrontendUrl } = require('./utils/frontendUrl');

const app = express();

// ─── Correlation ID Middleware ───────────────────────────────────────────────
app.use((req, res, next) => {
  const incoming = req.headers['x-request-id'];
  const correlationId = typeof incoming === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(incoming)
    ? incoming
    : crypto.randomUUID();
  req.correlationId = correlationId;
  res.setHeader('X-Request-Id', correlationId);
  next();
});

// ─── Security Headers ─────────────────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

// ─── Database Middleware (Required for Serverless & Cloud Deployments) ────────
app.use(async (req, res, next) => {
  if (req.path === '/' || req.path === '/health' || req.path === '/ready' || req.path === '/api/docs/openapi.json') {
    return next();
  }

  try {
    await connectDB();
  } catch (err) {
    console.error('Database connection error in request:', err.message);
  }

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: 'Database is currently unavailable. Please verify MONGODB_URI credentials in your environment variables.',
    });
  }

  next();
});

// ─── Strict CORS Allowlist ────────────────────────────────────────────────────
const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(new Set([
  process.env.FRONTEND_URL,
  'https://secure-team.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  ...extraOrigins,
].filter(Boolean)));

app.use(cors({
  origin: (origin, callback) => {
    const allowPreview = process.env.ALLOW_VERCEL_PREVIEWS === 'true' && /^https:\/\/secure-team-[a-z0-9-]+\.vercel\.app$/.test(origin || '');
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      allowPreview ||
      (process.env.NODE_ENV !== 'production' && /^http:\/\/localhost:\d+$/.test(origin))
    ) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Organization-Id', 'X-Request-Id'],
}));

// ─── Body Parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// ─── Logging ──────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// ─── Global Rate Limit ────────────────────────────────────────────────────────
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  message: { success: false, message: 'Too many requests. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
}));

// ─── Root, Health, Readiness & OpenAPI Docs ──────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    success: true,
    name: 'Secure-Team 2.0 API',
    version: '2.0.0',
    message: 'Secure-Team 2.0 Workspace API is running.',
    frontendUrl: getFrontendUrl(),
    health: '/health',
    readiness: '/ready',
    openapi: '/api/docs/openapi.json',
  });
});

app.get('/health', (req, res) => {
  res.json({ success: true, status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/ready', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const emailConfigured = require('./services/emailService').isEmailConfigured();
  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    status: dbReady ? 'ready' : 'degraded',
    checks: {
      database: dbReady ? 'connected' : 'disconnected',
      email: emailConfigured ? 'configured' : 'unconfigured',
      redis: process.env.REDIS_URL ? 'configured' : 'disabled',
      ai: (process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || process.env.OLLAMA_URL) ? 'configured' : 'disabled',
      meetings: (process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY) ? 'configured' : 'disabled',
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/docs/openapi.json', (req, res) => {
  res.json(buildOpenApiSpec());
});

// ─── API Route Registration (Mounted on both /api and /api/v1) ────────────────
const mountRoutes = (prefix) => {
  app.use(`${prefix}/auth`, authRoutes);
  app.use(`${prefix}/users`, userRoutes);
  app.use(`${prefix}/organizations`, organizationRoutes);
  app.use(`${prefix}/projects`, projectRoutes);
  app.use(`${prefix}/tasks`, taskRoutes);
  app.use(`${prefix}/conversations`, chatRoutes);
  app.use(`${prefix}/chat`, chatRoutes);
  app.use(`${prefix}/files`, fileRoutes);
  app.use(`${prefix}/documents`, documentRoutes);
  app.use(`${prefix}/whiteboards`, whiteboardRoutes);
  app.use(`${prefix}/meetings`, meetingRoutes);
  app.use(`${prefix}/notifications`, notificationRoutes);
  app.use(`${prefix}/invitations`, invitationRoutes);
  app.use(`${prefix}/security`, securityRoutes);
  app.use(`${prefix}/search`, searchRoutes);
  app.use(`${prefix}/ai`, aiRoutes);
  app.use(`${prefix}/admin`, adminRoutes);
};

mountRoutes('/api');
mountRoutes('/api/v1');

// ─── 404 & Error Handler ─────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
