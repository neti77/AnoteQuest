const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI (or MONGO_URI)');
  process.exit(1);
}

const username = process.argv[2];
const newPassword = process.argv[3];

if (!username || !newPassword) {
  console.error('Usage: node set_password.js <username> <newPassword>');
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
  console.log(`Connected (db=${mongoose.connection.name})`);

  const user = await User.findOne({ username });
  if (!user) {
    console.error(`No user found: ${username}`);
    process.exit(1);
  }

  user.password = await bcrypt.hash(newPassword, 10);
  await user.save();

  console.log(`Password updated for ${username}`);
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error(e);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
