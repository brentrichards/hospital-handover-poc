const maxPhoto = 500 * 1024;

export async function compress(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6, 0.4]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= maxPhoto) return blob;
    }
    throw new Error('Photo exceeds the size limit.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function element(tag, text, parent) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function button(parent, text, action) {
  const node = element('button', text, parent);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

export function findingEvidence(row, value, plan, changed, photoBudget, visit = 1) {
  const evidence = {
    photos: (value.photos ?? []).map(photo => ({ ...photo })),
    pins: (value.pins ?? []).map(pin => ({ ...pin })),
  };
  const urls = new Set();
  const photoList = element('div', '', row);
  const phaseLabel = element('label', 'Photo stage', row);
  const phase = element('select', '', phaseLabel);
  const isRequest = value.type === 'alteration' || value.type === 'enhancement';
  if (isRequest) phase.append(new Option('Request evidence', 'request'));
  else phase.append(new Option('Before repair', 'before'), new Option('After repair', 'after'));
  phase.value = isRequest ? 'request' : value.carried ? 'after' : 'before';
  phaseLabel.hidden = isRequest;
  const label = element('label', 'Add finding photos', row);
  const files = element('input', '', label);
  files.type = 'file';
  files.accept = 'image/*';
  files.multiple = true;
  const status = element('p', '', row);
  status.setAttribute('role', 'status');
  const planDetails = element('details', '', row);
  element('summary', 'Place plan pins', planDetails);
  element('p', `${plan.drawing} · Revision ${plan.revision}. Tap the plan to mark a location.`, planDetails);
  const map = element('div', '', planDetails);
  map.style.cssText = 'position:relative;width:fit-content;max-width:100%';
  const image = element('img', '', map);
  image.src = plan.url;
  image.loading = 'lazy';
  image.alt = 'Room plan for placing finding pins';
  image.style.cssText = 'display:block;max-width:100%;height:auto;cursor:crosshair';
  const pinList = element('ol', '', planDetails);

  function renderPins() {
    for (const marker of map.querySelectorAll('span')) marker.remove();
    pinList.replaceChildren();
    evidence.pins.forEach((pin, index) => {
      const current = pin.drawing === plan.drawing && pin.revision === plan.revision;
      if (current) {
        const marker = element('span', String(index + 1), map);
        marker.setAttribute('aria-hidden', 'true');
        marker.style.cssText = `position:absolute;left:${pin.x}%;top:${pin.y}%;transform:translate(-50%,-50%);background:#9f2918;color:white;border-radius:50%;min-width:1.5rem;text-align:center;pointer-events:none`;
      }
      const prefix = pin.role === 'proposed' ? 'Proposed location · ' : '';
      const item = element('li', `${prefix}${pin.drawing} rev ${pin.revision} · ${pin.x}%, ${pin.y}%${current ? '' : ' · Different plan revision'} `, pinList);
      button(item, `Remove pin ${index + 1}`, () => {
        evidence.pins.splice(index, 1);
        renderPins();
        changed();
      });
    });
  }

  image.addEventListener('click', event => {
    if (!image.naturalWidth || evidence.pins.length >= 10) return;
    const rect = image.getBoundingClientRect();
    const percent = (offset, size) => Math.max(0, Math.min(100, Math.round(offset / size * 1000) / 10));
    evidence.pins.push({ x: percent(event.clientX - rect.left, rect.width), y: percent(event.clientY - rect.top, rect.height), drawing: plan.drawing, revision: plan.revision });
    renderPins();
    changed();
  });

  function releasePhotos() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  }

  function renderPhotos() {
    releasePhotos();
    photoList.replaceChildren();
    evidence.photos.forEach((photo, index) => {
      const card = element('figure', '', photoList);
      const img = element('img', '', card);
      img.src = URL.createObjectURL(photo.blob);
      urls.add(img.src);
      img.alt = `Finding photo ${index + 1}`;
      img.style.cssText = 'display:block;max-width:100%;max-height:10rem';
      element('figcaption', photo.phase === 'request' ? 'Request evidence' : photo.phase === 'after' ? 'After repair' : 'Before repair', card);
      const caption = element('label', `Caption for photo ${index + 1}`, card);
      const input = element('input', '', caption);
      input.maxLength = 240;
      input.value = photo.caption ?? '';
      input.addEventListener('input', () => { photo.caption = input.value; });
      if ((photo.visit ?? 1) >= visit && value.repairStatus !== 'verified') button(card, `Remove photo ${index + 1}`, () => {
        evidence.photos.splice(index, 1);
        renderPhotos();
        changed();
      });
    });
  }

  files.addEventListener('change', async () => {
    const selected = [...files.files];
    const photoPhase = phase.value;
    files.value = '';
    files.disabled = true;
    try {
      for (const file of selected) {
        if (evidence.photos.filter(photo => (photo.visit ?? 1) === visit).length >= 3) {
          status.textContent = 'This finding already has three photos for this visit.';
          break;
        }
        const blob = await compress(file);
        if (!row.isConnected) return;
        if (!photoBudget(blob.size)) {
          status.textContent = 'The room photo limit has been reached. Remove a photo to add another.';
          break;
        }
        evidence.photos.push({ id: crypto.randomUUID(), blob, phase: photoPhase, visit, caption: '', capturedAt: new Date().toISOString() });
        renderPhotos();
        changed();
      }
    } catch {
      status.textContent = 'A photo could not be opened or resized. Try a smaller JPEG or PNG.';
    } finally {
      files.disabled = false;
    }
  });
  renderPhotos();
  renderPins();
  return { evidence, releasePhotos };
}
