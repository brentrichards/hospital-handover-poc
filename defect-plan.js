import { changeState, changeStatus } from './change-workflow.js?v=25';

const states = {
  open: ['!', 'Outstanding'],
  reported: ['◷', 'Awaiting verification'],
  verified: ['✓', 'Closed'],
};

export function defectLabel(item) {
  return states[item.repairStatus || 'open'][1];
}

function badge(item) {
  const mark = document.createElement('b');
  mark.dataset.defect = item.repairStatus || 'open';
  mark.textContent = states[mark.dataset.defect][0];
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

export function describeDefects(parent, items) {
  parent.replaceChildren();
  for (const item of items) {
    const line = document.createElement('div');
    line.append(badge(item), defectLabel(item) + ' · ' + item.description);
    parent.append(line);
  }
}

// One cluster per location keeps repeat defects visible without moving the pin.
export function drawDefects(layer, key, items, drawing, revision, directPins = new Set()) {
  layer.replaceChildren();
  key.replaceChildren();
  const groups = new Map();
  const totals = { open: 0, reported: 0, verified: 0 };
  for (const item of items) {
    if (item.type !== 'defect') continue;
    let plotted = false;
    for (const pin of item.pins ?? []) {
      if (pin.drawing !== drawing || pin.revision !== revision) continue;
      plotted = true;
      if (directPins.has(pin)) continue;
      const position = pin.x + ',' + pin.y;
      if (!groups.has(position)) {
        const group = document.createElement('span');
        group.style.left = pin.x + '%';
        group.style.top = pin.y + '%';
        group.className = 'defect-cluster';
        if (pin.x < 7) group.classList.add('near-left');
        group.dataset.side = pin.y < 6 ? 'below' : 'above';
        group.setAttribute('role', 'group');
        layer.append(group);
        groups.set(position, group);
      }
      const group = groups.get(position);
      const button = add(group, 'button');
      button.type = 'button';
      button.append(badge(item));
      button.setAttribute('aria-haspopup', 'dialog');
      button.onclick = event => {
        event.stopPropagation();
        showDefectHistory(item);
      };
      const label = [item.location, defectLabel(item), item.description].filter(Boolean).join(' · ');
      button.title = 'Defect history · ' + label;
      button.setAttribute('aria-label', button.title);
    }
    if (plotted) totals[item.repairStatus || 'open']++;
  }
  key.hidden = !Object.values(totals).some(Boolean);
  if (key.hidden) return;
  key.className = 'defect-key';
  key.append('Defects · Tap a badge for history');
  for (const [repairStatus, count] of Object.entries(totals)) {
    const label = document.createElement('span');
    label.append(badge({repairStatus}), defectLabel({repairStatus}) + ' (' + count + ')');
    key.append(label);
  }
}

export function drawRequests(layer, key, items, drawing, revision, onOpen = () => {}) {
  layer.replaceChildren();
  key.replaceChildren();
  const requests = items.filter(item => item.type === 'alteration' || item.type === 'enhancement');
  const counts = { alteration: 0, enhancement: 0 };
  const groups = new Map();
  for (const item of requests) {
    const proposal = item.workflow?.proposal;
    let plotted = false;
    for (const pin of proposal?.pins ?? item.pins ?? []) {
      if (pin.drawing !== drawing || pin.revision !== revision) continue;
      plotted = true;
      const position = `${pin.x},${pin.y}`;
      if (!groups.has(position)) {
        const group = document.createElement('span');
        group.className = 'change-cluster';
        group.style.left = pin.x + '%';
        group.style.top = pin.y + '%';
        group.dataset.edge = pin.y > 87 ? 'bottom' : pin.x < 5 ? 'left' : pin.x > 95 ? 'right' : '';
        group.setAttribute('role', 'group');
        layer.append(group);
        groups.set(position, group);
      }
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'change-pin';
      marker.dataset.kind = item.type;
      marker.dataset.state = changeState(item);
      marker.textContent = pin.role === 'proposed' ? 'To' : item.type === 'alteration' ? 'A' : 'E';
      const label = item.type === 'alteration' ? 'Alteration' : 'Enhancement';
      marker.title = [label, pin.role === 'proposed' && 'Proposed location', proposal?.description ?? item.description, changeStatus(item)].filter(Boolean).join(' · ');
      marker.setAttribute('aria-label', marker.title + '. Open request.');
      marker.onclick = event => { event.stopPropagation(); onOpen(item); };
      groups.get(position).append(marker);
    }
    if (plotted) counts[item.type]++;
  }
  key.hidden = !Object.values(counts).some(Boolean);
  if (key.hidden) return;
  key.className = 'change-key';
  key.append('Requests · tap a pin to view the request');
  for (const [type, count] of Object.entries(counts)) {
    if (!count) continue;
    const item = document.createElement('span');
    const marker = document.createElement('b');
    marker.className = 'change-pin';
    marker.dataset.kind = type;
    marker.textContent = type === 'alteration' ? 'A' : 'E';
    item.append(marker, `${type === 'alteration' ? 'Alteration' : 'Enhancement'} (${count})`);
    key.append(item);
  }
}

function add(parent, tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function date(value) {
  return value ? new Date(value).toLocaleString('en-AU', {
    dateStyle: 'medium', timeStyle: 'short'
  }) : '';
}

export function showDefectHistory(item, edit) {
  const dialog = add(document.body, 'dialog');
  dialog.id = 'defect-history';
  dialog.setAttribute('aria-labelledby', 'history-heading');
  const header = add(dialog, 'header');
  add(header, 'h2', 'Defect history').id = 'history-heading';
  const close = add(header, 'button', 'Close');
  close.autofocus = true;
  close.onclick = () => dialog.close();
  const urls = [];
  dialog.addEventListener('close', () => {
    urls.forEach(url => URL.revokeObjectURL(url));
    dialog.remove();
  }, { once: true });
  const body = add(dialog, 'section');
  const status = add(body, 'strong');
  status.append(badge(item), [defectLabel(item), item.rating, item.checkId].filter(Boolean).join(' · '));
  const latest = item.repairHistory?.at(-1);
  if (latest?.actor && latest.to === item.repairStatus) {
    const action = { verified: 'Verified', reported: 'Reported', open: 'Reopened' }[latest.to];
    add(body, 'small', [action + ' by ' + latest.actor, date(latest.at)].filter(Boolean).join(' · '));
  }
  add(body, 'h3', item.description);
  if (item.location) add(body, 'p', item.location);
  const fields = add(body, 'dl');
  for (const [name, value] of [['Impact',item.rationale], ['Note',item.notes], ['Action',item.action],
    ['Escalation',item.escalation], ['Trade',item.trade], ['Owner',item.ownerRole], ['Due',item.dueDate]]) {
    if (!value) continue;
    add(fields, 'dt', name);
    add(fields, 'dd', value);
  }
  const photos = (item.photos ?? []).filter(photo => photo.blob instanceof Blob);
  if (photos.length) {
    const gallery = add(body, 'div');
    gallery.className = 'history-photos';
    for (const photo of photos) {
      const card = add(gallery, 'figure');
      const phase = photo.phase === 'after' ? 'After repair' : 'Before repair';
      add(card, 'strong', phase);
      const image = add(card, 'img');
      image.alt = [phase, photo.caption].filter(Boolean).join(' · ');
      const url = URL.createObjectURL(photo.blob);
      urls.push(url);
      image.src = url;
      add(card, 'figcaption', ['Visit ' + (photo.visit ?? 1), date(photo.capturedAt ?? photo.attachedAt)].filter(Boolean).join(' · '));
      if (photo.caption) add(card, 'p', photo.caption);
    }
  } else add(body, 'p', 'No photos attached.');
  add(body, 'h3', 'Timeline');
  const timeline = add(body, 'ol');
  function entry(label, visit, at, note) {
    const li = add(timeline, 'li');
    add(li, 'strong', label);
    add(li, 'small', ['Visit ' + (visit ?? 1), date(at) || 'Date not recorded'].join(' · '));
    if (note) add(li, 'p', note);
  }
  entry('Defect raised', item.originalVisit, item.createdAt, item.initialNote !== item.notes ? item.initialNote : '');
  const decisions = { reported: 'Repair reported', verified: 'Verified and closed', open: 'Reopened', note: 'Note updated' };
  const events = [...(item.repairHistory ?? []), ...(item.noteHistory ?? [])];
  for (const event of events.sort((a,b) => Date.parse(a.at) - Date.parse(b.at))) {
    entry([decisions[event.to], event.actor].filter(Boolean).join(' by '), event.visit, event.at, event.reason);
  }
  if (item.repairBy && !item.repairHistory?.length) {
    entry(decisions[item.repairStatus] + ' by ' + item.repairBy, item.originalVisit, null, item.repairReason);
  }
  if (item.id) add(body, 'small', 'Reference ' + item.id);
  if (edit) {
    const action = add(body, 'button', 'Open linked item');
    action.onclick = () => { dialog.close(); edit(); };
  }
  dialog.showModal();
}
