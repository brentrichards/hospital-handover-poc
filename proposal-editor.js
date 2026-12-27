import { archiveChangeProposal, saveChangeProposal, saveProposalAction } from './room-photos.js?v=26';
import { changeActions, changeDate, changeStatus, changeType, costLabel } from './change-workflow.js?v=25';
import { estimateFor, indexProposals, isProposalAction, proposalActionLabel, summariseChanges } from './change-metrics.js?v=26';

function add(parent, tag, value) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  parent.append(node);
  return node;
}

function control(parent, label, tag, id) {
  const wrapper = add(parent, 'label', label);
  const input = add(wrapper, tag);
  input.id = id;
  return input;
}

function openDialog(title) {
  if (document.getElementById('proposal-dialog')) return;
  const dialog = add(document.body, 'dialog');
  dialog.id = 'proposal-dialog';
  dialog.className = 'proposal-dialog';
  dialog.setAttribute('aria-labelledby', 'proposal-dialog-title');
  const header = add(dialog, 'header');
  add(header, 'h3', title).id = 'proposal-dialog-title';
  const close = add(header, 'button', 'Close');
  close.type = 'button';
  close.onclick = () => dialog.close();
  close.autofocus = true;
  const content = add(dialog, 'section');
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
  return { dialog, close, content };
}

function submit(form, view, error, save, onSaved) {
  let busy = false;
  return async event => {
    event?.preventDefault();
    if (busy) return;
    busy = true;
    error.textContent = '';
    view.close.disabled = true;
    view.dialog.oncancel = event => event.preventDefault();
    const controls = [...form.elements].filter(input => !input.disabled);
    for (const input of controls) input.disabled = true;
    try {
      const result = await save();
      view.dialog.close();
      onSaved(result);
    } catch (err) {
      error.textContent = err.message || 'Could not save. Try again.';
    } finally {
      for (const input of controls) input.disabled = false;
      view.close.disabled = false;
      view.dialog.oncancel = null;
      busy = false;
    }
  };
}

export function editProposal(baseline, entries, proposals, onSaved, proposal, suggestion = []) {
  const view = openDialog(proposal ? 'Edit proposal' : 'Create proposal');
  if (!view) return;
  const form = add(view.content, 'form');
  const title = control(form, 'Proposal name', 'input', 'proposal-title');
  title.required = true;
  title.maxLength = 120;
  title.value = proposal?.title ?? suggestion[0]?.item.description?.slice(0, 120) ?? '';
  const note = control(form, 'Proposal notes (optional)', 'textarea', 'proposal-note');
  note.value = proposal?.notes ?? '';
  note.maxLength = 2000;
  note.rows = 2;
  const search = control(form, 'Find requests by room, description or trade', 'input', 'proposal-search');
  search.type = 'search';
  const summary = add(form, 'p');
  summary.setAttribute('role', 'status');
  const picker = add(form, 'div');
  picker.className = 'proposal-picker';
  picker.setAttribute('aria-label', 'Requests to include');
  const selected = new Set(proposal?.members ?? suggestion.map(entry => entry.key));
  const assigned = indexProposals(proposals);
  const candidates = entries.filter(entry => entry.current && entry.item.id &&
    (!assigned.has(entry.key) || assigned.get(entry.key).id === proposal?.id));
  const availableKeys = new Set(candidates.map(entry => entry.key));
  const missing = [...selected].filter(key => !availableKeys.has(key));
  for (const key of missing) selected.delete(key);
  if (missing.length) add(form, 'p', 'Some previously linked requests are no longer available. Check the selection before saving.');
  const number = () => {
    const chosen = candidates.filter(entry => selected.has(entry.key));
    const { rooms } = summariseChanges(chosen);
    summary.textContent = chosen.length + ' selected across ' + rooms + ' rooms. Choose at least two rooms.';
  };
  function draw() {
    picker.replaceChildren();
    const query = search.value.trim().toLowerCase();
    for (const entry of candidates) {
      const { room, item, key } = entry;
      if (![room.number, room.name, item.description, item.trade, changeType(item)].join(' ').toLowerCase().includes(query)) continue;
      const label = add(picker, 'label');
      const input = add(label, 'input');
      input.type = 'checkbox';
      input.value = key;
      input.checked = selected.has(key);
      input.onchange = () => {
        if (input.checked) selected.add(key);
        else selected.delete(key);
        number();
      };
      const text = add(label, 'span');
      add(text, 'strong', room.number + ' · ' + item.description);
      add(text, 'small', [changeType(item), changeStatus(item), costLabel(estimateFor(item))].join(' · '));
    }
    if (!picker.children.length) add(picker, 'p', 'No saved, available requests match this search.');
    number();
  }
  search.addEventListener('input', draw);
  draw();
  const error = add(form, 'p');
  error.className = 'change-error';
  error.setAttribute('role', 'alert');
  const buttons = add(form, 'div');
  buttons.className = 'actions';
  add(buttons, 'button', 'Save proposal').type = 'submit';
  form.onsubmit = submit(form, view, error, () =>
    saveChangeProposal(baseline, { title: title.value, notes: note.value, members: [...selected] }, proposal), onSaved);
  if (proposal) {
    const archive = add(buttons, 'button', 'Archive proposal');
    archive.type = 'button';
    archive.onclick = () => {
      const archiveAction = submit(form, view, error, () => archiveChangeProposal(baseline, proposal), onSaved);
      archiveAction();
    };
    add(form, 'small', 'Archiving releases the requests for another proposal and retains the proposal history.');
  }
}

