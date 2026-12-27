import { drawDefects, drawRequests } from './defect-plan.js?v=25';
import { readRound } from './room-photos.js?v=25';
import { buildRound } from './round-data.js?v=25';
import { repairLabels } from './visit-workflow.js?v=25';
import { changeState, costLabel, isChangeRequest } from './change-workflow.js?v=25';
import { changeBadge, renderChangeHistory, renderChangePhoto } from './change-manager.js?v=25';

const stateNames = { untouched: 'Untouched', pass: 'Pass', fail: 'Fail', unknown: 'Unable to verify', excluded: 'Excluded' };
const kindNames = { defect: 'Defect', alteration: 'Alteration', enhancement: 'Enhancement', clarification: 'Clarification' };

function node(tag, text, parent) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  parent?.append(element);
  return element;
}

function ratio(numerator, denominator) {
  return denominator ? `${numerator}/${denominator} · ${(100 * numerator / denominator).toFixed(1)}%` : 'N/A';
}

function counted(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function scoreTable(parent, round) {
  const wrapper = node('div', undefined, parent);
  wrapper.className = 'score-scroll';
  const table = node('table', undefined, wrapper);
  const header = node('tr', undefined, node('thead', undefined, table));
  for (const label of ['Scope', 'Checks assessed', 'Verified delivery', 'Units present', 'Rooms reviewed']) {
    node('th', label, header).scope = 'col';
  }
  const body = node('tbody', undefined, table);
  const scopes = [['Visited rooms', round.visited, round.visited.reviewedRooms], ['Whole round', round.wholeRound, round.wholeRound.reviewedRooms],
    ...round.rooms.map(room => [room.number, room.scores, Number(room.reviewed)])];
  for (const [label, counts, reviewed] of scopes) {
    const row = node('tr', undefined, body);
    node('th', label, row).scope = 'row';
    node('td', ratio(counts.assessed, counts.applicable), row);
    node('td', ratio(counts.passed, counts.applicable), row);
    node('td', ratio(counts.presentUnits, counts.expectedUnits), row);
    node('td', ratio(reviewed, counts.rooms ?? 1), row);
  }
}

function svgNode(parent, type, attributes, text) {
  const part = document.createElementNS('http://www.w3.org/2000/svg', type);
  for (const [key, value] of Object.entries(attributes)) part.setAttribute(key, value);
  if (text !== undefined) part.textContent = text;
  parent.append(part);
  return part;
}

const symbols = { present: '✓', missing: '×', wrong: '!', unknown: '?', '': '' };

function renderPlan(section, room, plan, numbers) {
  const fixtures = room.checks.flatMap(check => check.state === 'excluded' ? [] :
    (check.fixtures ?? []).filter(f => f.point).map(f => ({ ...f, result: check.positions?.[f.id] || '' })));
  if (!plan || (!fixtures.length && !room.findings.some(item => (item.workflow?.proposal?.pins ?? item.pins)?.length))) return;
  const figure = node('figure', undefined, section);
  figure.className = 'report-plan';
  const title = `${room.number} · Visit ${room.visit} · Fixture plan`;
  node('figcaption', title, figure);
  const scroll = node('div', undefined, figure);
  scroll.className = 'drawing-scroll';
  const frame = node('div', undefined, scroll);
  frame.className = 'drawing-frame';
  const image = node('img', undefined, frame);
  image.alt = `${room.name} · ${room.drawing} rev ${room.drawingRevision}`;
  image.onerror = () => {
    scroll.hidden = true;
    node('p', 'Drawing unavailable. See the checklist and inventory for recorded locations.', figure);
  };
  image.src = new URL('./examples/' + plan, import.meta.url).href;

  // B03 drawings and fixture coordinates share a 1000 by 800 viewBox.
  const svg = svgNode(frame, 'svg', { viewBox: '0 0 1000 800', 'aria-hidden': true,
    'font-family': 'Arial, sans-serif', 'font-size': 17, 'font-weight': 700, 'text-anchor': 'middle' });
  svgNode(svg, 'rect', { x: 0, y: 739, width: 1000, height: 61, fill: 'white' });
  drawDefects(node('div', undefined, frame), node('div', undefined, figure), room.findings, room.drawing, room.drawingRevision);
  drawRequests(node('div', undefined, frame), node('div', undefined, figure), room.findings, room.drawing, room.drawingRevision,
    item => {
      const target = section.querySelector(`[data-request-id="${CSS.escape(item.id || '')}"]`);
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target?.focus({ preventScroll: true });
    });
  const occupied = [];
  for (const { id, point: [x,y], result } of fixtures) {
    occupied.push({ x, y, gap: 58 });
    const group = svgNode(svg, 'g', { 'data-result': result });
    svgNode(group, 'rect', { x: x-34, y: y-17, width: 68, height: 34, rx: 6, fill: 'var(--result)', stroke: 'white', 'stroke-width': 2 });
    svgNode(group, 'text', { x, y: y+6, fill: 'white', 'font-size': id.length > 4 ? 14 : 16 }, (symbols[result] ? symbols[result] + ' ' : '') + id);
  }
  const key = [['','Unchecked'],['present','✓ Present'],['missing','× Missing'],['wrong','! Wrong type'],['unknown','? Unverified'],[null,'+ Extra']];
  key.forEach(([state,label], i) => {
    const x = 29 + i * 167;
    const group = svgNode(svg, 'g', { 'data-result': state ?? '' });
    svgNode(group, 'circle', { cx: x, cy: 769, r: 10, fill: state === null ? '#ffca58' : 'var(--result)' });
    svgNode(group, 'text', { x: x+17, y: 775, 'text-anchor': 'start', fill: '#203c50' }, label);
  });

  // Keep a pin's exact location even when its number needs a leader line.
  for (const [item, number] of numbers) {
    const pin = item.pin;
    if (pin.drawing !== room.drawing || pin.revision !== room.drawingRevision) continue;
    const px = pin.x * 10, py = pin.y * 8;
    let x = px, y = py;
    for (let step = 0; step < 320; step++) {
      const radius = 48 * Math.ceil(step / 16);
      x = Math.max(24, Math.min(976, px + radius * Math.cos(step * Math.PI / 8)));
      y = Math.max(24, Math.min(710, py + radius * Math.sin(step * Math.PI / 8)));
      if (!occupied.some(p => Math.abs(p.x-x) < p.gap && Math.abs(p.y-y) < 44)) break;
    }
    occupied.push({x,y,gap:46});
    if (x !== px || y !== py) {
      svgNode(svg, 'line', { x1: px, y1: py, x2: x, y2: y, stroke: '#704807', 'stroke-width': 2 });
      svgNode(svg, 'circle', { cx: px, cy: py, r: 5, fill: '#ffca58', stroke: '#553700' });
    }
    svgNode(svg, 'circle', { cx: x, cy: y, r: 21, fill: '#ffca58', stroke: '#553700', 'stroke-width': 2 });
    svgNode(svg, 'text', { x, y: y+6, fill: '#392800' }, '+' + number);
  }
}

function renderItemEvidence(section, room, numbers, urls) {
  const entries = [];
  for (const check of room.checks) {
    for (const fixture of check.fixtures ?? []) {
      const evidence = room.fixtureEvidence[fixture.id];
      if (evidence) entries.push([fixture.id, check.criterion, fixture.location, evidence]);
    }
  }
  for (const [item, number] of numbers) {
    if (item.evidence) entries.push(['+' + number, item.item, item.details, item.evidence]);
  }
  if (!entries.length) return;
  node('h3', 'Item photos and notes', section);
  for (const [id, item, location, evidence] of entries) {
    const figure = node('figure', undefined, section);
    figure.className = 'item-evidence';
    const label = [room.number, 'Visit ' + room.visit, id, item, location].filter(Boolean).join(' · ');
    node('figcaption', label, figure);
    if (evidence.note) node('p', evidence.note, figure).className = 'report-note';
    for (const photo of evidence.photos) {
      if (!(photo.blob instanceof Blob)) continue;
      const image = node('img', undefined, figure);
      image.alt = label;
      image.src = URL.createObjectURL(photo.blob);
      urls.push(image.src);
    }
  }
}

function renderRoom(parent, room, photoUrl, evidenceUrls, plan) {
  const section = node('section', undefined, parent);
  section.className = 'report-room';
  node('h2', `${room.number} · ${room.name} · Visit ${room.visit}`, section);
  if (room.savedAt) node('p', `Saved ${new Date(room.savedAt).toLocaleString('en-AU', { timeZone: 'Australia/Brisbane' })} Brisbane time`, section);
  node('p', `${room.area} · Level ${room.level} · ${room.disposition}${room.reviewed ? ' · Walk reviewed' : ''}`, section);
  node('p', `Sheet ${room.sheet} rev ${room.sheetRevision} · Drawing ${room.drawing} rev ${room.drawingRevision}`, section);
  if (room.access === 'inaccessible') node('p', `Inaccessible · ${room.accessReason}`, section);
  if (room.holds.length) {
    const list = node('ul', undefined, section);
    for (const reason of room.holds) node('li', reason, list);
  }
  if (!room.visited) return;

  const numbers = new Map(room.inventory.filter(item => item.pin).map((item, i) => [item, i + 1]));
  renderPlan(section, room, plan, numbers);
  if (room.inventory.length) {
    node('h3', 'Extra inventory', section);
    const list = node('ul', undefined, section);
    for (const item of room.inventory) {
      const pin = item.pin;
      node('li', [pin && '+' + numbers.get(item), `${item.count} × ${item.item}`, item.checkId && `Included in ${item.checkId} total`, item.details,
        !pin && 'No plan location',
        pin && (pin.drawing !== room.drawing || pin.revision !== room.drawingRevision) && 'Different drawing revision',
        pin && `${pin.drawing} rev ${pin.revision} · ${pin.x}% across, ${pin.y}% down`].filter(Boolean).join(' · '), list);
    }
  }
  renderItemEvidence(section, room, numbers, evidenceUrls);
  node('h3', 'Checklist results', section);
  const checks = node('ul', undefined, section);
  for (const check of room.checks) {
    const quantity = check.expected !== undefined && check.state !== 'excluded'
      ? ` · ${check.observed ?? 'Unknown'} / ${check.expected} units` : '';
    const details = [check.exclusion, check.reason, check.evidence && `Evidence ${check.evidence}`].filter(Boolean).join(' · ');
    const item = node('li', `${check.id} · ${check.criterion} · ${stateNames[check.state]}${quantity}${details ? ' · ' + details : ''}`, checks);
    if (check.extra) node('strong', ` · ${check.extra} extra${check.fixtures ? ' outside required positions' : ' beyond spec'}`, item);
    if (check.fixtures && check.state !== 'excluded') {
      node('p', check.source, item);
      const positions = node('ul', undefined, item);
      const labels = { present: 'Correct fixture present', missing: 'Confirmed missing', wrong: 'Wrong type', unknown: 'Unable to verify' };
      for (const fixture of check.fixtures) {
        node('li', `${fixture.id} · ${fixture.location} · ${labels[check.positions?.[fixture.id]] ?? 'Untouched'}`, positions);
      }
    }
  }
  const findingGroups = [['Findings', room.findings.filter(finding => !isChangeRequest(finding))],
    ['Alterations and enhancements', room.findings.filter(isChangeRequest)]];
  for (const [title, entries] of findingGroups) {
    if (!entries.length) continue;
    node('h3', title, section);
    const findings = node('ol', undefined, section);
    for (const finding of entries) {
      const entry = node('li', undefined, findings);
      const isRequest = isChangeRequest(finding);
      if (isRequest) {
        entry.dataset.requestId = finding.id || '';
        entry.tabIndex = -1;
      }
      node('strong', [kindNames[finding.type], finding.rating, finding.checkId || 'Room level'].filter(Boolean).join(' · '), entry);
      node('p', finding.description, entry);
      node('p', finding.rationale, entry);
      if (finding.requesterRole) node('p', `Requested by · ${finding.requesterRole}`, entry);
      if (finding.ownerRole) node('p', `Owner · ${finding.ownerRole}`, entry);
      if (finding.trade || finding.dueDate || finding.action) node('p', [finding.trade, finding.dueDate && `Due ${finding.dueDate}`, finding.action].filter(Boolean).join(' · '), entry);
      if (finding.escalation) node('p', `Escalation · ${finding.escalation}`, entry);
      if (isRequest) {
        changeBadge(node('p', undefined, entry), finding);
        const estimate = finding.workflow?.estimate;
        if (estimate) node('p', `Estimate · AUD ${costLabel(estimate.cents)}${estimate.funding ? ' · ' + estimate.funding : ''}`, entry);
        const proposal = finding.workflow?.proposal;
        if (proposal) {
          const label = changeState(finding) === 'submitted' ? 'Submitted scope' : 'Approved scope';
          node('p', `${label} · ${proposal.description} · AUD ${costLabel(proposal.estimate.cents)}`, entry);
        }
        if (finding.workflow?.events.length) {
          node('h4', 'Decision history', entry);
          renderChangeHistory(entry, finding);
        }
      } else if (finding.type !== 'defect') node('p', `Follow-up · ${finding.followStatus || 'open'}`, entry);
      if (finding.location) node('p', `Location · ${finding.location}`, entry);
      if (finding.notes) node('p', finding.notes, entry).className = 'report-note';
      if (finding.type === 'defect') node('p', repairLabels[finding.repairStatus ?? 'open'], entry);
      for (const event of finding.repairHistory ?? []) {
        node('p', `Visit ${event.visit} · ${repairLabels[event.to]} · ${event.actor} · ${event.reason}`, entry);
      }
      for (const pin of finding.pins ?? []) {
        node('p', `${pin.role === 'proposed' ? 'Proposed location' : 'Plan pin'} · ${pin.drawing} rev ${pin.revision} · ${pin.x}%, ${pin.y}%`, entry);
      }
      for (const photo of [...(finding.photos ?? []), ...(finding.workflow?.photos ?? [])]) {
        if (isRequest) {
          renderChangePhoto(entry, photo, evidenceUrls);
          continue;
        }
        if (!(photo.blob instanceof Blob)) continue;
        const figure = node('figure', undefined, entry);
        const image = node('img', undefined, figure);
        image.alt = photo.caption || 'Finding photo';
        image.src = URL.createObjectURL(photo.blob);
        evidenceUrls.push(image.src);
        node('figcaption', `${photo.phase === 'after' ? 'After repair' : 'Before repair'} · Visit ${photo.visit ?? 1}${photo.caption ? ' · ' + photo.caption : ''}`, figure);
      }
    }
  }
  if (room.note) {
    node('h3', 'Room note', section);
    const note = node('p', room.note.confirmed ? room.note.text : 'Draft note awaiting confirmation. Its text is omitted from this report.', section);
    note.className = 'report-note';
  }
  if (photoUrl) {
    const figure = node('figure', undefined, section);
    const image = node('img', undefined, figure);
    image.alt = `Saved photo for ${room.number}`;
    image.src = photoUrl;
    node('figcaption', `${room.number} · Saved room photo`, figure);
  }
  if (room.history?.length) {
    const history = node('details', undefined, section);
    history.open = true;
    node('summary', 'Previous inspections', history);
    for (const original of room.history) {
      const url = original.roomPhoto ? URL.createObjectURL(original.roomPhoto) : null;
      if (url) evidenceUrls.push(url);
      renderRoom(history, original, url, evidenceUrls, plan);
    }
  }
}

export function setupRound(schedule, onOpen) {
  const get = id => document.getElementById(id);
  const open = get('open-round');
  const close = get('close-round');
  const view = get('round-view');
  const report = get('round-report');
  const status = get('round-status');
  const print = get('print-round');
  const download = get('export-round');
  const main = document.querySelector('main');
  let snapshot;
  let revision = 0;
  let photoUrls = [];
  let exportUrl;
  let unsaved = false;

  function clearPhotos() {
    for (const url of photoUrls) if (url) URL.revokeObjectURL(url);
    photoUrls = [];
  }

  async function refresh() {
    const version = ++revision;
    print.disabled = download.disabled = true;
    snapshot = undefined;
    clearPhotos();
    report.replaceChildren();
    status.textContent = 'Reading saved inspections…';
    try {
      const records = await readRound(schedule.baseline, schedule.rooms);
      if (version !== revision) return;
      const round = buildRound(schedule, records);
      snapshot = round;
      photoUrls = records.map(record => record.photo ? URL.createObjectURL(record.photo) : null);
      const heading = node('h1', 'Room inspection report', report);
      heading.id = 'round-title';
      heading.tabIndex = -1;
      node('p', `Fictional demonstration · ${round.draft ? 'Draft round' : 'Walk reviewed'} · No release authority`, report);
      node('p', `${round.facility} · ${round.building} · Round ${round.round} · Baseline ${round.baseline}`, report);
      node('p', `Generated ${new Intl.DateTimeFormat('en-AU', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: round.timezone,
      }).format(new Date(round.generatedAt))} Brisbane time`, report);
      node('h2', 'Round summary', report);
      scoreTable(report, round);
      node('p', `${round.visited.rooms} visited · ${round.wholeRound.rooms - round.visited.rooms} untouched · ${round.rooms.filter(room => room.disposition === 'Hold').length} on hold`, report);
      node('p', `${counted(round.wholeRound.knownShortage, 'confirmed unit')} short · ${counted(round.wholeRound.unverifiedUnits, 'unverified unit')} · ${round.wholeRound.wrongType} wrong type`, report);
      node('p', Object.entries(round.findingCounts).map(([kind, count]) => counted(count, kind)).join(' · '), report);
      round.rooms.forEach((room, index) => renderRoom(report, room, photoUrls[index], photoUrls, schedule.templates[schedule.rooms[index].template].plan));
      status.textContent = [
        unsaved ? 'Unsaved checklist or finding changes are omitted. Return to the room and save them to include them.' : 'Snapshot of saved inspections.',
        'JSON includes photo references and excludes image files.',
      ].join(' ');
      download.disabled = false;
      await Promise.allSettled(Array.from(report.querySelectorAll('img'), image => image.decode()));
      if (version === revision) {
        print.disabled = false;
        if (document.activeElement === open || document.activeElement === document.body) heading.focus();
      }
    } catch {
      if (version === revision) status.textContent = 'The saved round could not be loaded. Try refreshing the report.';
    }
  }

  open.addEventListener('click', () => {
    if (!view.hidden) return;
    const result = onOpen();
    if (result === null) return;
    unsaved = result;
    main.hidden = true;
    view.hidden = false;
    close.focus();
    document.body.scrollIntoView();
    void refresh();
  });
  close.addEventListener('click', () => {
    revision++;
    clearPhotos();
    view.hidden = true;
    main.hidden = false;
    open.focus();
  });
  get('refresh-round').addEventListener('click', refresh);
  print.addEventListener('click', () => window.print());
  download.addEventListener('click', () => {
    if (!snapshot) return;
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    const json = JSON.stringify(snapshot, (key, value) => {
      if (key === 'roomPhoto') return undefined;
      if (key === 'photos' && Array.isArray(value)) return value.map(({ blob, ...metadata }) => ({
        ...metadata, bytes: blob?.size, type: blob?.type, embeddedInJson: false,
      }));
      return value;
    }, 2);
    exportUrl = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = exportUrl;
    link.download = `hospital-handover-round-${snapshot.round}.json`;
    document.body.append(link);
    link.click();
    link.remove();
  });
  open.disabled = false;
}
