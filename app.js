import { compress } from './finding-evidence.js?v=25';
import { findRooms } from './room-lookup.mjs';
import { setupCamera } from './camera.js?v=6';
import { setupNotes } from './notes.js?v=9';
import { setupRoomPhotos, readRound, readInspection, updateInspection, photoKey } from './room-photos.js?v=26';
import { drawDefects, drawRequests, describeDefects, defectLabel, showDefectHistory } from './defect-plan.js?v=25';
import { setupInspection } from './inspection.js?v=26';
import { setupRegister } from './register.js?v=26';
import { setupChangeRegister } from './change-register.js?v=26';
import { setupRound } from './round-report.js?v=26';
import { openChangeManager } from './change-manager.js?v=26';

const element = id => document.getElementById(id);
const requested = new URLSearchParams(location.search).get('baseline');
const scheduleUrl = new URL(requested === 'B01' ? './examples/hospital.json' : requested === 'B02' ? './examples/hospital-b02.json' : './examples/hospital-b03.json?v=15', import.meta.url);
const form = element('lookup');
const input = element('number');
const status = element('status');
let schedule;
let confirmedRoom;
const notes = setupNotes({
  loadNote: async key => (await readInspection(key))?.note,
  saveNote: (key, note) => updateInspection(key, note.confirmed ? { note } : { note, reviewedAt: null }),
});
const inspection = setupInspection(() => {
  camera.close();
  notes.resetVisit(`${schedule.baseline}:${confirmedRoom.id}`);
  showRoom(confirmedRoom);
});
const photos = setupRoomPhotos();
const camera = setupCamera(code => {
  const matches = findRooms(schedule.rooms, code);
  if (!matches.length) return false;
  input.value = code;
  offer(matches);
  return true;
}, (number, blob) => photos.save(number, blob, photoKey(schedule.baseline, schedule.rooms.find(room => room.number === number))));

element('scan').addEventListener('click', () => {
  notes.cancel();
  camera.open();
});
element('photo').addEventListener('click', () => {
  notes.cancel();
  camera.open(confirmedRoom.number);
});
element('dictate').addEventListener('click', event => {
  if (!camera.canLeave()) {
    event.stopImmediatePropagation();
    return;
  }
  camera.close();
}, { capture: true });

let pdfUrl;
element('pdf-file').addEventListener('change', event => {
  const [file] = event.target.files;
  const link = element('pdf-link');
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = undefined;
  link.hidden = true;
  link.removeAttribute('href');
  if (!file) return;
  if (file.type !== 'application/pdf' && !(!file.type && /\.pdf$/i.test(file.name))) {
    element('pdf-status').textContent = 'Choose a PDF file.';
    return;
  }
  pdfUrl = URL.createObjectURL(file);
  link.href = pdfUrl;
  link.hidden = false;
  element('pdf-status').textContent = 'Use the device PDF viewer to pinch or zoom. The file stays on this device.';
});

function locationOf(room) {
  return [schedule.building, `Level ${room.level}`, room.area].join(' · ');
}

function choice(room, action, verb = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'room-card';
  button.dataset.area = room.area;
  button.dataset.room = room.id;
  button.innerHTML = `
    <span class="room-icon"><svg class="icon" aria-hidden="true"><use/></svg></span>
    <span class="room-info"><strong></strong><span></span></span>
    <svg class="icon arrow" aria-hidden="true"><use href="#i-arrow"/></svg>
    <span class="room-place"><svg class="icon" aria-hidden="true"><use href="#i-pin"/></svg></span>
    <span class="badge"></span>`;
  const icon = schedule.templates[room.template].icon || room.template;
  button.querySelector('use').setAttribute('href', '#i-' + icon);
  button.querySelector('.room-icon').classList.add(icon);
  button.querySelector('strong').textContent = verb + room.number;
  button.querySelector('.room-info span').textContent = room.name;
  button.querySelector('.room-place').append(verb ? locationOf(room) : `Level ${room.level} · ${room.area}`);
  if (verb) button.querySelector('.badge').remove();
  button.addEventListener('click', () => action(room));
  return button;
}

async function refreshDirectory() {
  const cards = [...element('rooms').children];
  try {
    const records = await readRound(schedule.baseline, schedule.rooms);
    cards.forEach((card, index) => {
      const { inspection: saved, photo } = records[index];
      const badge = card.querySelector('.badge');
      badge.textContent = saved?.draft ? 'Draft' : saved?.access === 'inaccessible' ? 'Revisit'
        : saved?.reviewedAt ? 'Reviewed' : saved?.savedAt || saved?.note || photo || saved?.startedAt ? 'In progress' : 'Not started';
      badge.dataset.state = badge.textContent;
    });
  } catch {
    for (const card of cards) card.querySelector('.badge').textContent = 'Status unavailable';
  }
}

