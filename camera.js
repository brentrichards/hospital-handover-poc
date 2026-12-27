let decoderPromise;

function loadDecoder() {
  decoderPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./zxing-0.21.3.min.js', import.meta.url).href;
    script.onload = () => {
      const z = window.ZXing;
      const reader = new z.MultiFormatReader();
      reader.setHints(new Map([[z.DecodeHintType.POSSIBLE_FORMATS,
        [z.BarcodeFormat.QR_CODE, z.BarcodeFormat.CODE_128]]]));
      resolve(canvas => {
        const bitmap = new z.BinaryBitmap(new z.HybridBinarizer(
          new z.HTMLCanvasElementLuminanceSource(canvas)));
        try {
          return reader.decodeWithState(bitmap).getText();
        } catch (error) {
          if (!(error instanceof z.NotFoundException ||
                error instanceof z.ChecksumException ||
                error instanceof z.FormatException)) throw error;
          return undefined;
        }
      });
    };
    script.onerror = () => {
      decoderPromise = undefined;
      script.remove();
      reject(new Error('Scanner failed to load'));
    };
    document.head.append(script);
  });
  return decoderPromise;
}

export function setupCamera(onCode, onSave) {
  const byId = id => document.getElementById(id);
  const panel = byId('camera');
  const video = byId('viewfinder');
  const preview = byId('photo-preview');
  const lens = byId('lens');
  const status = byId('camera-status');
  const shutter = byId('shutter');
  const save = byId('save-photo');
  const retake = byId('retake');
  const discard = byId('discard');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let room, stream, timer, photoUrl, generation = 0;
  let photoBlob;
  let preferred = '';
  let opener;

  function stop() {
    generation++;
    clearInterval(timer);
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
    video.srcObject = null;
    video.hidden = true;
    shutter.hidden = true;
    lens.disabled = true;
  }

  function clearPreview() {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = undefined;
    photoBlob = undefined;
    save.hidden = true;
    save.disabled = false;
    preview.removeAttribute('src');
    preview.hidden = true;
    retake.hidden = true;
    discard.textContent = 'Close camera';
  }

  function close() {
    stop();
    clearPreview();
    panel.hidden = true;
  }

  function draw(max) {
    if (!video.videoWidth || video.readyState < 2) return false;
    const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return true;
  }

  async function start(deviceId = preferred) {
    stop();
    clearPreview();
    const request = generation;
    status.textContent = 'Opening camera…';
    try {
      if (!navigator.mediaDevices?.getUserMedia || !ctx) throw new Error('Unavailable');
      if (!room) await loadDecoder();
      if (request !== generation) return;
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
          width: { ideal: 1920 }, height: { ideal: 1080 },
        },
      });
      if (request !== generation) {
        next.getTracks().forEach(track => track.stop());
        return;
      }
      stream = next;
      const track = stream.getVideoTracks()[0];
      track.addEventListener('ended', () => {
        if (stream !== next) return;
        stop();
        status.textContent = 'Camera disconnected. Close and reopen the camera, or enter the room manually.';
      });
      preferred = track.getSettings().deviceId || deviceId;
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      if (request !== generation) return;
      shutter.hidden = !room;
      status.textContent = room ? 'Frame the staged item, then take a photo.' : 'Hold one QR or Code 128 label in the frame.';
      if (!room) {
        const decode = await loadDecoder();
        if (request !== generation) return;
        timer = setInterval(() => {
          if (!draw(800)) return;
          try {
            const code = decode(canvas);
            if (code && !onCode(code)) status.textContent = 'Code does not match a room. Try another label or type the room number.';
          } catch {
            stop();
            status.textContent = 'Scanner unavailable. Enter the room number manually.';
          }
        }, 250);
      }

      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      if (request !== generation) return;
      const cameras = devices.filter(device => device.kind === 'videoinput' && device.deviceId);
      lens.replaceChildren(new Option('Default camera', ''),
        ...cameras.map((device, index) => new Option(device.label || `Camera ${index + 1}`, device.deviceId)));
      lens.value = cameras.some(device => device.deviceId === preferred) ? preferred : '';
      lens.disabled = cameras.length === 0;
    } catch (error) {
      if (request !== generation) return;
      if (deviceId && error.name === 'OverconstrainedError') {
        preferred = '';
        return start('');
      }
      stop();
      status.textContent = error.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow access in your browser or enter the room number manually.'
        : 'Camera or scanner unavailable. Check your camera connection, close other camera apps, or enter the room number manually.';
    }
  }

  function open(photoRoom) {
    if (!canLeave()) return;
    room = photoRoom;
    opener = document.activeElement;
    byId('camera-title').textContent = room ? `Photo · ${room}` : 'Scan room label';
    panel.hidden = false;
    discard.focus();
    panel.scrollIntoView({ block: 'nearest' });
    void start();
  }

  function canLeave() {
    return !photoBlob || window.confirm('Discard the unsaved photo preview?');
  }

  lens.addEventListener('change', () => { void start(lens.value); });
  retake.addEventListener('click', () => { void start(); });
  save.addEventListener('click', async () => {
    if (!room || !photoBlob || save.disabled) return;
    const request = generation;
    save.disabled = true;
    retake.disabled = true;
    status.textContent = 'Saving photo on this device…';
    try {
      const saved = await onSave(room, photoBlob);
      if (request === generation) {
        if (saved) {
          close();
          opener?.focus();
        } else {
          status.textContent = 'The saved photo was kept. You can retake or discard this preview.';
        }
      }
    } catch {
      if (request === generation) status.textContent = 'The browser could not save this photo. Try again or check available storage.';
    } finally {
      save.disabled = false;
      retake.disabled = false;
    }
  });
  discard.addEventListener('click', () => {
    close();
    opener?.focus();
  });
  shutter.addEventListener('click', () => {
    if (!draw(1600)) {
      status.textContent = 'Wait for the preview, then try again.';
      return;
    }
    const photoRoom = room;
    stop();
    const request = generation;
    status.textContent = 'Preparing photo preview…';
    canvas.toBlob(blob => {
      if (request !== generation) return;
      retake.hidden = false;
      if (!blob || blob.size > 500 * 1024) {
        status.textContent = 'The photo could not be previewed within the 500 KiB limit. Try a retake.';
        return;
      }
      photoUrl = URL.createObjectURL(blob);
      photoBlob = blob;
      preview.src = photoUrl;
      preview.alt = `Captured photo for ${photoRoom}`;
      preview.hidden = false;
      save.hidden = false;
      discard.textContent = 'Discard photo and close';
      status.textContent = 'Review the photo, then save it to the room, retake it or discard it.';
    }, 'image/jpeg', 0.72);
  });
  window.addEventListener('pagehide', close);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !panel.hidden && !photoBlob) close();
  });
  return { open, close, canLeave };
}
