const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI (or MONGO_URI)');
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

const User = mongoose.model('User', UserSchema);

(async () => {
  await mongoose.connect(MONGODB_URI);
  const users = await User.find({}).select({ username: 1, createdAt: 1 }).lean();
  console.log(`Connected (db=${mongoose.connection.name})`);
  console.log('Users:');
  for (const u of users) console.log(`- ${u.username} (${u.createdAt?.toISOString?.() || u.createdAt})`);
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error(e);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