export function manageProposal(baseline, proposal, entries, onSaved) {
  const view = openDialog(proposal.title);
  if (!view) return;
  const active = entries.filter(entry => entry.current && entry.item.id);
  const total = summariseChanges(entries);
  add(view.content, 'p', [total.requests + ' requests across ' + total.rooms + ' rooms',
    'Estimated AUD ' + costLabel(total.estimatesRecorded ? total.estimated : null),
    'Approved AUD ' + costLabel(total.approvalsRecorded ? total.approved : null)].join(' · '));
  const list = add(view.content, 'ul');
  for (const { room, item } of entries) add(list, 'li', [room.number, item.description, changeStatus(item), costLabel(estimateFor(item))].join(' · '));
  if (active.length !== proposal.members.length) {
    add(view.content, 'p', 'Some linked requests are unavailable in the current visits. Edit the proposal membership before recording a group action.');
    return;
  }
  const options = changeActions(active[0]?.item ?? {}).filter(option => isProposalAction(option.id) &&
    active.every(entry => changeActions(entry.item).some(action => action.id === option.id)));
  if (!options.length) {
    add(view.content, 'p', 'There is no assessment or approval action available to every request. Use the request register to manage the rooms individually.');
    return;
  }
  const form = add(view.content, 'form');
  const action = control(form, 'Action for all linked requests', 'select', 'proposal-action');
  for (const option of options) action.add(new Option(proposalActionLabel(option.id), option.id));
  if (action.value === 'submit' && active.some(entry => estimateFor(entry.item) === null) && options.some(option => option.id === 'estimate')) action.value = 'estimate';
  const amount = control(form, 'Estimate per request (AUD)', 'input', 'proposal-unit-estimate');
  amount.type = 'number';
  amount.min = '0';
  amount.step = '0.01';
  const funding = control(form, 'Funding source (optional)', 'input', 'proposal-funding');
  funding.maxLength = 200;
  const actor = control(form, 'Recorded by', 'input', 'proposal-actor');
  actor.required = true;
  actor.maxLength = 120;
  const role = control(form, 'Decision authority or role', 'input', 'proposal-role');
  role.maxLength = 120;
  const note = control(form, 'Decision note or estimate basis', 'textarea', 'proposal-decision-note');
  note.required = true;
  note.rows = 3;
  note.maxLength = 2000;
  const error = add(form, 'p');
  error.className = 'change-error';
  error.setAttribute('role', 'alert');
  add(form, 'button', 'Save group action').type = 'submit';
  function updateFields() {
    const estimating = action.value === 'estimate';
    amount.parentElement.hidden = funding.parentElement.hidden = !estimating;
    amount.required = estimating;
    role.required = Boolean(options.find(option => option.id === action.value)?.role);
  }
  action.onchange = updateFields;
  updateFields();
  const revisions = new Map(active.map(entry => [entry.key, entry.revision]));
  form.onsubmit = submit(form, view, error, () => saveProposalAction(baseline, proposal, revisions, action.value, {
    actor: actor.value, role: role.value, note: note.value, amount: amount.value, funding: funding.value,
  }), onSaved);
}

export function renderProposalHistory(parent, proposal, roomNumber) {
  const events = proposal.events ?? [];
  if (!events.length) return;
  const history = add(parent, 'details');
  history.className = 'proposal-history';
  add(history, 'summary', 'Group decisions (' + events.length + ')');
  const list = add(history, 'ol');
  list.className = 'change-timeline';
  for (const event of events) {
    const entry = add(list, 'li');
    add(entry, 'strong', [proposalActionLabel(event.action), event.cents !== null ? 'AUD ' + costLabel(event.cents) : ''].filter(Boolean).join(' · '));
    add(entry, 'small', [event.actor, event.role, changeDate(event.at)].filter(Boolean).join(' · '));
    add(entry, 'p', event.note);
    add(entry, 'small', 'Included ' + [...new Set(event.decisions.map(decision => roomNumber(decision.roomId)))].join(', '));
  }
}
