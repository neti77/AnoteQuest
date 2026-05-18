const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI (or MONGO_URI)');
  process.exit(1);
}

const username = process.argv[2];
if (!username) {
  console.error('Usage: node inspect_userdata.js <username>');
  process.exit(1);
}

const UserSchema = new mongoose.Schema(
  { username: { type: String, required: true, unique: true, trim: true }, password: String, createdAt: Date },
  { versionKey: false }
);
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
    stickers: Array,
    tables: Array,
    drawings: Array,
    trash: Array,
    theme: String,
  },
  { timestamps: true, versionKey: false }
);

const User = mongoose.model('User', UserSchema);
const UserData = mongoose.model('UserData', UserDataSchema);

function count(x) {
  return Array.isArray(x) ? x.length : 0;
}

(async () => {
  await mongoose.connect(MONGODB_URI);
  console.log(`Connected (db=${mongoose.connection.name})`);

  const user = await User.findOne({ username }).lean();
  if (!user) {
    console.error(`No user found: ${username}`);
    process.exit(1);
  }

  const ud = await UserData.findOne({ ownerId: user._id }).lean();
  if (!ud) {
    console.log('No UserData doc found for this user.');
    process.exit(0);
  }

  console.log('UserData counts:');
  console.log({
    folders: count(ud.folders),
    notes: count(ud.notes),
    images: count(ud.images),
    note_stickers: count(ud.note_stickers),
    todos: count(ud.todos),
    characters: count(ud.characters),
    sources: count(ud.sources),
    stickers: count(ud.stickers),
    tables: count(ud.tables),
    drawings: count(ud.drawings),
    trash: count(ud.trash),
    theme: ud.theme,
    updatedAt: ud.updatedAt,
  });

  await mongoose.disconnect();
})().catch(async (e) => {
  console.error(e);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
