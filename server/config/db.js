const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

let isConnected = false;
let isFallback = false;

const FALLBACK_FILE = path.join(__dirname, '..', 'data', 'store.json');

// Ensure data folder exists
const dataDir = path.dirname(FALLBACK_FILE);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Initialize fallback JSON store if not exists
if (!fs.existsSync(FALLBACK_FILE)) {
  fs.writeFileSync(FALLBACK_FILE, JSON.stringify({
    students: [],
    predictions: [],
    settings: { autoTrain: true, alertThreshold: 0.5 }
  }, null, 2), 'utf-8');
}

function loadFallback() {
  try {
    return JSON.parse(fs.readFileSync(FALLBACK_FILE, 'utf-8'));
  } catch (e) {
    return { students: [], predictions: [], settings: {} };
  }
}

function saveFallback(data) {
  try {
    fs.writeFileSync(FALLBACK_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save fallback data:', e.message);
  }
}

async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/student_performance';
  console.log(`[Database] Attempting MongoDB connection to: ${uri}`);

  try {
    mongoose.set('strictQuery', false);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 1000, // Quick timeout if Mongo isn't running locally
    });
    isConnected = true;
    isFallback = false;
    console.log('✓ [Database] Connected to MongoDB successfully.');
  } catch (err) {
    isConnected = false;
    isFallback = true;
    console.warn(`! [Database] MongoDB unreachable (${err.message}).`);
    console.warn('✓ [Database] Seamlessly activated Embedded Local JSON Document Store.');
  }
}

module.exports = {
  connectDB,
  getStatus: () => ({
    isConnected,
    isFallback,
    mode: isConnected ? 'MongoDB (Active)' : 'Embedded Document Store (Fallback)',
    uri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/student_performance'
  }),
  loadFallback,
  saveFallback
};
