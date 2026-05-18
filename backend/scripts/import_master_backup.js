const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI (or MONGO_URI) in env');
  process.exit(1);
}

const backupPath = process.argv[2];
const usernameArg = process.argv[3];

if (!backupPath) {
  console.error('Usage: node import_master_backup.js /path/to/anotequest_master_backup.json [username]');
  process.exit(1);
}

const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
const username = (usernameArg || backup.anotequest_username || '').trim();
if (!username) {
  console.error('Could not determine username (backup missing anotequest_username). Pass username as 2nd arg.');
  process.exit(1);
}

const UserSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

const NoteSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    clientId: { type: String, required: true },
    content: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);
NoteSchema.index({ ownerId: 1, clientId: 1 }, { unique: true });

const UserDataSchema = new mongoose.Schema(
  {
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
    theme: String,
  },
  { timestamps: true, versionKey: false }
);

const User = mongoose.model('User', UserSchema);
const Note = mongoose.model('Note', NoteSchema);
const UserData = mongoose.model('UserData', UserDataSchema);

function toServerNotes(localNotes) {
  const arr = Array.isArray(localNotes) ? localNotes : [];
  return arr
    .map((n) => {
      const clientId = String(n?.id ?? '');
      if (!clientId) return null;
      return {
        ownerId: null, // filled later
        clientId,
        content: JSON.stringify(n),
        updatedAt: n?.updatedAt || n?.createdAt || new Date().toISOString(),
      };
    })
    .filter(Boolean);
}

(async () => {
  await mongoose.connect(MONGODB_URI);
  console.log(`Connected (db=${mongoose.connection.name})`);

  const user = await User.findOne({ username });
  if (!user) {
    console.error(`No User found with username="${username}". Please sign up with that username first, or pass the username you used.`);
    process.exit(1);
  }

  const count = (x) => (Array.isArray(x) ? x.length : 0);

  const userDataPayload = {
    ownerId: user._id,
    username,
    stats: backup.anotequest_stats || {},
    folders: backup.anotequest_folders || [],
    notes: backup.anotequest_notes || [],
    images: backup.anotequest_images || [],
    note_stickers: backup.anotequest_note_stickers || [],
    todos: backup.anotequest_todos || [],
    characters: backup.anotequest_characters || [],
    sources: backup.anotequest_sources || [],
    stickers: backup.anotequest_stickers || [],
    tables: backup.anotequest_tables || [],
    drawings: backup.anotequest_drawings || [],
    trash: backup.anotequest_trash || [],
    theme: backup.theme || 'dark',
  };

  console.log(`Payload counts: folders=${count(userDataPayload.folders)} notes=${count(userDataPayload.notes)} images=${count(userDataPayload.images)} todos=${count(userDataPayload.todos)} note_stickers=${count(userDataPayload.note_stickers)} sources=${count(userDataPayload.sources)}`);

  const up = await UserData.findOneAndUpdate(
    { ownerId: user._id },
    userDataPayload,
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  console.log(`Upserted UserData _id=${up._id}`);
  const verify = await UserData.findById(up._id).lean();
  console.log(`Verified counts: images=${count(verify?.images)} folders=${count(verify?.folders)} todos=${count(verify?.todos)}`);

  // Also populate Note collection so the current app sync logic can load notes
  const serverNotes = toServerNotes(backup.anotequest_notes).map((n) => ({ ...n, ownerId: user._id }));
  await Note.deleteMany({ ownerId: user._id });
  if (serverNotes.length) {
    await Note.insertMany(serverNotes, { ordered: false });
  }
  console.log(`Replaced Note docs for user: ${serverNotes.length} notes`);

  await mongoose.disconnect();
  console.log('Done');
})().catch(async (err) => {
  console.error('Import failed:', err);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
