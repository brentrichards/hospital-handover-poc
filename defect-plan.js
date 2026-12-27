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
        group.setAttribute('role', 'img');
        layer.append(group);
        groups.set(position, group);
      }
      const group = groups.get(position);
      group.append(badge(item));
      const label = [item.location, defectLabel(item), item.description].filter(Boolean).join(' · ');
      group.setAttribute('aria-label', [group.getAttribute('aria-label'), label].filter(Boolean).join(', '));
    }
    if (plotted) totals[item.repairStatus || 'open']++;
  }
  key.hidden = !Object.values(totals).some(Boolean);
  if (key.hidden) return;
  key.className = 'defect-key';
  key.append('Defects');
  for (const [repairStatus, count] of Object.entries(totals)) {
    const label = document.createElement('span');
    label.append(badge({repairStatus}), defectLabel({repairStatus}) + ' (' + count + ')');
    key.append(label);
  }
}
