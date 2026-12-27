import { findRooms } from './room-lookup.mjs';
import { setupCamera } from './camera.js?v=6';
import { setupNotes } from './notes.js?v=9';
import { setupRoomPhotos, readInspection, updateInspection, photoKey } from './room-photos.js?v=10';
import { setupInspection } from './inspection.js?v=10';
import { setupRegister } from './register.js?v=11';
import { setupRound } from './round-report.js?v=10';

const element = id => document.getElementById(id);
const legacy = new URLSearchParams(location.search).get('baseline') === 'B01';
const scheduleUrl = new URL(legacy ? './examples/hospital.json' : './examples/hospital-b02.json', import.meta.url);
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
  button.textContent = `${verb}${room.number} · ${room.name}`;
  const location = document.createElement('span');
  location.textContent = locationOf(room);
  button.append(location);
  button.addEventListener('click', () => action(room));
  return button;
}

function offer(matches) {
  if (!camera.canLeave()) return;
  camera.close();
  if (!inspection.canLeave()) return;
  inspection.selectRoom();
  notes.selectRoom();
  photos.selectRoom();
  confirmedRoom = undefined;
  const selection = element('selection');
  element('details').hidden = true;
  element('plan').remove();
  const plan = document.createElement('img');
  plan.id = 'plan';
  plan.hidden = true;
  element('plan-status').before(plan);
  selection.replaceChildren();
  selection.hidden = !matches.length;
  if (!matches.length) {
    status.textContent = 'No matching room. Check the number or choose from the directory.';
    return;
  }
  status.textContent = matches.length === 1 ? 'Check the door and confirm the room.' : 'Several rooms match. Confirm the building, level and room.';
  selection.append(...matches.map(room => choice(room, showRoom, 'Confirm ')));
  selection.querySelector('button').focus();
}

function showRoom(room) {
  confirmedRoom = room;
  notes.selectRoom(`${schedule.baseline}:${room.id}`);
  photos.selectRoom(room.number, photoKey(schedule.baseline, room));
  const template = schedule.templates[room.template];
  inspection.selectRoom(room, template, schedule.baseline, new URL(template.plan, scheduleUrl).href);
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
    return item;
  }));

  const plan = element('plan');
  const planLink = element('open-plan');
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
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (schedule) offer(findRooms(schedule.rooms, input.value));
});

try {
  const response = await fetch(scheduleUrl);
  if (!response.ok) throw new Error(`Schedule request failed with HTTP ${response.status}`);
  schedule = await response.json();
  element('facility').textContent = schedule.facility;
  element('baseline-link').href = legacy ? '?baseline=B02' : '?baseline=B01';
  element('baseline-link').textContent = legacy ? 'Open B02 fixture inspections' : 'Open original B01 inspections';
  element('rooms').append(...schedule.rooms.map(room => choice(room, selected => {
    input.value = selected.number;
    offer([selected]);
  })));
  element('directory').hidden = false;
  element('find').disabled = false;
  element('scan').disabled = false;
  setupRound(schedule, () => {
    if (!camera.canLeave()) return null;
    camera.close();
    notes.cancel();
    return inspection.hasUnsavedChanges();
  });
  setupRegister(schedule, room => { if (!inspection.canLeave() || !camera.canLeave()) return; showRoom(room); element('details').scrollIntoView(); });
} catch {
  element('facility').textContent = 'The room schedule could not be loaded. Check the connection and reload this page.';
}
