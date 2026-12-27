const languages = [
  ['en-AU', 'Australian English'],
  ['en-GB', 'UK English'],
  ['en-US', 'US English'],
];
const speechOptions = code => ({ langs: [code], processLocally: true, quality: 'dictation' });

export function setupNotes({ loadNote, saveNote }) {
  const byId = id => document.getElementById(id);
  const text = byId('note-text');
  const confirm = byId('note-confirm');
  const noteStatus = byId('note-status');
  const storageStatus = byId('note-storage');
  const speechStatus = byId('speech-status');
  const start = byId('dictate');
  const install = byId('speech-install');
  const stop = byId('speech-stop');
  const cancelButton = byId('speech-cancel');
  const elapsed = byId('speech-elapsed');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const supported = typeof Recognition?.available === 'function' &&
    'processLocally' in Recognition.prototype;
  const notes = new Map();
  let room;
  let attempt;
  let pack;
  let noteVersion = 0;

  function persistNote() {
    const key = room;
    const version = ++noteVersion;
    storageStatus.textContent = 'Saving note…';
    saveNote(key, { ...notes.get(key) }).then(() => {
      if (noteVersion === version) storageStatus.textContent = 'Note saved on this device.';
    }, () => {
      if (noteVersion === version) storageStatus.textContent = 'Note could not be saved. Edit or confirm to retry before reloading.';
    });
  }

  function updateNote() {
    const note = notes.get(room);
    confirm.disabled = !note?.text.trim() || note.confirmed || Boolean(attempt?.recognizer);
    noteStatus.textContent = note?.confirmed
      ? `Confirmed · ${note.dictated ? 'Dictated' : 'Typed'} note`
      : note?.text.trim() ? 'Draft · Review the wording and confirm when ready.' : '';
  }

  function updateSpeech(message) {
    start.disabled = !room || !supported || Boolean(attempt);
    stop.hidden = !attempt?.listening;
    cancelButton.hidden = !attempt;
    elapsed.hidden = !attempt?.startedAt;
    speechStatus.textContent = message;
    updateNote();
  }

  function finish(message, abort = false) {
    const active = attempt;
    attempt = undefined;
    clearInterval(active?.timer);
    clearTimeout(active?.deadline);
    if (abort && active?.recognizer) active.recognizer.abort();
    updateSpeech(message);
  }

  function cancel() {
    if (attempt) finish('Dictation cancelled. Your note is still available.', true);
  }

  async function selectRoom(id) {
    cancel();
    room = id;
    const version = ++noteVersion;
    text.value = notes.get(room)?.text ?? '';
    install.hidden = true;
    pack = undefined;
    updateSpeech(supported
      ? 'Dictation checks for Australian, UK and US English on this device.'
      : 'On-device dictation is unavailable in this browser. You can type your note below.');
    storageStatus.textContent = id ? 'Loading saved note…' : '';
    text.disabled = Boolean(id);
    if (!id) return;
    start.disabled = confirm.disabled = true;
    try {
      const saved = await loadNote(id);
      if (version !== noteVersion) return;
      if (!notes.has(id) && saved) notes.set(id, saved);
      text.value = notes.get(id)?.text ?? '';
      storageStatus.textContent = saved ? 'Note saved on this device.' : '';
    } catch {
      if (version === noteVersion) storageStatus.textContent = 'Could not read the saved note.';
    } finally {
      if (version === noteVersion) {
        text.disabled = false;
        start.disabled = !supported;
        updateNote();
      }
    }
  }

  text.addEventListener('input', () => {
    if (!room) return;
    const previous = notes.get(room);
    notes.set(room, {
      text: text.value,
      confirmed: false,
      dictated: Boolean(text.value.trim() && previous?.dictated),
    });
    updateNote();
    persistNote();
  });

  confirm.addEventListener('click', () => {
    const note = notes.get(room);
    if (!note?.text.trim() || attempt?.recognizer) return;
    note.confirmed = true;
    updateNote();
    persistNote();
  });

  function stopListening() {
    if (!attempt?.listening) return;
    const active = attempt;
    active.listening = false;
    clearInterval(active.timer);
    clearTimeout(active.deadline);
    updateSpeech('Finishing dictation…');
    active.deadline = setTimeout(() => finish('Dictation timed out. You can type your note below.', true), 4000);
    try {
      active.recognizer.stop();
    } catch {
      finish('Dictation stopped. Your note is still available.', true);
    }
  }

  function recognize(active, [code, label]) {
    const recognizer = new Recognition();
    active.recognizer = recognizer;
    recognizer.lang = code;
    recognizer.processLocally = true;
    recognizer.continuous = true;
    recognizer.interimResults = false;
    const segments = [];
    recognizer.onstart = () => {
      if (attempt !== active) return;
      clearTimeout(active.deadline);
      active.startedAt = Date.now();
      active.listening = true;
      elapsed.textContent = '0 seconds';
      active.timer = setInterval(() => {
        elapsed.textContent = `${Math.floor((Date.now() - active.startedAt) / 1000)} seconds`;
      }, 1000);
      active.deadline = setTimeout(stopListening, 30000);
      updateSpeech(`Listening on this device · ${label}`);
    };
    recognizer.onresult = event => {
      if (attempt !== active) return;
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        if (result.isFinal) segments[index] = result[0].transcript.trim();
      }
    };
    recognizer.onerror = event => {
      if (attempt !== active) return;
      finish(event.error === 'not-allowed'
        ? 'Microphone access was denied. Allow access in your browser or type your note.'
        : 'Dictation could not finish. Your existing note is still available.', true);
    };
    recognizer.onend = () => {
      if (attempt !== active) return;
      const transcript = segments.filter(Boolean).join(' ');
      if (!transcript) {
        finish('No speech was transcribed. Try again or type your note.');
        return;
      }
      const prefix = text.value.trimEnd();
      const combined = prefix ? `${prefix}\n${transcript}` : transcript;
      if (combined.length > text.maxLength) {
        finish('The transcript would exceed 4,000 characters. Shorten the note and try again.');
        return;
      }
      text.value = combined;
      notes.set(room, { text: combined, confirmed: false, dictated: true });
      finish('Review the transcript, correct any errors and confirm the note.');
      persistNote();
      text.focus();
    };
    updateSpeech('Waiting for microphone…');
    active.deadline = setTimeout(() => finish('Microphone start timed out. You can type your note below.', true), 15000);
    recognizer.start();
  }

  start.addEventListener('click', async () => {
    if (!supported || !room || attempt) return;
    const active = {};
    attempt = active;
    install.hidden = true;
    updateSpeech('Checking for on-device English…');
    try {
      const results = [];
      for (const language of languages) {
        const availability = await Recognition.available(speechOptions(language[0])).catch(() => 'unavailable');
        if (attempt !== active) return;
        if (availability === 'available') {
          recognize(active, language);
          return;
        }
        if (['downloadable', 'downloading'].includes(availability)) results.push(language);
      }
      if (attempt !== active) return;
      pack = typeof Recognition.install === 'function' ? results[0] : undefined;
      install.hidden = !pack;
      if (pack) install.textContent = `Install ${pack[1]} speech pack`;
      finish(pack
        ? `Install the ${pack[1]} pack to start local dictation.`
        : 'This browser has no supported on-device English pack. Type your note or use your device keyboard’s dictation if it is configured for local processing.');
    } catch {
      if (attempt === active) finish('On-device dictation could not start. You can type your note.', true);
    }
  });

  install.addEventListener('click', async () => {
    if (!room || attempt || !pack) return;
    const active = {};
    attempt = active;
    install.hidden = true;
    updateSpeech('Installing the browser speech pack…');
    try {
      const installed = await Recognition.install(speechOptions(pack[0]));
      if (attempt === active) finish(installed
        ? 'Speech pack ready. Select Start dictation.'
        : 'The speech pack could not be installed. Try again or type your note.');
    } catch {
      if (attempt === active) finish('The speech pack could not be installed. You can type your note.');
    }
  });

  stop.addEventListener('click', stopListening);
  cancelButton.addEventListener('click', cancel);
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  function resetVisit(id) {
    cancel();
    notes.delete(id);
  }

  return { selectRoom, cancel, resetVisit };
}