function home() {
  if (!inspection.canLeave() || !camera.canLeave()) return;
  if (!element('round-view').hidden) element('close-round').click();
  element('register').hidden = true;
  element('change-register').hidden = true;
  offer([]);
  status.textContent = '';
  input.value = '';
  void refreshDirectory();
  document.body.scrollIntoView();
}
element('back').onclick = element('change-back').onclick = element('home').onclick = home;
for (const mode of ['grid', 'list']) {
  element(mode).onclick = () => {
    element('rooms').classList.toggle('as-list', mode === 'list');
    for (const id of ['grid', 'list']) element(id).setAttribute('aria-pressed', String(mode === id));
  };
}
element('area').onchange = event => {
  let count = 0;
  for (const card of element('rooms').children) {
    card.hidden = !!event.target.value && card.dataset.area !== event.target.value;
    if (!card.hidden) count++;
  }
  element('count').textContent = count;
};

function offer(matches) {
  if (!camera.canLeave()) return;
  camera.close();
  if (!inspection.canLeave()) return;
  inspection.selectRoom();
  element('register').hidden = true;
  element('change-register').hidden = true;
  notes.selectRoom();
  photos.selectRoom();
  confirmedRoom = undefined;
  const selection = element('selection');
  element('details').hidden = true;
  element('plan').remove();
  const plan = document.createElement('img');
  plan.id = 'plan';
  plan.hidden = true;
  element('plan-map').prepend(plan);
  selection.replaceChildren();
  selection.hidden = !matches.length;
  if (!matches.length) {
    status.textContent = 'No matching room. Check the number or choose from the directory.';
    return;
  }
  status.textContent = matches.length === 1 ? 'Check the door and confirm the room.' : 'Several rooms match. Confirm the building, level and room.';
  selection.append(...matches.map(room => choice(room, showRoom, 'Confirm ')));
  selection.querySelector('button').focus({ preventScroll: true });
  status.scrollIntoView({ block: 'center' });
}

const resultLabels = {
  present: '✓ Present', missing: '× Missing', wrong: '! Wrong type',
  unknown: '? Unable to verify', '': '○ Unchecked',
};
let syncMarkers = () => {};
document.addEventListener('change-workflow-saved', () => syncMarkers());
document.addEventListener('change-proposals-saved', () => syncMarkers());
element('inspection-form').addEventListener('input', () => syncMarkers());
new MutationObserver(() => {
  element('plan-message').textContent = element('inspection-status').textContent;
  syncMarkers();
}).observe(element('inspection-status'), { childList: true });
new MutationObserver(() => syncMarkers()).observe(element('inspection-fields'), { attributes: true, attributeFilter: ['disabled'] });

