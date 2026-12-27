import { readRound } from './room-photos.js?v=10';
import { buildRound } from './round-data.js?v=12';
import { repairLabels } from './visit-workflow.js';

const stateNames = { untouched: 'Untouched', pass: 'Pass', fail: 'Fail', unknown: 'Unable to verify', excluded: 'Excluded' };
const kindNames = { defect: 'Defect', enhancement: 'Enhancement', clarification: 'Clarification' };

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

function renderRoom(parent, room, photoUrl, evidenceUrls) {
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
  if (room.inventory.length) {
    node('h3', 'Extra inventory', section);
    const list = node('ul', undefined, section);
    for (const item of room.inventory) {
      const pin = item.pin;
      node('li', [`${item.count} × ${item.item}`, item.checkId && `Included in ${item.checkId} total`, item.details,
        pin && `${pin.drawing} rev ${pin.revision} · ${pin.x}% across, ${pin.y}% down`].filter(Boolean).join(' · '), list);
    }
  }
  if (room.findings.length) {
    node('h3', 'Findings', section);
    const findings = node('ol', undefined, section);
    for (const finding of room.findings) {
      const entry = node('li', undefined, findings);
      node('strong', [kindNames[finding.type], finding.rating, finding.checkId || 'Room level'].filter(Boolean).join(' · '), entry);
      node('p', finding.description, entry);
      node('p', finding.rationale, entry);
      if (finding.ownerRole) node('p', `Owner · ${finding.ownerRole}`, entry);
      if (finding.trade || finding.dueDate || finding.action) node('p', [finding.trade, finding.dueDate && `Due ${finding.dueDate}`, finding.action].filter(Boolean).join(' · '), entry);
      if (finding.escalation) node('p', `Escalation · ${finding.escalation}`, entry);
      if (finding.type !== 'defect') node('p', `Follow-up · ${finding.followStatus || 'open'}`, entry);
      if (finding.location) node('p', `Location · ${finding.location}`, entry);
      if (finding.notes) node('p', finding.notes, entry).className = 'report-note';
      if (finding.type === 'defect') node('p', repairLabels[finding.repairStatus ?? 'open'], entry);
      for (const event of finding.repairHistory ?? []) {
        node('p', `Visit ${event.visit} · ${repairLabels[event.to]} · ${event.actor} · ${event.reason}`, entry);
      }
      for (const pin of finding.pins ?? []) {
        node('p', `Plan pin · ${pin.drawing} rev ${pin.revision} · ${pin.x}%, ${pin.y}%`, entry);
      }
      for (const photo of finding.photos ?? []) {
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
      renderRoom(history, original, url, evidenceUrls);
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
      round.rooms.forEach((room, index) => renderRoom(report, room, photoUrls[index], photoUrls));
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
