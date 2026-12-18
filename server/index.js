require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { connectDB, getStatus } = require('./config/db');
const { requireAuth } = require('./middleware/auth');

const statsRoutes = require('./routes/stats');
const studentRoutes = require('./routes/students');
const predictionRoutes = require('./routes/predictions');
const mlRoutes = require('./routes/ml');
const authRoutes = require('./routes/auth');
const telemetryRoutes = require('./routes/telemetry');

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 5000;

const ALLOWED_ORIGINS = new Set([
  'http://localhost:3001',
  'http://127.0.0.1:3001',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5000'
]);

// Security Headers & Restricted CORS
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com; frame-src https://accounts.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  );
  next();
});
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.has(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health Endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    database: getStatus(),
    uptime: process.uptime()
  });
});

// API Routes (Auth endpoints public as needed; data/ML routes strictly require valid Bearer JWT)
app.use('/api/auth', authRoutes);
app.use('/api/telemetry', telemetryRoutes);
app.use('/api/stats', requireAuth, statsRoutes);
app.use('/api/students', requireAuth, studentRoutes);
app.use('/api/predictions', requireAuth, predictionRoutes);
app.use('/api/ml', requireAuth, mlRoutes);

// Serve frontend build if exists
const clientDist = path.join(__dirname, '..', 'client', 'dist');
const fs = require('fs');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err.message);
  res.status(500).json({
    success: false,
    error: 'Internal Server Error'
  });
});

// Boot Server
async function startServer() {
  await connectDB();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`=======================================================`);
    console.log(`🚀 MERN API Server running on http://localhost:${PORT}`);
    console.log(`📡 Connected Python ML Service: ${process.env.PYTHON_API_URL || 'http://127.0.0.1:8501'}`);
    console.log(`📊 DB Status: ${getStatus().mode}`);
    console.log(`=======================================================`);
  });
}

startServer();