function evidenceEditor(target, openField, detached) {
  const dialog = element('fixture-dialog');
  describeDefects(element('item-defects'), detached ? [inspection.repairInfo(detached)] : inspection.planDefects(target));
  const editor = element('item-editor');
  const note = element('item-note');
  const feedback = element('item-feedback');
  const preview = element('item-preview');
  const remove = element('item-remove');
  const saved = inspection.evidenceFor(target);
  let photo = saved?.photos[0];
  let url;
  let busy = false;
  note.value = saved?.note ?? '';
  editor.open = Boolean(saved) || typeof target !== 'string';
  editor.querySelector('summary').textContent = saved ? 'Photo and note · Attached' : 'Photo and note';
  feedback.textContent = '';
  function drawPhoto() {
    if (url) URL.revokeObjectURL(url);
    preview.hidden = remove.hidden = !photo;
    if (photo) {
      url = URL.createObjectURL(photo.blob);
      preview.src = url;
    } else preview.removeAttribute('src');
  }
  function processing(active) {
    busy = active;
    for (const button of dialog.querySelectorAll('button')) button.disabled = active;
  }
  drawPhoto();
  remove.onclick = () => {
    photo = undefined;
    feedback.textContent = '';
    drawPhoto();
  };
  for (const [button, input] of [['item-take','item-camera'], ['item-choose','item-file']]) {
    const picker = element(input);
    element(button).onclick = () => picker.click();
    picker.onchange = async () => {
      const [file] = picker.files;
      picker.value = '';
      if (!file || busy) return;
      processing(true);
      feedback.textContent = 'Preparing photo…';
      try {
        const blob = await compress(file);
        photo = { blob, attachedAt: new Date().toISOString() };
        drawPhoto();
        feedback.textContent = 'Photo ready to attach.';
      } catch {
        feedback.textContent = 'Could not prepare this image. Try a smaller JPEG or PNG.';
      } finally {
        processing(false);
      }
    };
  }
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => {
    if (url) URL.revokeObjectURL(url);
    preview.removeAttribute('src');
    note.value = '';
  };
  function apply() {
    if (!detached) inspection.setEvidence(target, note.value.trim(), photo);
    dialog.close();
    syncMarkers();
  }
  element('item-apply').onclick = apply;
  element('fixture-field').textContent = typeof target === 'string' ? 'Open checklist' : 'Edit inventory';
  element('fixture-field').onclick = () => {
    apply();
    openField();
  };
  const requestButton = element('request-change');
  requestButton.hidden = Boolean(detached);
  requestButton.onclick = () => {
    openChangeRequest(target, 'alteration', null, { note: note.value, photo: photo?.blob, fixtureDialog: dialog });
  };
  const raise = element('raise-defect');
  const form = element('plan-defect');
  const existing = detached || inspection.openDefect(target);
  const repair = element('plan-repair');
  const start = element('repair-start');
  const previous = existing && inspection.repairInfo(existing);
  const verifying = previous?.repairStatus === 'reported';
  const repairError = element('repair-error');
  let afterUrl;
  repair.hidden = true;
  start.hidden = !previous;
  start.textContent = verifying ? 'Verify and close defect' : 'Close out defect';
  const summary = editor.querySelector('summary');
  const label = editor.querySelector('label');
  label.textContent = 'Item note';
  note.placeholder = 'What did you observe?';
  const originalSummary = summary.textContent;
  const closeEditor = dialog.onclose;
  dialog.onclose = () => {
    if (afterUrl) URL.revokeObjectURL(afterUrl);
    closeEditor();
  };
  start.onclick = () => {
    if (!detached && (photo !== saved?.photos[0] || note.value !== (saved?.note ?? ''))) {
      editor.open = true;
      feedback.textContent = 'Apply your item edits first. The repair uses a separate after photo and note.';
      return;
    }
    const original = { photo, note: note.value, open: editor.open };
    repair.reset();
    repairError.textContent = feedback.textContent = '';
    start.hidden = raise.hidden = element('results').hidden = element('item-apply').hidden =
      element('fixture-field').hidden = requestButton.hidden = editor.querySelector('small').hidden = true;
    editor.hidden = false;
    repair.hidden = false;
    editor.open = true;
    summary.textContent = verifying ? 'Verification · Additional photo optional' : 'After photo and repair note';
    label.textContent = verifying ? 'Verification note' : 'Repair note';
    note.value = '';
    note.placeholder = verifying ? 'What did you verify?' : 'What was repaired?';
    photo = undefined;
    drawPhoto();
    element('repair-title').textContent = previous.description;
    element('repair-summary').textContent = verifying ?
      'Reported by ' + previous.repairBy + ' · ' + previous.repairReason + '. A different inspector must verify.' +
        (previous.checkId ? ' Check ' + previous.checkId + ' must pass.' : '') :
      'Attach an after photo and describe the repair. A different inspector then verifies closure. Saving includes the current inspection.';
    const after = previous.photos?.filter(p => p.phase === 'after').at(-1);
    if (verifying && after) {
      if (afterUrl) URL.revokeObjectURL(afterUrl);
      afterUrl = URL.createObjectURL(after.blob);
      const image = new Image();
      image.src = afterUrl;
      image.alt = 'Reported repair';
      element('repair-summary').append(image);
    }
    element('repair-save').textContent = verifying ? 'Verify and close defect' : 'Save repair report';
    editor.scrollIntoView({block:'start'});
    element('repair-back').onclick = () => {
      repair.hidden = true;
      start.hidden = false;
      defectMode(false);
      photo = original.photo;
      note.value = original.note;
      editor.open = original.open;
      label.textContent = 'Item note';
      note.placeholder = 'What did you observe?';
      summary.textContent = originalSummary;
      feedback.textContent = '';
      drawPhoto();
    };
  };
  repair.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    processing(true);
    repairError.textContent = '';
    try {
      await inspection.saveRepair(existing, element('repair-actor').value.trim(), note.value.trim(), photo?.blob);
      dialog.close();
      syncMarkers();
      element('plan-message').scrollIntoView({block:'center'});
    } catch (err) {
      repairError.textContent = err.message;
    } finally {
      processing(false);
    }
  };
  const observation = element('defect-observation');
  const impact = element('defect-impact');
  const rating = element('defect-rating');
  const error = element('defect-error');
  function defectMode(active) {
    form.hidden = !active;
    editor.hidden = Boolean(detached);
    raise.hidden = element('results').hidden = element('item-apply').hidden =
      element('fixture-field').hidden = editor.querySelector('small').hidden = active;
    requestButton.hidden = Boolean(detached) || active;
    if (detached) element('fixture-field').hidden = true;
    if (active) {
      editor.open = true;
      if (!observation.value) observation.value = note.value.trim().slice(0, 1000);
      observation.focus();
      form.scrollIntoView({ block: 'nearest' });
    }
  }
  form.reset();
  error.textContent = '';
  defectMode(false);
  rating.onchange = () => { element('critical-notice').hidden = rating.value !== 'S1'; };
  rating.onchange();
  raise.textContent = existing ? 'Open linked defect' : 'Raise defect';
  raise.onclick = () => {
    if (existing) {
      apply();
      existing.scrollIntoView({ block: 'start' });
      existing.querySelector('[name=description]').focus({ preventScroll: true });
    } else defectMode(true);
  };
  element('defect-back').onclick = () => defectMode(false);
  form.onsubmit = event => {
    event.preventDefault();
    if (busy) return;
    const details = { description: observation.value.trim(), rating: rating.value, rationale: impact.value.trim() };
    if (!details.description || !details.rationale) {
      error.textContent = 'Enter an observation and impact.';
      return;
    }
    try {
      if (!inspection.raiseDefect(target, details, note.value.trim(), photo)) return;
      dialog.close();
      syncMarkers();
      element('inspection-form').requestSubmit(element('save-from-plan'));
      element('plan-message').scrollIntoView({ block: 'center' });
    } catch (err) {
      error.textContent = err.message;
    }
  };
  dialog.showModal();
  dialog.scrollTop = 0;
  return apply;
}

