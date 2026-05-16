const express = require('express');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
app.use(express.json());

// Connect to Atlas
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log("Connected to MongoDB Atlas!"))
  .catch(err => console.error("Connection error:", err));

// Define what a "Note" looks like (Schema)
const NoteSchema = new mongoose.Schema({
  content: String,
  updatedAt: { type: Date, default: Date.now }
});
const Note = mongoose.model('Note', NoteSchema);

// Endpoint to SAVE data
app.post('/api/sync', async (req, res) => {
  try {
    // We update the same document for now to keep it simple
    const result = await Note.findOneAndUpdate({}, 
      { content: req.body.content, updatedAt: new Date() }, 
      { upsert: true, new: true }
    );
    res.status(200).json(result);
  } catch (err) {
    res.status(500).send(err);
  }
});

// Endpoint to FETCH data
app.get('/api/load', async (req, res) => {
  const note = await Note.findOne({});
  res.json(note || { content: "" });
});

app.listen(3000, () => console.log('Server running on port 3000'));