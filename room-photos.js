import { carryDefects } from './visit-workflow.js?v=25';
import { applyChangeAction, isChangeRequest } from './change-workflow.js?v=25';

const storeName = 'photos';
export const photoKey = (baseline, room) => baseline === 'B01' ? room.number : `DEMO:${baseline}:${room.id}:01`;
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
    transaction.onabort = () => reject(transaction.error ?? new Error('The inspection changed in another tab.'));
  });
}

export function readInspection(key) {
  return access('readonly', store => store.get(key), 'inspections');
}

export function updateInspection(key, changes, expectedVisit) {
  return access('readwrite', store => {
    const read = store.get(key);
    read.onsuccess = () => {
      const saved = read.result;
      if (expectedVisit !== undefined && (saved?.visit ?? 1) !== expectedVisit) {
        store.transaction.abort();
        return;
      }
      const managed = Object.keys(saved?.changeWorkflows ?? {});
      if (changes.findings && managed.some(id => !changes.findings.some(item => item.id === id))) {
        store.transaction.abort();
        return;
      }
      const next = { ...saved, ...changes };
      if (changes.draft?.findings) {
        const retained = (saved?.findings ?? []).filter(item => managed.includes(item.id) && !changes.draft.findings.some(finding => finding.id === item.id));
        if (retained.length) next.draft = { ...changes.draft, findings: [...changes.draft.findings, ...retained] };
      }
      store.put(next, key);
    };
    return read;
  }, 'inspections');
}

export function savePlanRequest(key, request, expectedVisit) {
  return access('readwrite', store => {
    const read = store.get(key);
    read.onsuccess = () => {
      const saved = read.result ?? {};
      if ((saved.visit ?? 1) !== expectedVisit) {
        store.transaction.abort();
        return;
      }
      const findings = [...(saved.findings ?? []), request];
      const draft = saved.draft && { ...saved.draft, findings: [...(saved.draft.findings ?? []), request] };
      store.put({ ...saved, findings, draft, savedAt: request.createdAt }, key);
    };
    return read;
  }, 'inspections');
}

export async function saveChangeAction(key, id, expected, action, details) {
  let failure;
  let request;
  try {
    await access('readwrite', store => {
      const read = store.get(key);
      read.onsuccess = () => {
        try {
          const saved = read.result;
          const visit = saved?.visit ?? 1;
          const item = saved?.findings?.find(finding => finding.id === id);
          const current = saved?.changeWorkflows?.[id];
          if (!isChangeRequest(item) || visit !== expected.visit || (current?.events.length ?? 0) !== expected.eventCount) {
            throw new Error('The request or visit has changed. Close and reopen it before saving an action.');
          }
          if (action === 'submit' && saved.savedAt !== expected.savedAt) {
            throw new Error('The inspection has been updated. Reopen the request and review its scope before submitting.');
          }
          const workflow = applyChangeAction({ ...item, workflow: current }, action, details, visit, new Date().toISOString());
          const draft = saved.draft;
          const nextDraft = draft && !draft.findings?.some(finding => finding.id === id)
            ? { ...draft, findings: [...(draft.findings ?? []), item] } : draft;
          store.put({ ...saved, draft: nextDraft, changeWorkflows: { ...saved.changeWorkflows, [id]: workflow } }, key);
          request = { ...item, workflow };
        } catch (error) {
          failure = error;
          store.transaction.abort();
        }
      };
      return read;
    }, 'inspections');
    return request;
  } catch (error) {
    throw failure ?? error;
  }
}

export async function startReturnVisit(key, roomPhotoKey, expectedVisit, expectedSavedAt) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['inspections', storeName], 'readwrite');
    const inspections = transaction.objectStore('inspections');
    const photos = transaction.objectStore(storeName);
    const read = inspections.get(key);
    let error;
    read.onsuccess = () => {
      const saved = read.result;
      if (!saved?.savedAt || saved.draft || (saved.visit ?? 1) !== expectedVisit || saved.savedAt !== expectedSavedAt) {
        error = new Error('This inspection changed or has a draft. Reopen the room and save the inspection first.');
        transaction.abort();
        return;
      }
      const previousPhoto = photos.get(roomPhotoKey);
      previousPhoto.onsuccess = () => {
        const { history = [], draft, ...original } = saved;
        const findings = original.findings?.map(finding => ({ ...finding, id: finding.id ?? crypto.randomUUID() })) ?? [];
        inspections.put({
          visit: expectedVisit + 1,
          startedAt: new Date().toISOString(),
          findings: carryDefects(findings, expectedVisit),
          changeWorkflows: original.changeWorkflows,
          history: [...history, { ...original, visit: expectedVisit, findings, roomPhoto: previousPhoto.result }],
        }, key);
        photos.delete(roomPhotoKey);
      };
    };
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(error ?? transaction.error);
  });
}

export async function readRound(baseline, rooms) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['inspections', storeName], 'readonly');
    const inspections = transaction.objectStore('inspections');
    const photos = transaction.objectStore(storeName);
    const requests = rooms.map(room => ({
      inspection: inspections.get(`${baseline}:${room.id}`),
      photo: photos.get(photoKey(baseline, room)),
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
  let selectedKey;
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

  async function selectRoom(room, key = room) {
    selectedRoom = room;
    selectedKey = key;
    const version = ++viewVersion;
    render(room);
    status.textContent = room ? 'Checking this browser for a saved photo…' : '';
    if (!room) return;
    try {
      const blob = await access('readonly', store => store.get(key));
      if (version !== viewVersion) return;
      render(room, blob);
      status.textContent = blob
        ? 'Saved in this browser on this device.'
        : 'This room has no saved photo on this device.';
    } catch {
      if (version === viewVersion) status.textContent = 'The browser could not read local photo storage.';
    }
  }

  async function save(room, blob, key = room) {
    const previous = await access('readonly', store => store.get(key));
    if (previous && !window.confirm(`Replace the saved photo for ${room}?`)) return false;
    await access('readwrite', store => store.put(blob, key));
    if (key === selectedKey) {
      viewVersion++;
      render(room, blob);
      status.textContent = `Photo saved for ${room} in this browser.`;
    }
    return true;
  }

  remove.addEventListener('click', async () => {
    const room = selectedRoom;
    const key = selectedKey;
    if (!room || !window.confirm(`Remove the saved photo for ${room} from this device?`)) return;
    remove.disabled = true;
    try {
      await access('readwrite', store => store.delete(key));
      if (key === selectedKey) {
        viewVersion++;
        render(room);
        status.textContent = `Saved photo removed from ${room}.`;
      }
    } catch {
      if (key === selectedKey) status.textContent = 'The browser could not remove the saved photo. Try again.';
    } finally {
      remove.disabled = false;
    }
  });

  return { selectRoom, save };
}