function pointOnPlan(image, event) {
  const rect = image.getBoundingClientRect();
  const percent = (offset, size) => Math.max(0, Math.min(100, Math.round(offset / size * 1000) / 10));
  return [percent(event.clientX - rect.left, rect.width), percent(event.clientY - rect.top, rect.height)];
}

function openChangeRequest(target, initialType, point, defaults = {}) {
  const dialog = element('change-request-dialog');
  const requestForm = element('change-request-form');
  const requestType = element('request-type');
  const photoInput = element('request-photo-file');
  const cameraInput = element('request-photo-camera');
  const preview = element('request-photo-preview');
  const feedback = element('request-feedback');
  const error = element('request-error');
  const anchor = inspection.requestAnchor(target, point);
  const relocation = element('request-relocation');
  const destinationMap = element('request-destination-map');
  const destinationStatus = element('request-destination-status');
  const destinationPin = element('request-destination-pin');
  const originPin = element('request-origin-pin');
  const clearDestination = element('request-clear-destination');
  let destination;
  let photo = defaults.photo;
  let url;
  let busy = false;

  requestForm.reset();
  requestType.value = initialType;
  element('request-context').textContent = anchor.location;
  element('request-note').value = defaults.note ?? '';
  element('request-trade').value = anchor.trade;
  error.textContent = feedback.textContent = '';
  relocation.open = false;
  destinationMap.src = element('plan').currentSrc || element('plan').src;
  originPin.hidden = !anchor.pin;
  if (anchor.pin) {
    originPin.style.left = anchor.pin.x + '%';
    originPin.style.top = anchor.pin.y + '%';
  }
  requestType.onchange = () => {
    element('request-title').textContent = requestType.value === 'alteration' ? 'Request an alteration' : 'Request an enhancement';
    relocation.hidden = requestType.value !== 'alteration' || !anchor.pin;
  };
  requestType.onchange();

  function showDestination() {
    destinationPin.hidden = clearDestination.hidden = !destination;
    destinationStatus.textContent = destination ? `Proposed location · ${destination[0]}% across, ${destination[1]}% down` : '';
    if (!destination) return;
    destinationPin.style.left = destination[0] + '%';
    destinationPin.style.top = destination[1] + '%';
  }
  destinationMap.onclick = event => {
    if (busy || !destinationMap.naturalWidth) return;
    destination = pointOnPlan(destinationMap, event);
    showDestination();
  };
  clearDestination.onclick = () => { destination = undefined; showDestination(); };
  showDestination();

  function setBusy(value) {
    busy = value;
    for (const button of requestForm.querySelectorAll('button')) button.disabled = value;
  }
  function drawPhoto() {
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    preview.hidden = !photo;
    element('request-remove-photo').hidden = !photo;
    if (photo) {
      url = URL.createObjectURL(photo);
      preview.src = url;
    } else preview.removeAttribute('src');
  }
  function releasePhoto() {
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    preview.removeAttribute('src');
  }
  element('request-camera').onclick = () => cameraInput.click();
  element('request-choose').onclick = () => photoInput.click();
  element('request-remove-photo').onclick = () => { photo = undefined; drawPhoto(); };
  for (const picker of [photoInput, cameraInput]) picker.onchange = async () => {
    const [file] = picker.files;
    picker.value = '';
    if (!file || busy) return;
    setBusy(true);
    feedback.textContent = 'Preparing photo…';
    try {
      photo = await compress(file);
      drawPhoto();
      feedback.textContent = 'Photo ready to attach.';
    } catch {
      feedback.textContent = 'Could not prepare this photo. Try a JPEG or PNG image.';
    } finally { setBusy(false); }
  };
  requestForm.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    error.textContent = '';
    setBusy(true);
    try {
      await inspection.createRequest(requestType.value, {
        description: element('request-description').value,
        requesterRole: element('requester-role').value,
        rationale: element('request-benefit').value,
        rating: element('request-priority').value,
        trade: element('request-trade').value,
      }, element('request-note').value, photo, target, point, destination);
      dialog.close();
      defaults.fixtureDialog?.close();
      syncMarkers();
      element('plan-message').scrollIntoView({ block: 'center' });
    } catch (err) { error.textContent = err.message || 'Could not save the request. Try again.'; }
    finally { setBusy(false); }
  };
  element('request-cancel').onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => { releasePhoto(); photo = undefined; requestForm.reset(); };
  drawPhoto();
  dialog.showModal();
}

