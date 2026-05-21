// 1. Define the base URL dynamically
// If live on Vercel, it uses your environment variable. 
// If working locally, it falls back to your Node backend on port 10000.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:10000';

// FETCH data when page starts
async function loadFromServer() {
  try {
    // Uses the backtick syntax to inject the correct backend domain cleanly
    const res = await fetch(`${API_BASE_URL}/api/load`);
    const data = await res.json();
    if (data.content) {
      document.getElementById('note-area').value = data.content;
      localStorage.setItem('activeNote', data.content);
    }
  } catch (err) {
    console.error("Failed to load initial note data:", err);
  }
}

// SYNC data every 10 seconds (Throttled)
setInterval(async () => {
  const currentContent = localStorage.getItem('activeNote');
  const lastSynced = localStorage.getItem('lastSyncedContent');

  if (currentContent !== lastSynced) {
    try {
      // Uses the dynamic base URL here as well
      const res = await fetch(`${API_BASE_URL}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: currentContent })
      });
      if (res.ok) {
        localStorage.setItem('lastSyncedContent', currentContent);
        console.log("Cloud sync successful");
      }
    } catch (e) {
      console.log("Sync failed - will retry later");
    }
  }
}, 10000);