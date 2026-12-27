import { readInspection, updateInspection, savePlanRequest, startReturnVisit, photoKey } from './room-photos.js?v=26';

import { findingEvidence } from './finding-evidence.js?v=25';
import { repairLabels, validateRepair } from './visit-workflow.js?v=25';
import { fixtureResult } from './round-data.js?v=25';
import { changeState, changeStatus, isChangeRequest } from './change-workflow.js?v=25';
import { openChangeManager } from './change-manager.js?v=26';

const states = [['untouched', 'Untouched'], ['pass', 'Pass'], ['fail', 'Fail'], ['unknown', 'Unable to verify']];
const ratings = {
  defect: [['S1', 'S1 Critical'], ['S2', 'S2 Major'], ['S3', 'S3 Moderate'], ['S4', 'S4 Minor']],
  enhancement: [['P1', 'P1 Time-sensitive'], ['P2', 'P2 Strong operational benefit'], ['P3', 'P3 Optional'], ['P4', 'P4 Future opportunity']],
  alteration: [['P1', 'P1 Time-sensitive'], ['P2', 'P2 Strong operational benefit'], ['P3', 'P3 Optional'], ['P4', 'P4 Future opportunity']],
};
const names = { defect: 'Defect', alteration: 'Alteration', enhancement: 'Enhancement', clarification: 'Clarification' };

function field(parent, title, name, value = '', options, config = {}) {
  const label = document.createElement('label');
  label.textContent = title;
  const input = document.createElement(options ? 'select' : config.multiline ? 'textarea' : 'input');
  input.name = name;
  if (options) input.append(...options.map(([id, text]) => new Option(text, id)));
  else if (config.numeric) {
    Object.assign(input, { type: 'number', min: '0', max: '100000', step: '1' });
  } else {
    input.maxLength = 1000;
  }
  input.value = value;
  label.append(input);
  parent.append(label);
  return input;
}

