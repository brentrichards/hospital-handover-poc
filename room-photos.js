const storeName = 'photos';
let connection;

function openDatabase() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('hospital-handover-room-photos', 2);
    request.onupgradeneeded = () => {
      for (const name of [storeName, 'inspections']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      }
    };
    request.onblocked = () => reject(new Error('Close other open demo tabs and retry.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function access(mode, action, name = storeName) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    const request = action(transaction.objectStore(name));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function readInspection(key) {
  return access('readonly', store => store.get(key), 'inspections');
}

export function updateInspection(key, changes) {
  return access('readwrite', store => {
    const read = store.get(key);
    read.onsuccess = () => store.put({ ...read.result, ...changes }, key);
    return read;
  }, 'inspections');
}

export async function readRound(baseline, rooms) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['inspections', storeName], 'readonly');
    const inspections = transaction.objectStore('inspections');
    const photos = transaction.objectStore(storeName);
    const requests = rooms.map(room => ({
      inspection: inspections.get(`${baseline}:${room.id}`),
      photo: photos.get(room.number),
    }));
    transaction.oncomplete = () => resolve(requests.map(({ inspection, photo }) => ({
      inspection: inspection.result,
      photo: photo.result,
    })));
    transaction.onabort = () => reject(transaction.error);
  });
}

export function setupRoomPhotos() {
  const status = document.getElementById('stored-photo-status');
  const image = document.getElementById('stored-photo');
  const download = document.getElementById('download-photo');
  const remove = document.getElementById('remove-photo');
  let selectedRoom;
  let url;
  let viewVersion = 0;

  function render(room, blob) {
    if (url) URL.revokeObjectURL(url);
    url = blob ? URL.createObjectURL(blob) : undefined;
    image.hidden = download.hidden = remove.hidden = !url;
    if (url) {
      image.src = url;
      image.alt = `Saved photo for ${room}`;
      download.href = url;
      download.download = `${room}-photo.jpg`;
    } else {
      image.removeAttribute('src');
      download.removeAttribute('href');
    }
  }

  async function selectRoom(room) {
    selectedRoom = room;
    const version = ++viewVersion;
    render(room);
    status.textContent = room ? 'Checking this browser for a saved photo…' : '';
    if (!room) return;
    try {
      const blob = await access('readonly', store => store.get(room));
      if (version !== viewVersion) return;
      render(room, blob);
      status.textContent = blob
        ? 'Saved in this browser on this device.'
        : 'This room has no saved photo on this device.';
    } catch {
      if (version === viewVersion) status.textContent = 'The browser could not read local photo storage.';
    }
  }

  async function save(room, blob) {
    const previous = await access('readonly', store => store.get(room));
    if (previous && !window.confirm(`Replace the saved photo for ${room}?`)) return false;
    await access('readwrite', store => store.put(blob, room));
    if (room === selectedRoom) {
      viewVersion++;
      render(room, blob);
      status.textContent = `Photo saved for ${room} in this browser.`;
    }
    return true;
  }

  remove.addEventListener('click', async () => {
    const room = selectedRoom;
    if (!room || !window.confirm(`Remove the saved photo for ${room} from this device?`)) return;
    remove.disabled = true;
    try {
      await access('readwrite', store => store.delete(room));
      if (room === selectedRoom) {
        viewVersion++;
        render(room);
        status.textContent = `Saved photo removed from ${room}.`;
      }
    } catch {
      if (room === selectedRoom) status.textContent = 'The browser could not remove the saved photo. Try again.';
    } finally {
      remove.disabled = false;
    }
  });

  return { selectRoom, save };
}
