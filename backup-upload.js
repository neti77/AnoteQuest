async function uploadMasterBackup(event) {
  const file = event.target.files[0];
  const reader = new FileReader();

  reader.onload = async (e) => {
    try {
      const fullBackup = JSON.parse(e.target.result);
      const token = localStorage.getItem('token');

      if (!token) {
        alert('Please log in first (token missing).');
        return;
      }

      const res = await fetch(`${location.origin}/api/upload-backup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(fullBackup),
      });

      if (res.ok) {
        const data = await res.json();
        alert('Migration Complete! Full app state saved to MongoDB (UserData).');
        console.log('Backup uploaded:', data);
      } else {
        const err = await res.text();
        alert(`Upload failed: ${res.status}\n\n${err}`);
      }
    } catch (error) {
      alert(`Error: ${error.message}`);
      console.error('Upload error:', error);
    }
  };

  reader.readAsText(file);
}

const input = document.createElement('input');
input.type = 'file';
input.accept = 'application/json';
input.onchange = uploadMasterBackup;
input.click();