function setupPlacement(template, room, map, fields) {
  const start = element('place-extra');
  const dialog = element('extra-dialog');
  const form = element('extra-form');
  const kind = element('extra-kind');
  const name = element('extra-name');
  const pins = element('extra-pins');
  const list = element('placed-items');
  const choices = template.checks.filter(check => check.fixtures && !room.exclusions?.[check.id]);
  kind.replaceChildren(new Option('Choose an item…', ''),
    ...choices.map(check => new Option(check.criterion + ' · ' + check.id, check.id)),
    new Option('Other item', 'custom'));
  function placing(active) {
    start.setAttribute('aria-pressed', String(active));
    start.textContent = active ? 'Cancel placement' : '+ Add item on plan';
    map.classList.toggle('placing', active);
    element('placement-help').hidden = !active;
  }
  placing(false);
  start.onclick = () => {
    if (map.classList.contains('requesting')) element('request-on-plan').click();
    placing(!map.classList.contains('placing'));
  };
  kind.onchange = () => {
    const custom = kind.value === 'custom';
    element('extra-custom').hidden = !custom;
    name.required = custom;
    name.disabled = !custom;
    element('extra-hint').textContent = custom ? 'This item will be listed in Extra inventory.' :
      kind.value ? 'Adds one to the extra units for ' + kind.value + '. Required positions are checked separately.' : '';
  };
  name.oninput = () => name.setCustomValidity('');
  element('extra-cancel').onclick = () => dialog.close();
  let point;
  map.onclick = event => {
    if (!map.classList.contains('placing') || fields.disabled) return;
    point = pointOnPlan(map, event);
    placing(false);
    form.reset();
    name.setCustomValidity('');
    kind.onchange();
    dialog.showModal();
  };
  form.onsubmit = event => {
    event.preventDefault();
    const check = choices.find(c => c.id === kind.value);
    if (!check && !name.value.trim()) {
      name.setCustomValidity('Enter an item name.');
      name.reportValidity();
      return;
    }
    inspection.placeItem(check?.criterion ?? name.value.trim(), check?.id, element('extra-note').value.trim(), ...point);
    dialog.close();
  };
  return () => {
    start.disabled = fields.disabled || element('access').value === 'inaccessible';
    if (start.disabled) placing(false);
    pins.replaceChildren();
    list.replaceChildren();
    const directPins = new Set();
    for (const { row, saved } of inspection.outstandingPins()) {
      const [pin] = saved.pins;
      if (pin.drawing !== template.drawing || pin.revision !== template.drawingRevision) continue;
      const marker = document.createElement('button');
      marker.type = 'button';
      directPins.add(pin);
      marker.className = 'repair-pin';
      marker.textContent = saved.repairStatus === 'reported' ? '◷' : '!';
      marker.dataset.status = saved.repairStatus || 'open';
      marker.title = defectLabel(saved) + ' · ' + saved.location;
      marker.setAttribute('aria-label', marker.title);
      marker.style.left = pin.x + '%';
      marker.style.top = pin.y + '%';
      marker.disabled = fields.disabled;
      marker.setAttribute('aria-haspopup', 'dialog');
      marker.onclick = event => {
        event.stopPropagation();
        showDefectHistory(saved, () => {
          element('fixture-title').textContent = saved.description;
          element('fixture-location').textContent = saved.location;
          element('results').replaceChildren();
          evidenceEditor(row, null, row);
        });
      };
      pins.append(marker);
    }
    for (const [index, entry] of inspection.placedItems().entries()) {
      const { pin, row, item, details } = entry;
      const current = pin.drawing === template.drawing && pin.revision === template.drawingRevision;
      const number = '+' + (index + 1);
      const label = [number, item, details, !current && 'Earlier plan'].filter(Boolean).join(' · ');
      const edit = () => {
        row.scrollIntoView({block: 'center'});
        row.querySelector('[name=details]').focus({ preventScroll: true });
      };
      const link = document.createElement('button');
      link.type = 'button';
      link.textContent = label;
      link.title = 'Edit or remove in Extra inventory';
      link.onclick = edit;
      list.append(link);
      if (!current) continue;
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.textContent = number;
      marker.title = label;
      marker.setAttribute('aria-label', ['Edit ' + label, ...inspection.planDefects(row).map(defectLabel)].join(' · '));
      marker.style.left = pin.x + '%';
      marker.style.top = pin.y + '%';
      marker.classList.toggle('attached', Boolean(entry.evidence));
      marker.disabled = fields.disabled;
      marker.onclick = () => {
        element('fixture-title').textContent = number + ' · ' + item;
        element('fixture-location').textContent = details || 'Extra inventory';
        element('results').replaceChildren();
        evidenceEditor(row, edit);
      };
      pins.append(marker);
    }
    return directPins;
  };
}