export function setupInspection(reopenRoom) {
  const get = id => document.getElementById(id);
  const form = get('inspection-form');
  const fields = get('inspection-fields');
  const rows = get('inspection-checks');
  const findings = get('findings');
  const status = get('inspection-status');
  const access = get('access');
  const reason = get('access-reason');
  let room, revision = 0, dirty = false, saving = false;
  let checks = [];
  let plan;
  let visit = 1;
  let savedAt;
  let roomPhotoKey;
  let previousFindings = [];
  let changeWorkflows = {};
  let closedHistory = [];
  let startingVisit = false;
  const returnButton = get('return-visit');

  function updateReturnButton() {
    returnButton.disabled = !savedAt || dirty || saving || startingVisit || !room;
  }
  let draftVersion = 0;
  let draftFailed = false;
  let draftPending = false;
  let evidenceByRow = new Map();

  function markDirty() {
    dirty = true;
    updateReturnButton();
    const version = ++draftVersion;
    const roomRevision = revision;
    draftPending = true;
    delete status.dataset.validation;
    status.textContent = 'Saving recovery draft…';
    updateInspection(room, { draft: snapshot() }, visit).then(() => {
      if (revision !== roomRevision || version !== draftVersion) return;
      draftFailed = false;
      draftPending = false;
      if (saving || status.dataset.validation === 'error') return;
      status.textContent = 'Draft saved on this device. Save inspection to include changes in the report.';
    }, () => {
      if (revision !== roomRevision || version !== draftVersion) return;
      draftFailed = true;
      draftPending = false;
      status.textContent = 'The recovery draft could not be saved. Free storage or save the inspection before leaving.';
    });
  }

  function photoFits(size) {
    const total = [...evidenceByRow.values()].flatMap(item => item.evidence.photos)
      .filter(photo => (photo.visit ?? 1) === visit)
      .reduce((sum, photo) => sum + photo.blob.size, 0);
    return total + size <= 3000 * 1024;
  }

  function addFinding(type, value = {}) {
    const isRequest = isChangeRequest({ type });
    const row = document.createElement('div');
    row.className = 'finding-row';
    row.dataset.type = type;
    if (value.planItem) row.dataset.planItem = value.planItem;
    row.dataset.carried = value.carried ? 'yes' : '';
    row.dataset.originalVisit = value.originalVisit ?? visit;
    row.dataset.findingId = value.id ?? crypto.randomUUID();
    if (type === 'defect' || type === 'alteration' || type === 'enhancement') row.dataset.createdAt = value.createdAt ?? (value.id ? '' : new Date().toISOString());
    const heading = document.createElement('h5');
    heading.textContent = value.planItem ? names[type] + ' · ' + value.location : names[type];
    row.append(heading);
    field(row, 'Related check', 'checkId', value.checkId,
      [['', 'Room level'], ...checks.map(check => [check.id, `${check.id} · ${check.criterion}`])]);
    field(row, type === 'clarification' ? 'Question to resolve' : ['alteration', 'enhancement'].includes(type) ? 'Requested change' : 'Observation', 'description', value.description, null, { multiline: true });
    if (ratings[type]) {
      field(row, type === 'defect' ? 'Defect severity' : 'Priority', 'rating', value.rating,
        [['', 'Choose a rating'], ...ratings[type]]);
    }
    if (type === 'alteration' || type === 'enhancement') field(row, 'Requested by (role)', 'requesterRole', value.requesterRole);
    field(row, ['alteration', 'enhancement'].includes(type) ? 'Expected benefit' : type === 'defect' ? 'Impact and severity rationale' : 'Next step and responsible role', 'rationale', value.rationale, null, { multiline: ['alteration', 'enhancement'].includes(type) });
    field(row, 'Internal owner role (optional)', 'ownerRole', value.ownerRole);
    field(row, 'Trade or discipline', 'trade', value.trade);
    const due = field(row, 'Target date', 'dueDate', value.dueDate);
    due.type = 'date';
    field(row, 'Required action', 'action', value.action);
    if (type === 'clarification') field(row, 'Follow-up status', 'followStatus', value.followStatus ?? 'open',
      [['open', 'Open'], ['assessing', 'Under assessment'], ['deferred', 'Deferred'], ['closed', 'Closed'], ['declined', 'Declined']]);
    if (isRequest) {
      const originalStatus = document.createElement('input');
      originalStatus.type = 'hidden';
      originalStatus.name = 'followStatus';
      originalStatus.value = value.followStatus ?? 'open';
      row.append(originalStatus);
      const manage = document.createElement('button');
      manage.type = 'button';
      manage.className = 'manage-change';
      manage.textContent = 'Manage request · ' + changeStatus({ ...value, workflow: changeWorkflows[row.dataset.findingId] });
      manage.onclick = () => openChangeManager(room, row.dataset.findingId);
      row.append(manage);
    }
    field(row, 'Immediate concern action, contact role and time', 'escalation', value.escalation);
    const warning = document.createElement('p');
    warning.textContent = 'Critical defect: follow the site escalation process immediately and record the action and contact.';
    warning.hidden = value.rating !== 'S1';
    row.append(warning);
    row.addEventListener('input', () => { warning.hidden = row.querySelector('[name=rating]')?.value !== 'S1'; });
    field(row, 'Finding notes', 'notes', value.notes, null, { multiline: true }).maxLength = 2000;
    field(row, 'Location description', 'location', value.location);
    if (type === 'defect' && (value.carried || value.planItem)) {
      const original = document.createElement('p');
      original.textContent = `Carried forward from visit ${row.dataset.originalVisit}`;
      if (value.carried) row.append(original);
      field(row, 'Repair status', 'repairStatus', value.repairStatus ?? 'open', Object.entries(repairLabels));
      field(row, 'Reported by or verified by', 'repairBy', value.repairBy);
      field(row, 'Repair or verification details', 'repairReason', value.repairReason);
    }
    findings.append(row);
    const editor = findingEvidence(row, { ...value, type }, plan, markDirty, photoFits, visit);
    evidenceByRow.set(row, editor);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-finding';
    remove.textContent = `Remove ${names[type].toLowerCase()}`;
    remove.addEventListener('click', () => { editor.releasePhotos(); evidenceByRow.delete(row); row.remove(); markDirty(); });
    if (!value.carried && (!isRequest || !changeWorkflows[row.dataset.findingId]) && (!value.repairStatus || value.repairStatus === 'open')) row.append(remove);
    if (value.automatic) {
      row.dataset.automatic = 'yes';
      row.addEventListener('input', () => delete row.dataset.automatic);
    }
    return row;
  }

  function planItemKey(target) {
    return typeof target === 'string' ? 'fixture:' + target : locations.get(target)?.itemId;
  }

  function requestItems() {
    return [...findings.children].filter(row => ['alteration', 'enhancement'].includes(row.dataset.type)).map(row => ({
      type: row.dataset.type, id: row.dataset.findingId, ...values(row), ...evidenceByRow.get(row).evidence,
      workflow: changeWorkflows[row.dataset.findingId],
    }));
  }

  function focusRequest(id) {
    const row = [...findings.children].find(item => item.dataset.findingId === id);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.querySelector('[name=description]')?.focus({ preventScroll: true });
  }

  function refreshChangeWorkflow(item) {
    if (!item.workflow) return;
    changeWorkflows[item.id] = item.workflow;
    const row = [...findings.children].find(finding => finding.dataset.findingId === item.id);
    if (row) {
      row.querySelector('.manage-change').textContent = 'Manage request · ' + changeStatus(item);
      row.querySelector('.remove-finding')?.remove();
    }
  }
  document.addEventListener('change-workflow-saved', ({ detail }) => {
    if (room === detail.key) refreshChangeWorkflow(detail.item);
  });
  document.addEventListener('change-proposals-saved', ({ detail }) => {
    for (const entry of detail.entries) {
      if (entry.current && room === `${detail.baseline}:${entry.room.id}`) refreshChangeWorkflow(entry.item);
    }
  });

  function requestAnchor(target, point) {
    const extra = target && typeof target !== 'string' && placedItems().find(item => item.row === target);
    const check = checks.find(item => extra ? item.id === extra.checkId : typeof target === 'string' && item.fixtures?.some(fixture => fixture.id === target));
    const fixture = check?.fixtures?.find(item => item.id === target);
    const pinAt = (x, y) => ({ drawing: plan.drawing, revision: plan.revision, x, y });
    const pin = extra?.pin ?? (fixture?.point ? pinAt(fixture.point[0] / 10, fixture.point[1] / 8) : point && pinAt(...point));
    const location = extra ? [extra.item, extra.details].filter(Boolean).join(' · ')
      : fixture ? [target, check.criterion, fixture.location].join(' · ')
        : pin ? `${pin.x}% across, ${pin.y}% down` : 'Room level';
    return { pin, location, checkId: extra?.checkId ?? check?.id ?? '', trade: check?.discipline ?? '' };
  }

  async function createRequest(type, details, note, photo, target, point, destination) {
    if (!['alteration', 'enhancement'].includes(type)) throw new Error('Choose an alteration or enhancement.');
    if (fields.disabled || !room) throw new Error('Open an editable room inspection first.');
    if (!details.description.trim() || !details.rationale.trim() || !ratings[type].some(([id]) => id === details.rating)) {
      throw new Error('Enter the requested change and expected benefit, and select a priority.');
    }
    if (photo && !photoFits(photo.size)) throw new Error('The photo limit for this visit has been reached. Remove a finding photo or choose a smaller image.');
    const { pin, location, checkId } = requestAnchor(target, point);
    const pins = pin ? [pin] : [];
    if (pin && destination && type === 'alteration') {
      pins.push({ ...pin, x: destination[0], y: destination[1], role: 'proposed' });
    }
    const createdAt = new Date().toISOString();
    const photos = photo ? [{ id: crypto.randomUUID(), blob: photo, phase: 'request', visit,
      capturedAt: createdAt, caption: location.slice(0, 240) }] : [];
    const request = { id: crypto.randomUUID(), type, rating: details.rating, description: details.description.trim(),
      requesterRole: details.requesterRole.trim(), rationale: details.rationale.trim(), trade: details.trade.trim(),
      notes: note.trim(), planItem: target ? planItemKey(target) : undefined, location, pins, photos, checkId,
      createdAt, originalVisit: visit, followStatus: 'open' };
    const version = revision;
    saving = true;
    fields.disabled = true;
    updateReturnButton();
    try {
      const previous = await savePlanRequest(room, request, visit);
      savedAt = createdAt;
      previousFindings = [...(previous?.findings ?? []), request];
      if (!dirty && previous?.draft) dirty = true;
      addFinding(type, request);
      status.textContent = 'Request saved to Alterations & enhancements.';
      document.dispatchEvent(new Event('inspection-saved'));
    } finally {
      if (version === revision) {
        saving = false;
        fields.disabled = false;
        updateReturnButton();
      }
    }
  }

  function planDefects(target) {
    const key = target && planItemKey(target);
    const latest = new Map();
    for (const item of [...closedHistory, ...previousFindings]) {
      if (item.type === 'defect' && (!target || item.planItem === key)) latest.set(item.id ?? item, item);
    }
    return [...latest.values()];
  }

  function outstandingPins() {
    const inventoryIds = new Set(placedItems().map(item => item.itemId));
    return [...findings.children].flatMap(row => {
      const key = row.dataset.planItem;
      if (!key || key.startsWith('fixture:') || inventoryIds.has(key)) return [];
      const saved = repairInfo(row);
      return saved?.pins?.length && saved.repairStatus !== 'verified' ? [{ row, saved }] : [];
    });
  }

  function repairInfo(row) {
    return previousFindings.find(item => item.id === row.dataset.findingId);
  }

  async function saveRepair(row, actor, reason, blob) {
    const previous = repairInfo(row);
    if (!previous || fields.disabled) throw new Error('Save the inspection before recording a repair.');
    const verifying = previous.repairStatus === 'reported';
    const draft = snapshot();
    const entry = draft.findings.find(item => item.id === previous.id);
    if (entry.repairStatus !== (previous.repairStatus || 'open')) throw new Error('Save the pending repair status first.');
    if (!verifying && !blob) throw new Error('Attach an after photo of the repair.');
    if (blob) {
      if (entry.photos.filter(p => (p.visit ?? 1) === visit).length >= 3 || !photoFits(blob.size)) {
        throw new Error('Photo limit reached. Review the finding photos before adding another.');
      }
      entry.photos = [...entry.photos, { id: crypto.randomUUID(), blob, phase: 'after',
        capturedAt: new Date().toISOString(), visit, caption: reason.slice(0, 240) }];
    }
    Object.assign(entry, { repairBy: actor, repairReason: reason, repairStatus: verifying ? 'verified' : 'reported' });
    if (verifying && actor.toLowerCase() === previous.repairBy.trim().toLowerCase()) {
      throw new Error('A different inspector must verify the repair.');
    }
    const record = collect(draft, verifying ? entry.checkId : '');
    record.reviewedAt = null;
    const version = revision;
    try {
      try {
        await commitInspection(record, version);
      } catch {
        status.textContent = 'Repair not saved. Try again.';
        throw new Error(status.textContent);
      }
      if (version !== revision) return;
      const replacement = addFinding('defect', entry);
      evidenceByRow.get(row).releasePhotos();
      evidenceByRow.delete(row);
      row.replaceWith(replacement);
      status.textContent = verifying ? 'Defect verified closed. Removed from outstanding work.' :
        'Repair reported. A different inspector must verify closure.';
    } finally {
      if (version === revision) {
        saving = fields.disabled = false;
        updateReturnButton();
      }
    }
  }

  function openDefect(target) {
    const key = planItemKey(target);
    return key && [...findings.children].find(row => row.dataset.planItem === key &&
      row.querySelector('[name=repairStatus]')?.value !== 'verified');
  }

  function raiseDefect(target, details, note, photo) {
    if (fields.disabled || openDefect(target)) return;
    if (photo && !photoFits(photo.blob.size)) {
      throw new Error('The finding photo limit for this visit is full. Remove a finding photo or choose a smaller image.');
    }
    const extra = typeof target !== 'string' && placedItems().find(item => item.row === target);
    const check = checks.find(c => extra ? c.id === extra.checkId : c.fixtures?.some(f => f.id === target));
    const fixture = check?.fixtures?.find(f => f.id === target);
    const pin = extra ? extra.pin : {
      drawing: plan.drawing, revision: plan.revision,
      x: fixture.point[0] / 10, y: fixture.point[1] / 8,
    };
    const location = extra ? ['Extra item', extra.item, extra.details, pin.x + '% across, ' + pin.y + '% down'].filter(Boolean).join(' · ')
      : [target, check.criterion, fixture.location].join(' · ');
    const photos = photo ? [{ ...photo, id: crypto.randomUUID(), phase: 'before', visit,
      capturedAt: photo.attachedAt, caption: location.slice(0, 240) }] : [];
    // Replace only an untouched automatic draft for this check. Preserve edited findings.
    const placeholder = !extra && [...findings.children].find(row => {
      const evidence = evidenceByRow.get(row).evidence;
      return row.dataset.automatic && row.querySelector('[name=checkId]').value === check.id &&
        !evidence.photos.length && !evidence.pins.length;
    });
    const row = addFinding('defect', {
      ...details, notes: note, planItem: planItemKey(target), location, pins: [pin], photos,
      checkId: check?.id ?? '', trade: check?.discipline ?? '',
    });
    if (placeholder) {
      evidenceByRow.get(placeholder).releasePhotos();
      evidenceByRow.delete(placeholder);
      placeholder.remove();
    }
    if (fixture) {
      const checkRow = rows.querySelector('[data-id="' + check.id + '"]');
      const position = checkRow.querySelector('[name="position-' + target + '"]');
      const reason = checkRow.querySelector('[name=reason]');
      if (!reason.value.trim() && ['missing', 'wrong', 'unknown'].includes(position.value)) {
        reason.value = details.description.slice(0, reason.maxLength);
      }
    }
    setEvidence(target, note, photo);
    markDirty();
    return row;
  }

  function showAccess() {
    get('access-reason-label').hidden = reason.hidden = access.value !== 'inaccessible';
  }

  const inventory = get('inventory');
  let fixtureEvidence = {};
  const locations = new WeakMap();
  function evidenceFor(target) {
    return typeof target === 'string' ? fixtureEvidence[target] : locations.get(target)?.evidence;
  }
  function setEvidence(target, note, photo) {
    if (!room || fields.disabled) return;
    const previous = evidenceFor(target);
    if ((previous?.note ?? '') === note && previous?.photos[0] === photo) return;
    const record = note || photo ? { note, photos: photo ? [photo] : [] } : undefined;
    if (typeof target === 'string') {
      if (record) fixtureEvidence[target] = record;
      else delete fixtureEvidence[target];
    } else {
      const entry = locations.get(target);
      if (!entry || !target.isConnected) return;
      entry.evidence = record;
    }
    markDirty();
  }
  function placedItems() {
    return Array.from(inventory.children).filter(row => locations.has(row))
      .map(row => ({ row, ...locations.get(row), ...values(row) }));
  }
  function syncExtraCounts(checkId, delta = 0) {
    const placed = placedItems();
    for (const row of rows.querySelectorAll('.fixture')) {
      const count = placed.filter(item => item.checkId === row.dataset.id).length;
      const input = row.querySelector('[name=extra]');
      input.min = String(count);
      input.parentNode.firstChild.textContent = count ? 'Extra units observed (includes ' + count + ' on plan)' : 'Extra units observed';
      if (delta && row.dataset.id === checkId) {
        input.value = String(Math.max(count, Number(input.value) + delta));
        row.dispatchEvent(new window.Event('input'));
      }
    }
  }
  function placeItem(item, checkId, details, x, y) {
    if (!room || fields.disabled || access.value !== 'accessible') return;
    const pin = { drawing: plan.drawing, revision: plan.revision, x, y };
    addItem({ item, checkId, details, pin });
    syncExtraCounts(checkId, 1);
    markDirty();
  }
  function addItem(item = {}) {
    const row = document.createElement('div');
    row.className = 'item';
    const name = field(row, 'Item name', 'item', item.item);
    const quantity = field(row, 'Quantity', 'count', item.count ?? '1', null, { numeric: true });
    quantity.min = '1';
    if (item.pin) {
      locations.set(row, { itemId: item.itemId ?? crypto.randomUUID(), pin: item.pin, checkId: item.checkId, evidence: item.evidence });
      quantity.readOnly = true;
      name.readOnly = Boolean(item.checkId);
      const badge = document.createElement('strong');
      badge.className = 'pin-ref';
      badge.textContent = [item.checkId, item.pin.drawing + ' rev ' + item.pin.revision,
        item.pin.x + '% across, ' + item.pin.y + '% down'].filter(Boolean).join(' · ');
      row.prepend(badge);
    }
    field(row, 'Location or details', 'details', item.details);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.onclick = () => {
      if (evidenceFor(row) && !window.confirm('Remove this extra item and its attached evidence?')) return;
      row.remove();
      if (item.pin) syncExtraCounts(item.checkId, -1);
      markDirty();
      get('add-item').focus();
    };
    row.append(remove);
    inventory.append(row);
    return name;
  }
  get('add-item').onclick = () => {
    addItem().focus();
    markDirty();
  };

  const jump = get('jump');
  jump.onchange = () => {
    const row = rows.children[jump.selectedIndex - 1];
    if (!row) return;
    row.tabIndex = -1;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'start' });
    jump.selectedIndex = 0;
  };

  function drawCheck(check, value = {}) {
    const row = document.createElement('div');
    row.className = 'check-row';
    row.dataset.id = check.id;
    if (check.fixtures) {
      const title = document.createElement('strong');
      title.textContent = `${check.id} · ${check.criterion} · ${check.expected} required`;
      const reference = document.createElement('p');
      reference.textContent = `${check.discipline} · ${check.source} (fictional reference)`;
      row.append(title, reference);
      row.classList.add('fixture');
      for (const fixture of check.fixtures) {
        const position = field(row, `${fixture.id} · ${fixture.location}`, `position-${fixture.id}`, value.positions?.[fixture.id],
          [['', 'Untouched'], ['present', 'Correct fixture present'], ['missing', 'Confirmed missing'], ['wrong', 'Wrong type'], ['unknown', 'Unable to verify']]);
        if (fixture.point) {
          const locate = document.createElement('button');
          locate.type = 'button';
          locate.className = 'show-position';
          locate.textContent = 'On plan';
          locate.setAttribute('aria-label', 'Show ' + fixture.id + ' on plan');
          locate.onclick = () => {
            const selector = get('locate');
            selector.value = fixture.id;
            if (get('zoom-plan').getAttribute('aria-pressed') === 'false') get('zoom-plan').click();
            else selector.onchange();
            get('plan-title').scrollIntoView();
            selector.focus({ preventScroll: true });
          };
          position.before(locate);
        }
      }
      const extra = field(row, 'Extra units observed', 'extra', value.extra ?? '0', null, { numeric: true });
      const summary = document.createElement('output');
      const update = () => {
        const present = [...row.querySelectorAll('select')].filter(input => input.value === 'present').length;
        summary.textContent = `${present + Number(extra.value)} observed · ${check.expected} specified · ${present} at required positions`;
      };
      row.append(summary);
      row.addEventListener('input', update);
      update();
    } else field(row, `${check.id} · ${check.criterion}`, 'state', value.state ?? 'untouched', states);
    if (check.expected !== undefined && !check.fixtures) {
      field(row, `Observed quantity · expected ${check.expected}`, 'quantity', value.quantity, null, { numeric: true });
    }
    field(row, 'Details or discrepancy', 'reason', value.reason).placeholder = 'Location of extras, reason for failure or next step if unverified';
    if (check.method === 'record') field(row, 'Evidence reference', 'evidence', value.evidence);
    rows.append(row);
  }

  async function selectRoom(next, template, baseline, planUrl) {
    const version = ++revision;
    fixtureEvidence = {};
    room = next ? `${baseline}:${next.id}` : undefined;
    dirty = false;
    saving = false;
    startingVisit = false;
    savedAt = undefined;
    updateReturnButton();
    fields.disabled = true;
    draftFailed = false;
    draftPending = false;
    for (const editor of evidenceByRow.values()) editor.releasePhotos();
    evidenceByRow = new Map();
    rows.replaceChildren();
    previousFindings = closedHistory = [];
    changeWorkflows = {};
    findings.replaceChildren();
    inventory.replaceChildren();
    if (!room) return;
    const key = room;
    roomPhotoKey = photoKey(baseline, next);
    plan = { url: planUrl, drawing: template.drawing, revision: template.drawingRevision };
    checks = template.checks.filter(check => !next.exclusions?.[check.id]);
    status.textContent = 'Loading inspection…';
    try {
      const saved = await readInspection(key);
      if (version !== revision) return;
      visit = saved?.visit ?? 1;
      savedAt = saved?.savedAt;
      closedHistory = (saved?.history ?? []).flatMap(v => v.findings ?? []).filter(f => f.repairStatus === 'verified');
      previousFindings = saved?.findings ?? [];
      changeWorkflows = saved?.changeWorkflows ?? {};
      get('visit-label').textContent = `Visit ${visit}${saved?.startedAt ? ' · Started ' + new Date(saved.startedAt).toLocaleDateString() : ''}`;
      const current = saved?.draft ?? saved;
      fixtureEvidence = current?.fixtureEvidence ?? {};
      dirty = Boolean(saved?.draft);
      access.value = current?.access ?? 'accessible';
      reason.value = current?.accessReason ?? '';
      showAccess();
      jump.replaceChildren(new Option('Choose from ' + checks.length + ' checks', ''),
        ...checks.map(check => new Option(check.id + ' · ' + check.criterion, check.id)));
      for (const check of checks) drawCheck(check, current?.results?.[check.id]);
      for (const check of template.checks.filter(item => next.exclusions?.[item.id])) {
        const excluded = document.createElement('p');
        excluded.textContent = `${check.id} · Excluded · ${next.exclusions[check.id]}`;
        rows.append(excluded);
      }
      for (const item of current?.inventory ?? []) addItem(item);
      syncExtraCounts();
      for (const item of current?.findings ?? []) addFinding(item.type, item);
      status.textContent = dirty ? 'Recovered your draft. Save inspection when ready.' : saved?.reviewedAt ? 'Reviewed inspection loaded from this device.' :
        saved?.savedAt ? 'Inspection loaded from this device.' : 'Start the checklist or add a finding.';
      fields.disabled = false;
      updateReturnButton();
    } catch {
      if (version === revision) status.textContent = 'Could not open local inspection storage. Close other demo tabs and reload.';
    }
  }

  function values(row) {
    return Object.fromEntries(Array.from(row.querySelectorAll('[name]'), input => [input.name, input.value.trim()]));
  }

  function snapshot() {
    const entries = Array.from(findings.children, row => ({
      createdAt: row.dataset.createdAt || undefined, planItem: row.dataset.planItem, type: row.dataset.type, id: row.dataset.findingId, carried: Boolean(row.dataset.carried),
      automatic: row.dataset.automatic === 'yes', originalVisit: Number(row.dataset.originalVisit), ...values(row), ...evidenceByRow.get(row).evidence,
    }));
    const results = Object.fromEntries(Array.from(rows.querySelectorAll('[data-id]'), row => {
      const result = values(row);
      const fixturePositions = Object.keys(result).filter(key => key.startsWith('position-'));
      if (fixturePositions.length) result.positions = Object.fromEntries(fixturePositions.map(key => [key.slice(9), result[key]]));
      return [row.dataset.id, result];
    }));
    return { fixtureEvidence, inventory: Array.from(inventory.children, row => ({ ...values(row), ...locations.get(row) })), findings: entries, results, access: access.value, accessReason: reason.value.trim() };
  }

  function collect(draft = snapshot(), closingCheck = '') {
    const entries = draft.findings;
    if (Object.keys(changeWorkflows).some(id => !entries.some(finding => finding.id === id))) {
      throw new Error('A removed request has a recorded workflow. Reopen the room to restore the request before saving.');
    }
    if (draft.inventory.some(item => !item.item || !item.count)) throw new Error('Enter a name and quantity for each extra inventory item.');
    if (access.value === 'inaccessible' && draft.inventory.length) throw new Error('Extra inventory requires access to the room.');
    for (const item of entries) {
      if (!item.description || !item.rationale || (ratings[item.type] && !item.rating)) {
        throw new Error(`Complete the ${names[item.type].toLowerCase()} description, follow-up details and any required rating.`);
      }
    }
    if (access.value === 'inaccessible' && !reason.value.trim()) throw new Error('Enter a reason for the revisit.');
    const results = Object.fromEntries(Array.from(rows.querySelectorAll('[data-id]'), row => [row.dataset.id, values(row)]));
    for (const check of checks) {
      let result = results[check.id];
      if (check.fixtures) {
        const positions = Object.fromEntries(check.fixtures.map(({ id }) => [id, result[`position-${id}`]]));
        const counts = fixtureResult(check.fixtures, positions);
        const extra = Number(result.extra);
        if (access.value === 'inaccessible' && (counts.present || extra)) throw new Error(`${check.id} cannot confirm fixtures in an inaccessible room.`);
        result = results[check.id] = { positions, state: counts.state, extra, quantity: String(counts.present + extra), reason: result.reason };
      }
      if (closingCheck === check.id && result.state !== 'pass') {
        throw new Error('Pass ' + check.id + ' before closing. Check every required position on the plan.');
      }
      if (result.state === 'untouched' && !check.fixtures && result.quantity) {
        throw new Error(`Choose a result for ${check.id} to include the observed quantity.`);
      }
      if (access.value === 'inaccessible' && result.state === 'pass') throw new Error(`${check.id} cannot pass in an inaccessible room.`);
      if (result.state === 'pass' && check.expected !== undefined && (result.quantity === '' || Number(result.quantity) < check.expected)) {
        throw new Error(`${check.id} needs at least ${check.expected} to pass.`);
      }
      if (result.state === 'pass' && check.method === 'record' && !result.evidence) {
        throw new Error(`${check.id} needs a commissioning evidence reference to pass.`);
      }
      const needsReason = result.state === 'fail' || (result.state === 'unknown' &&
        (!result.positions || Object.values(result.positions).includes('unknown')));
      if (needsReason && !result.reason) throw new Error(`Enter a reason for ${check.id}.`);
      if (result.state === 'fail' && check.expected !== undefined && result.quantity === '') {
        throw new Error(`Enter the observed quantity for ${check.id}, including zero if applicable.`);
      }
      if (result.state === 'fail' && !entries.some(item => item.type === 'defect' && item.checkId === check.id && item.repairStatus !== 'verified')) {
        throw new Error(`Add a defect linked to failed check ${check.id}.`);
      }
    }
    const now = new Date().toISOString();
    for (const finding of entries.filter(item => item.type === 'defect')) {
      const previous = previousFindings.find(item => item.id === finding.id);
      finding.initialNote = previous?.initialNote ?? previous?.notes ?? finding.notes;
      finding.noteHistory = [...(previous?.noteHistory ?? [])];
      if (previous && (previous.notes ?? '') !== finding.notes) {
        finding.noteHistory.push({ to: 'note', visit, at: now, reason: finding.notes || 'Note removed' });
      }
      if (finding.carried || finding.planItem) {
        finding.repairHistory = validateRepair(finding, previous, results, visit, now);
      }
    }
    return { fixtureEvidence: draft.fixtureEvidence, inventory: draft.inventory.map(item => ({ ...item, count: Number(item.count) })), results, findings: entries, access: access.value, accessReason: reason.value.trim(), savedAt: now };
  }

  form.addEventListener('input', event => {
    if (!room || event.target === jump || event.target.type === 'file') return;
    const row = event.target.closest('.check-row');
    if (row && (event.target.name === 'state' || event.target.name.startsWith('position-'))) {
      const check = checks.find(item => item.id === row.dataset.id);
      const result = values(row);
      const failed = check.fixtures
        ? fixtureResult(check.fixtures, Object.fromEntries(check.fixtures.map(({ id }) => [id, result[`position-${id}`]]))).state === 'fail'
        : result.state === 'fail';
      if (failed && ![...findings.children].some(finding => finding.dataset.type === 'defect' && finding.querySelector('[name=repairStatus]')?.value !== 'verified' &&
          finding.querySelector('[name=checkId]').value === check.id)) {
        addFinding('defect', { checkId: check.id, automatic: true });
      } else if (!failed) {
        // Undo only an untouched placeholder created by a failed check.
        for (const finding of findings.querySelectorAll('[data-automatic="yes"]')) {
          const editor = evidenceByRow.get(finding);
          if (finding.querySelector('[name=checkId]').value !== check.id ||
              editor.evidence.photos.length || editor.evidence.pins.length) continue;
          editor.releasePhotos();
          evidenceByRow.delete(finding);
          finding.remove();
        }
      }
    }
    markDirty();
  });
  access.addEventListener('change', showAccess);
  for (const type of Object.keys(names)) {
    get(`add-${type}`).addEventListener('click', () => {
      addFinding(type);
      markDirty();
      findings.lastElementChild.querySelector('textarea').focus();
    });
  }
  async function commitInspection(record, version) {
      saving = true;
      fields.disabled = true;
      status.textContent = 'Saving inspection…';
      await updateInspection(room, { ...record, draft: null }, visit);
      if (version !== revision) return;
      draftVersion++;
      draftPending = draftFailed = false;
      dirty = false;
      savedAt = record.savedAt;
      previousFindings = record.findings;
      document.dispatchEvent(new Event('inspection-saved'));
      status.textContent = record.findings.some(item => item.rating === 'S1' && item.repairStatus !== 'verified')
        ? 'Inspection saved. Critical defect recorded. Follow the site escalation process for immediate concerns.'
        : record.reviewedAt ? 'Inspection saved and marked reviewed.' : 'Inspection saved on this device.';
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!room || saving) return;
    const version = revision;
    try {
      const record = collect();
      if (event.submitter?.value === 'review') {
        if (record.access === 'inaccessible' || Object.values(record.results).some(result => result.state === 'untouched' || (result.positions && Object.values(result.positions).includes('')))) {
          throw new Error('Review requires an accessible room and a result for every applicable check.');
        }
        saving = true;
        fields.disabled = true;
        const existing = await readInspection(room);
        if (version !== revision) return;
        if (existing?.note?.text.trim() && !existing.note.confirmed) {
          status.textContent = 'Confirm the room note before marking the inspection reviewed.';
          return;
        }
        record.reviewedAt = new Date().toISOString();
      } else record.reviewedAt = null;
      await commitInspection(record, version);
    } catch (error) {
      if (version === revision) status.dataset.validation = 'error';
      if (version === revision) status.textContent = saving
        ? 'Could not save the inspection. Your edits are still here. Try again.'
        : error.message;
    } finally {
      if (version === revision) {
        saving = false;
        fields.disabled = false;
        updateReturnButton();
      }
    }
  });

  returnButton.addEventListener('click', async () => {
    if (returnButton.disabled || !window.confirm('Start a return visit? The current inspection will be archived and outstanding findings will carry forward.')) return;
    const version = revision;
    startingVisit = true;
    fields.disabled = true;
    updateReturnButton();
    try {
      await startReturnVisit(room, roomPhotoKey, visit, savedAt);
      if (version === revision) reopenRoom();
    } catch (error) {
      if (version === revision) {
        status.textContent = error.message || 'The return visit could not be started.';
        startingVisit = false;
        fields.disabled = false;
        updateReturnButton();
      }
    }
  });

  window.addEventListener('beforeunload', event => {
    if (!draftFailed && !draftPending) return;
    event.preventDefault();
    event.returnValue = '';
  });

  function canLeave() {
    return !saving && !startingVisit && (!draftFailed || window.confirm('The recovery draft could not be saved. Leave this room anyway?'));
  }

  return { selectRoom, planDefects, outstandingPins, repairInfo, saveRepair, openDefect, raiseDefect, requestItems, focusRequest, requestAnchor, createRequest, evidenceFor, setEvidence, placeItem, placedItems, canLeave, hasUnsavedChanges: () => dirty || saving };
}
