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
app.use(express.json({ limit: '50mb' }));

const PORT = process.env.PORT || 10000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
const { JWT_SECRET } = process.env;

if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI (or MONGO_URI) in environment');
}
if (!JWT_SECRET) {
  console.error('Missing JWT_SECRET in environment');
}

let lastMongoError = null;

mongoose
  .connect(MONGODB_URI)
  .then(() => console.log(`Connected to MongoDB (db=${mongoose.connection.name})`))
  .catch((err) => {
    lastMongoError = err;
    console.error('MongoDB connection error:', err);
  });

mongoose.connection.on('error', (err) => {
  lastMongoError = err;
});

function requireDb(req, res, next) {
  if (mongoose.connection.readyState === 1) return next();
  return res.status(503).json({
    error: 'Database not connected',
    mongoState: mongoose.connection.readyState,
    details: lastMongoError?.message || null,
  });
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

const UserDataSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  username: String,
  stats: Object,
  folders: Array,
  notes: Array,
  images: Array,
  note_stickers: Array,
  todos: Array,
  characters: Array,
  sources: Array,
  stickers: Array,
  tables: Array,
  drawings: Array,
  trash: Array,
  theme: String
}, { timestamps: true, versionKey: false });

const User = mongoose.model('User', UserSchema);
const Note = mongoose.model('Note', NoteSchema);
const UserData = mongoose.model('UserData', UserDataSchema);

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

app.get('/api/health', (req, res) => {
  res.json({
    ok: mongoose.connection.readyState === 1,
    mongoState: mongoose.connection.readyState,
    dbName: mongoose.connection.name,
    details: lastMongoError?.message || null,
    jwtSecretPresent: !!JWT_SECRET,
  });
});

app.get('/api/link-preview', async (req, res) => {
  const url = String(req.query?.url || '').trim();
  if (!url) return res.status(400).json({ error: 'url required' });
  if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'url must start with http(s)://' });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch('https://jsonlink.io/api/extract?url=' + encodeURIComponent(url), {
      signal: controller.signal,
      headers: { 'User-Agent': 'AnoteQuest/1.0' },
    });

    const body = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.send(body);
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'preview fetch timeout' : (err?.message || 'preview fetch failed');
    res.status(502).json({ error: msg });
  } finally {
    clearTimeout(timeout);
  }
});
app.use('/api', requireDb);

function authRequired(req, res, next) {
  if (!JWT_SECRET) return res.status(500).json({ error: 'Server misconfigured: missing JWT_SECRET' });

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

  let userData = await UserData.findOne({ ownerId: user._id }).lean();
  if (!userData) {
    userData = await UserData.create({ ownerId: user._id, username: user.username });
    userData = userData.toObject();
  }

  if (!JWT_SECRET) return res.status(500).json({ error: 'Server misconfigured: missing JWT_SECRET' });
  const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, userId: user._id, notes, userData });
});

// Get full user data snapshot
app.get('/api/userdata', authRequired, async (req, res) => {
  let userData = await UserData.findOne({ ownerId: req.userId }).lean();
  if (!userData) {
    const user = await User.findById(req.userId).lean();
    const created = await UserData.create({ ownerId: req.userId, username: user?.username });
    userData = created.toObject();
  }
  res.json({ userData });
});

// Upsert user data (partial updates supported; fields omitted are left unchanged)
app.post('/api/userdata', authRequired, async (req, res) => {
  const payload = req.body?.userData;
  if (!payload || typeof payload !== 'object') return res.status(400).json({ error: 'userData required' });

  const allowedFields = [
    'username',
    'stats',
    'folders',
    'notes',
    'images',
    'note_stickers',
    'todos',
    'characters',
    'sources',
    'stickers',
    'tables',
    'drawings',
    'trash',
    'theme',
  ];

  const $set = {};
  for (const key of allowedFields) {
    if (payload[key] !== undefined) $set[key] = payload[key];
  }

  try {
    const updated = await UserData.findOneAndUpdate(
      { ownerId: req.userId },
      { $set, $setOnInsert: { ownerId: req.userId } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    res.json({ userData: updated });
  } catch (err) {
    console.error('UserData save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to save userData' });
  }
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

// Upload prebuilt backup data
app.post('/api/upload-backup', authRequired, async (req, res) => {
  try {
    const fullBackup = req.body;
    if (!fullBackup || typeof fullBackup !== 'object') {
      return res.status(400).json({ error: 'Invalid backup data' });
    }

    const userData = {
      username: fullBackup.anotequest_username || fullBackup.username || 'user',
      stats: fullBackup.anotequest_stats || fullBackup.stats || {},
      folders: fullBackup.anotequest_folders || fullBackup.folders || [],
      notes: fullBackup.anotequest_notes || fullBackup.notes || [],
      images: fullBackup.anotequest_images || fullBackup.images || [],
      note_stickers: fullBackup.anotequest_note_stickers || fullBackup.note_stickers || [],
      todos: fullBackup.anotequest_todos || fullBackup.todos || [],
      characters: fullBackup.anotequest_characters || fullBackup.characters || [],
      sources: fullBackup.anotequest_sources || fullBackup.sources || [],
      theme: fullBackup.theme || 'dark',
    };

    const updated = await UserData.findOneAndUpdate(
      { ownerId: req.userId },
      { ...userData, ownerId: req.userId },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    res.json({ message: 'Backup uploaded successfully', userData: updated });
  } catch (err) {
    console.error('Backup upload error:', err);
    res.status(500).json({ error: err?.message || 'Backup upload failed' });
  }
});

if (process.env.SERVE_FRONTEND === 'true' || process.env.NODE_ENV === 'production') {
  serveFrontendIfBuilt();
}

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
const express = require('express');
const cors = require('cors');
const app = express();

// Allow requests from localhost (for dev) and your live frontend
const allowedOrigins = [
  'http://localhost:5173', 
  'https://anote-quest-3k65.vercel.app' // Replace with your actual Vercel URL
];

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) === -1) {
      const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
      return callback(new Error(msg), false);
    }
    return callback(null, true);
  },
  credentials: true
}));
