// FETCH data when page starts
async function loadFromServer() {
  const res = await fetch('http://localhost:3000/api/load');
  const data = await res.json();
  if (data.content) {
    document.getElementById('note-area').value = data.content;
    localStorage.setItem('activeNote', data.content);
  }
}

// SYNC data every 10 seconds (Throttled)
setInterval(async () => {
  const currentContent = localStorage.getItem('activeNote');
  const lastSynced = localStorage.getItem('lastSyncedContent');

  if (currentContent !== lastSynced) {
    try {
      const res = await fetch('http://localhost:3000/api/sync', {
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