function setupPlan(template, room) {
  const markers = element('markers');
  const locate = element('locate');
  const zoom = element('zoom-plan');
  const go = element('go-check');
  const viewport = element('plan-scroll');
  const map = element('plan-map');
  markers.replaceChildren();
  locate.replaceChildren(new Option('Locate a fixture…', ''));
  go.disabled = true;
  const buttons = new Map();
  function enlarge(active) {
    map.classList.toggle('enlarged', active);
    zoom.textContent = active ? 'Fit plan' : 'Enlarge plan';
    zoom.setAttribute('aria-pressed', String(active));
  }
  enlarge(false);
  function highlight() {
    const selected = buttons.get(locate.value);
    if (selected && map.clientWidth < 650) enlarge(true);
    go.disabled = !selected;
    for (const marker of buttons.values()) marker.classList.toggle('selected', marker === selected);
    if (selected) {
      viewport.scrollLeft = selected.offsetLeft - viewport.clientWidth / 2;
      viewport.scrollTop = selected.offsetTop - viewport.clientHeight / 2;
    }
  }
  locate.onchange = highlight;
  zoom.onclick = () => {
    if (map.classList.contains('enlarged')) locate.value = '';
    enlarge(!map.classList.contains('enlarged'));
    highlight();
  };
  const dialog = element('fixture-dialog');
  const fields = element('inspection-fields');
  const inputs = new Map();
  function openField(id) {
    const field = inputs.get(id);
    if (!field) return;
    field.scrollIntoView({ block: 'center' });
    field.focus({ preventScroll: true });
  }
  go.onclick = () => openField(locate.value);
  element('fixture-close').onclick = () => dialog.close();
  function choose(id) {
    const field = inputs.get(id);
    if (!field || fields.disabled) return;
    locate.value = id;
    for (const button of buttons.values()) button.classList.toggle('selected', button === buttons.get(id));
    element('fixture-title').textContent = id + ' · ' + buttons.get(id).dataset.criterion;
    element('fixture-location').textContent = buttons.get(id).dataset.location;
    element('results').replaceChildren(...Object.entries(resultLabels).map(([value, label]) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.textContent = label;
      option.dataset.result = value;
      option.setAttribute('aria-pressed', String(value === field.value));
      option.onclick = () => {
        apply();
        if (fields.disabled || !field.isConnected || value === field.value) return;
        field.value = value;
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
      };
      return option;
    }));
    go.disabled = false;
    const apply = evidenceEditor(id, () => openField(id));
  }
  for (const check of template.checks) {
    if (room.exclusions?.[check.id]) continue;
    for (const fixture of check.fixtures ?? []) {
      if (!fixture.point) continue;
      const { id, point: [x, y] } = fixture;
      const label = [id, check.criterion, fixture.location].join(' · ');
      locate.add(new Option(label, id));
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.title = label;
      marker.setAttribute('aria-label', label);
      marker.style.left = x / 10 + '%';
      marker.style.top = y / 8 + '%';
      marker.dataset.criterion = check.criterion;
      marker.dataset.location = fixture.location;
      marker.setAttribute('aria-haspopup', 'dialog');
      marker.onclick = () => choose(id);
      markers.append(marker);
      buttons.set(id, marker);
    }
  }
  for (const section of ['plan-summary', 'plan-save']) element(section).hidden = !template.plan;
  element('plan-tools').hidden = !template.plan;
  const refreshExtras = setupPlacement(template, room, map, fields);
  const requestOnPlan = element('request-on-plan');
  function requesting(active) {
    map.classList.toggle('requesting', active);
    requestOnPlan.setAttribute('aria-pressed', String(active));
    requestOnPlan.textContent = active ? 'Cancel request location' : '+ Request alteration or enhancement';
    element('request-help').hidden = !active;
  }
  requesting(false);
  requestOnPlan.onclick = () => {
    if (fields.disabled) return;
    if (map.classList.contains('placing')) element('place-extra').click();
    requesting(!map.classList.contains('requesting'));
  };
  const inventoryClick = map.onclick;
  map.onclick = event => {
    if (!map.classList.contains('requesting')) return inventoryClick(event);
    if (fields.disabled) return;
    const point = pointOnPlan(map, event);
    requesting(false);
    openChangeRequest(null, 'enhancement', point);
  };
  syncMarkers = () => {
    const directPins = refreshExtras();
    drawDefects(element('defect-layer'), element('defect-key'), inspection.planDefects(), template.drawing, template.drawingRevision, directPins);
    drawRequests(element('request-layer'), element('change-key'), inspection.requestItems(), template.drawing, template.drawingRevision,
      item => openChangeManager(`${schedule.baseline}:${room.id}`, item.id));
    requestOnPlan.disabled = fields.disabled || !element('plan')?.naturalWidth;
    if (requestOnPlan.disabled && map.classList.contains('requesting')) requesting(false);
    if (!buttons.size) return;
    let checked = 0;
    const problems = [];
    for (const [id, marker] of buttons) {
      const field = inputs.get(id) || fields.querySelector('[name="position-' + id + '"]');
      marker.disabled = !field || fields.disabled;
      if (!field) continue;
      inputs.set(id, field);
      const value = field.value;
      if (value) checked++;
      if (['wrong','missing','unknown'].includes(value)) problems.push(id);
      marker.classList.toggle('attached', Boolean(inspection.evidenceFor(id)));
      marker.dataset.result = value;
      marker.textContent = (value ? resultLabels[value][0] + ' ' : '') + id;
      marker.setAttribute('aria-label', [marker.title, resultLabels[value], ...inspection.planDefects(id).map(defectLabel)].join(' · ') + (inspection.evidenceFor(id) ? ' · Evidence attached' : ''));
    }
    element('save-from-plan').disabled = fields.disabled;
    const issues = element('plan-issues');
    issues.hidden = !problems.length;
    issues.textContent = 'Review ' + problems.join(', ');
    issues.onclick = () => openField(problems[0]);
    element('plan-progress').textContent = checked + ' of ' + buttons.size + ' marked' +
      (problems.length ? ' · Give a reason for exceptions and complete linked defects for missing or wrong items.' : '');
  };
  syncMarkers();
}

