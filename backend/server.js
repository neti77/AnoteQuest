const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: process.env.ENV_PATH || path.join(__dirname, '..', '.env') });

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
const { JWT_SECRET } = process.env;

if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI (or MONGO_URI) in environment');
}
if (!JWT_SECRET) {
  console.error('Missing JWT_SECRET in environment');
}

mongoose
  .connect(MONGODB_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch((err) => console.error('MongoDB connection error:', err));

function requireDb(req, res, next) {
  if (mongoose.connection.readyState === 1) return next();
  return res.status(503).json({ error: 'Database not connected' });
}

const UserSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

const NoteSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    clientId: { type: String, required: true },
    content: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

NoteSchema.index({ ownerId: 1, clientId: 1 }, { unique: true });

const User = mongoose.model('User', UserSchema);
const Note = mongoose.model('Note', NoteSchema);

function serveFrontendIfBuilt() {
  const buildDir = path.join(__dirname, '..', 'frontend', 'build');
  try {
    if (!fs.existsSync(buildDir)) return;
  } catch {
    return;
  }

  app.use(express.static(buildDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(buildDir, 'index.html'));
  });
}

app.use('/api', requireDb);

function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId = payload.id;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// 1. SIGNUP ROUTE
app.post('/api/auth/signup', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });

  const hashedPassword = await bcrypt.hash(password, 10);
  try {
    await User.create({ username, password: hashedPassword });
    res.status(201).json({ message: 'User created' });
  } catch (err) {
    if (err && err.code === 11000) return res.status(400).json({ error: 'Username already exists' });
    console.error('Signup error:', err);
    res.status(500).json({ error: err?.message || 'Failed to create user' });
  }
});

// 2. LOGIN ROUTE (The "Initial Pull")
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });

  const user = await User.findOne({ username });
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

  const notes = await Note.find({ ownerId: user._id }).lean();
  const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, userId: user._id, notes });
});

// Optional: fetch notes anytime
app.get('/api/notes', authRequired, async (req, res) => {
  const notes = await Note.find({ ownerId: req.userId }).lean();
  res.json({ notes });
});

// 3. FINAL SYNC ROUTE (The "Logout Push")
app.post('/api/sync-all', authRequired, async (req, res) => {
  const notes = Array.isArray(req.body?.notes) ? req.body.notes : [];

  try {
    await Note.deleteMany({ ownerId: req.userId });

    const docs = notes
      .map((n) => {
        const clientId = String(n?.clientId ?? n?.id ?? n?._id ?? '');
        if (!clientId) return null;

        const updatedAt = n?.updatedAt ? new Date(n.updatedAt) : new Date();
        const content = typeof n?.content === 'string' ? n.content : '';

        return { ownerId: req.userId, clientId, content, updatedAt };
      })
      .filter(Boolean);

    if (docs.length) await Note.insertMany(docs, { ordered: false });

    res.sendStatus(200);
  } catch (err) {
    res.status(500).json({ error: 'Sync failed' });
  }
});

// Backwards-compatible single-note endpoints (require auth)
app.post('/api/sync', authRequired, async (req, res) => {
  try {
    const result = await Note.findOneAndUpdate(
      { ownerId: req.userId, clientId: 'default' },
      { content: req.body?.content ?? '', updatedAt: new Date() },
      { upsert: true, new: true }
    ).lean();
    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({ error: 'Save failed' });
  }
});

app.get('/api/load', authRequired, async (req, res) => {
  const note = await Note.findOne({ ownerId: req.userId, clientId: 'default' }).lean();
  res.json(note || { content: '' });
});

if (process.env.SERVE_FRONTEND === 'true' || process.env.NODE_ENV === 'production') {
  serveFrontendIfBuilt();
}

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
