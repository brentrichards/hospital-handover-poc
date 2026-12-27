import { readInspection, updateInspection } from './room-photos.js?v=5';

const states = [['untouched', 'Untouched'], ['pass', 'Pass'], ['fail', 'Fail'], ['unknown', 'Unable to verify']];
const ratings = {
  defect: [['S1', 'S1 Critical'], ['S2', 'S2 Major'], ['S3', 'S3 Moderate'], ['S4', 'S4 Minor']],
  enhancement: [['P1', 'P1 Time-sensitive'], ['P2', 'P2 Strong operational benefit'], ['P3', 'P3 Optional']],
};
const names = { defect: 'Defect', enhancement: 'Enhancement', clarification: 'Clarification' };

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

export function setupInspection() {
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

  function markDirty() {
    dirty = true;
    status.textContent = 'Unsaved inspection changes.';
  }

  function addFinding(type, value = {}) {
    const row = document.createElement('div');
    row.className = 'finding-row';
    row.dataset.type = type;
    const heading = document.createElement('h5');
    heading.textContent = names[type];
    row.append(heading);
    field(row, 'Related check', 'checkId', value.checkId,
      [['', 'Room level'], ...checks.map(check => [check.id, `${check.id} · ${check.criterion}`])]);
    field(row, type === 'clarification' ? 'Question to resolve' : 'Observation', 'description', value.description, null, { multiline: true });
    if (ratings[type]) {
      field(row, type === 'defect' ? 'Defect severity' : 'Enhancement priority', 'rating', value.rating,
        [['', 'Choose a rating'], ...ratings[type]]);
    }
    field(row, type === 'enhancement' ? 'Requester role and expected benefit' : type === 'defect' ? 'Impact and severity rationale' : 'Next step and responsible role', 'rationale', value.rationale);
    field(row, 'Internal owner role (optional)', 'ownerRole', value.ownerRole);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = `Remove ${names[type].toLowerCase()}`;
    remove.addEventListener('click', () => { row.remove(); markDirty(); });
    row.append(remove);
    findings.append(row);
  }

  function showAccess() {
    get('access-reason-label').hidden = reason.hidden = access.value !== 'inaccessible';
  }

  function drawCheck(check, value = {}) {
    const row = document.createElement('div');
    row.className = 'check-row';
    row.dataset.id = check.id;
    field(row, `${check.id} · ${check.criterion}`, 'state', value.state ?? 'untouched', states);
    if (check.expected !== undefined) {
      field(row, `Observed quantity · expected ${check.expected}`, 'quantity', value.quantity, null, { numeric: true });
    }
    field(row, 'Discrepancy, or reason and next step if unable to verify', 'reason', value.reason);
    if (check.method === 'record') field(row, 'Evidence reference', 'evidence', value.evidence);
    rows.append(row);
  }

  async function selectRoom(next, template, baseline) {
    const version = ++revision;
    room = next ? `${baseline}:${next.id}` : undefined;
    dirty = false;
    saving = false;
    fields.disabled = true;
    rows.replaceChildren();
    findings.replaceChildren();
    if (!room) return;
    const key = room;
    checks = template.checks.filter(check => !next.exclusions?.[check.id]);
    status.textContent = 'Loading inspection…';
    try {
      const saved = await readInspection(key);
      if (version !== revision) return;
      access.value = saved?.access ?? 'accessible';
      reason.value = saved?.accessReason ?? '';
      showAccess();
      for (const check of checks) drawCheck(check, saved?.results?.[check.id]);
      for (const check of template.checks.filter(item => next.exclusions?.[item.id])) {
        const excluded = document.createElement('p');
        excluded.textContent = `${check.id} · Excluded · ${next.exclusions[check.id]}`;
        rows.append(excluded);
      }
      for (const item of saved?.findings ?? []) addFinding(item.type, item);
      status.textContent = saved?.reviewedAt ? 'Reviewed inspection loaded from this device.' :
        saved?.savedAt ? 'Inspection loaded from this device.' : 'Start the checklist or add a finding.';
      fields.disabled = false;
    } catch {
      if (version === revision) status.textContent = 'Could not open local inspection storage. Close other demo tabs and reload.';
    }
  }

  function values(row) {
    return Object.fromEntries(Array.from(row.querySelectorAll('[name]'), input => [input.name, input.value.trim()]));
  }

  function collect() {
    const entries = Array.from(findings.children, row => ({ type: row.dataset.type, ...values(row) }));
    for (const item of entries) {
      if (!item.description || !item.rationale || (ratings[item.type] && !item.rating)) {
        throw new Error(`Complete the ${names[item.type].toLowerCase()} description, follow-up details and any required rating.`);
      }
    }
    if (access.value === 'inaccessible' && !reason.value.trim()) throw new Error('Enter a reason for the revisit.');
    const results = Object.fromEntries(Array.from(rows.querySelectorAll('[data-id]'), row => [row.dataset.id, values(row)]));
    for (const check of checks) {
      const result = results[check.id];
      if (result.state === 'pass' && check.expected !== undefined && (result.quantity === '' || Number(result.quantity) !== check.expected)) {
        throw new Error(`${check.id} needs the expected quantity of ${check.expected} to pass.`);
      }
      if (result.state === 'pass' && check.method === 'record' && !result.evidence) {
        throw new Error(`${check.id} needs a commissioning evidence reference to pass.`);
      }
      if (['fail', 'unknown'].includes(result.state) && !result.reason) throw new Error(`Enter a reason for ${check.id}.`);
      if (result.state === 'fail' && check.expected !== undefined && result.quantity === '') {
        throw new Error(`Enter the observed quantity for ${check.id}, including zero if applicable.`);
      }
      if (result.state === 'fail' && !entries.some(item => item.type === 'defect' && item.checkId === check.id)) {
        throw new Error(`Add a defect linked to failed check ${check.id}.`);
      }
    }
    return { results, findings: entries, access: access.value, accessReason: reason.value.trim(), savedAt: new Date().toISOString() };
  }

  form.addEventListener('input', markDirty);
  access.addEventListener('change', showAccess);
  for (const type of Object.keys(names)) {
    get(`add-${type}`).addEventListener('click', () => {
      addFinding(type);
      markDirty();
      findings.lastElementChild.querySelector('textarea').focus();
    });
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!room || saving) return;
    const version = revision;
    try {
      const record = collect();
      if (event.submitter?.value === 'review') {
        if (record.access === 'inaccessible' || Object.values(record.results).some(result => result.state === 'untouched')) {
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
      saving = true;
      fields.disabled = true;
      status.textContent = 'Saving inspection…';
      await updateInspection(room, record);
      if (version !== revision) return;
      dirty = false;
      status.textContent = record.findings.some(item => item.rating === 'S1')
        ? 'Inspection saved. Critical defect recorded. Follow the site escalation process for immediate concerns.'
        : record.reviewedAt ? 'Inspection saved and marked reviewed.' : 'Inspection saved on this device.';
    } catch (error) {
      if (version === revision) status.textContent = saving
        ? 'Could not save the inspection. Your edits are still here. Try again.'
        : error.message;
    } finally {
      if (version === revision) {
        saving = false;
        fields.disabled = false;
      }
    }
  });

  window.addEventListener('beforeunload', event => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = '';
  });

  function canLeave() {
    return !dirty || window.confirm('Leave this room and discard unsaved checklist and finding changes?');
  }

  return { selectRoom, canLeave, hasUnsavedChanges: () => dirty || saving };
}