function showRoom(room) {
  element('register').hidden = true;
  element('change-register').hidden = true;
  confirmedRoom = room;
  notes.selectRoom(`${schedule.baseline}:${room.id}`);
  photos.selectRoom(room.number, photoKey(schedule.baseline, room));
  const template = schedule.templates[room.template];
  const loadInspection = inspection.selectRoom(room, template, schedule.baseline, new URL(template.plan, scheduleUrl).href);
  element('selection').hidden = true;
  status.textContent = '';
  element('room-title').textContent = `${room.number} · ${room.name}`;
  element('room-location').textContent = locationOf(room);
  element('drawing').textContent = `${template.drawing} · Revision ${template.drawingRevision}`;
  element('sheet').textContent = `${template.sheet} · Revision ${template.sheetRevision} · Baseline ${schedule.baseline}`;

  element('checks').replaceChildren(...template.checks.map(check => {
    const item = document.createElement('li');
    item.textContent = `${check.id} · ${check.criterion}`;
    const detail = document.createElement('small');
    const exclusion = room.exclusions?.[check.id];
    detail.textContent = exclusion ? `Excluded · ${exclusion}` : [
      check.method === 'record' ? 'Record review' : 'Visual check',
      check.expected === undefined ? '' : `Expected quantity ${check.expected}`,
      check.hold ? 'Hold point' : '',
    ].filter(Boolean).join(' · ');
    item.append(detail);
    if (check.fixtures && !exclusion) {
      const ids = document.createElement('small');
      ids.textContent = check.fixtures.map(f => f.id + ' · ' + f.location).join(' / ');
      item.append(ids);
    }
    return item;
  }));

  setupPlan(template, room);
  const plan = element('plan');
  const planLink = element('open-plan');
  planLink.target = '_blank';
  planLink.rel = 'noopener';
  const planStatus = element('plan-status');
  plan.alt = `Schematic layout for ${room.name}. Inspection criteria and quantities are in the room data sheet.`;
  planLink.hidden = true;
  planStatus.textContent = 'Loading plan…';
  if (template.plan) {
    const planUrl = new URL(template.plan, scheduleUrl);
    plan.addEventListener('load', () => {
      if (!plan.isConnected) return;
      plan.hidden = false;
      planStatus.textContent = '';
      planLink.href = planUrl.href;
      planLink.hidden = false;
      syncMarkers();
    }, { once: true });
    plan.addEventListener('error', () => {
      if (!plan.isConnected) return;
      planStatus.textContent = 'The plan is unavailable for this room. The data sheet is available below or alongside.';
    }, { once: true });
    plan.src = planUrl.href;
  } else {
    planStatus.textContent = 'No plan is listed for this room.';
  }

  element('details').hidden = false;
  element('room-title').focus();
  document.body.scrollIntoView();
  return loadInspection;
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (schedule) offer(findRooms(schedule.rooms, input.value));
});

try {
  const response = await fetch(scheduleUrl);
  if (!response.ok) throw new Error(`Schedule request failed with HTTP ${response.status}`);
  schedule = await response.json();
  element('facility').textContent = schedule.facility.replace(' (fictional)', '');
  element('building').textContent = schedule.building + ' building';
  element('baseline').textContent = 'Baseline ' + schedule.baseline;
  element('count').textContent = schedule.rooms.length;
  for (const area of new Set(schedule.rooms.map(room => room.area))) element('area').add(new Option(area, area));
  for (const version of ['B03', 'B02', 'B01']) {
    if (version === schedule.baseline) continue;
    const link = document.createElement('a');
    link.href = '?baseline=' + version;
    link.textContent = 'Open ' + version + ' inspections';
    element('baselines').append(link);
  }
  element('new-labels').hidden = schedule.baseline !== 'B03';
  element('rooms').append(...schedule.rooms.map(room => choice(room, selected => {
    input.value = selected.number;
    offer([selected]);
  })));
  void refreshDirectory();
  element('directory').hidden = false;
  element('find').disabled = false;
  element('scan').disabled = false;
  setupRound(schedule, () => {
    if (!camera.canLeave()) return null;
    camera.close();
    notes.cancel();
    return inspection.hasUnsavedChanges();
  });
  element('open-register').addEventListener('click', event => {
    if (!camera.canLeave()) return event.stopImmediatePropagation();
    element('change-register').hidden = true;
    if (!element('round-view').hidden) element('close-round').click();
    camera.close();
    notes.cancel();
    document.body.scrollIntoView();
  });
  setupRegister(schedule, room => { if (!inspection.canLeave() || !camera.canLeave()) return; showRoom(room); element('details').scrollIntoView(); });
  element('open-change-register').addEventListener('click', event => {
    if (!inspection.canLeave() || !camera.canLeave()) return event.stopImmediatePropagation();
    if (!element('round-view').hidden) element('close-round').click();
    camera.close();
    notes.cancel();
    element('register').hidden = true;
    document.body.scrollIntoView();
  }, { capture: true });
  setupChangeRegister(schedule, async (room, requestId) => {
    if (!inspection.canLeave() || !camera.canLeave()) return;
    await showRoom(room);
    if (confirmedRoom === room && requestId) inspection.focusRequest(requestId);
  });
} catch {
  element('facility').textContent = 'The room schedule could not be loaded. Check the connection and reload this page.';
}
