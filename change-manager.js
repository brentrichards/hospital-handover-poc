import { changeActions, changeDate, changeEventLabel, changePhotoLabel, changeState, changeStatus, changeType, costLabel } from './change-workflow.js?v=25';
import { readInspection, saveChangeAction } from './room-photos.js?v=26';
import { compress } from './finding-evidence.js?v=25';

function add(parent, tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function button(parent, text, action) {
  const node = add(parent, 'button', text);
  node.type = 'button';
  node.onclick = action;
  return node;
}

export function renderChangeHistory(parent, item) {
  const timeline = add(parent, 'ol');
  timeline.className = 'change-timeline';
  if (item.createdAt) {
    const created = add(timeline, 'li');
    add(created, 'strong', 'Request recorded');
    add(created, 'small', ['Visit ' + (item.originalVisit ?? 1), changeDate(item.createdAt), item.requesterRole].filter(Boolean).join(' · '));
  }
  for (const event of item.workflow?.events ?? []) {
    const entry = add(timeline, 'li');
    add(entry, 'strong', changeEventLabel(event));
    add(entry, 'small', [event.actor, event.role, changeDate(event.at), 'Visit ' + event.visit].filter(Boolean).join(' · '));
    if (event.group) add(entry, 'small', 'Group decision · ' + event.group.title);
    add(entry, 'p', event.note);
    if (event.estimate) {
      add(entry, 'p', ['AUD ' + costLabel(event.estimate.cents), event.estimate.funding].filter(Boolean).join(' · '));
    }
    if (event.proposal) {
      add(entry, 'p', [event.proposal.description, 'AUD ' + costLabel(event.proposal.estimate.cents)].join(' · '));
      if (event.proposal.location) add(entry, 'p', event.proposal.location);
      for (const pin of event.proposal.pins ?? []) {
        const label = pin.role === 'proposed' ? 'Proposed location' : 'Plan location';
        add(entry, 'small', [label, pin.drawing, 'rev ' + pin.revision, pin.x + '% across', pin.y + '% down'].join(' · '));
      }
    }
  }
  if (!timeline.children.length) add(parent, 'p', 'No recorded decisions yet.');
}

export function changeBadge(parent, item) {
  const badge = add(parent, 'span', changeStatus(item));
  badge.className = 'change-state';
  badge.dataset.state = changeState(item);
  return badge;
}

export function renderChangePhoto(parent, photo, urls) {
  if (!(photo.blob instanceof Blob)) return;
  const figure = add(parent, 'figure');
  const image = add(figure, 'img');
  image.alt = photo.caption || changePhotoLabel(photo);
  image.src = URL.createObjectURL(photo.blob);
  urls.push(image.src);
  add(figure, 'figcaption', [changePhotoLabel(photo), 'Visit ' + (photo.visit ?? 1), changeDate(photo.capturedAt), photo.caption].filter(Boolean).join(' · '));
}

function control(parent, title, tag, id) {
  const label = add(parent, 'label', title);
  const field = add(label, tag);
  field.id = id;
  return { label, field };
}

export function openChangeManager(key, id) {
  if (document.getElementById('change-manager')) return;
  const dialog = add(document.body, 'dialog');
  dialog.id = 'change-manager';
  dialog.setAttribute('aria-labelledby', 'change-manager-title');
  const header = add(dialog, 'header');
  add(header, 'h2', 'Manage request').id = 'change-manager-title';
  const close = button(header, 'Close', () => dialog.close());
  close.autofocus = true;
  const content = add(dialog, 'section');
  const urls = [];
  let busy = false;
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => {
    for (const url of urls) URL.revokeObjectURL(url);
    dialog.remove();
  };
  dialog.showModal();
  add(content, 'p', 'Loading the saved request…').setAttribute('role', 'status');

  function render(item, expected, confirmation = '') {
    while (urls.length) URL.revokeObjectURL(urls.pop());
    content.replaceChildren();
    if (confirmation) add(content, 'p', confirmation).setAttribute('role', 'status');
    const overview = add(content, 'div');
    overview.className = 'change-overview';
    changeBadge(overview, item);
    add(overview, 'h3', item.description);
    add(overview, 'p', [changeType(item), item.rating, item.location].filter(Boolean).join(' · '));
    if (item.rationale) add(overview, 'p', item.rationale);
    if (item.notes) add(overview, 'p', item.notes);
    const workflow = item.workflow ?? {};
    add(overview, 'strong', workflow.estimate ? 'Estimate · AUD ' + costLabel(workflow.estimate.cents) : 'No estimate recorded');
    if (workflow.estimate?.funding) add(overview, 'p', 'Funding · ' + workflow.estimate.funding);
    if (workflow.proposal) {
      const submitted = changeState(item) === 'submitted';
      add(overview, 'h4', submitted ? 'Scope submitted for approval' : 'Approved scope');
      add(overview, 'p', workflow.proposal.description);
      if (workflow.proposal.location) add(overview, 'p', workflow.proposal.location);
      for (const pin of workflow.proposal.pins ?? []) {
        if (pin.role === 'proposed') add(overview, 'p', 'Proposed location · ' + pin.x + '% across, ' + pin.y + '% down');
      }
      add(overview, 'p', (submitted ? 'Submitted estimate · AUD ' : 'Approved estimate · AUD ') + costLabel(workflow.proposal.estimate.cents));
    }

    const options = expected ? changeActions(item) : [];
    if (options.length) createActionForm(item, expected, options);
    const history = add(content, 'details');
    history.open = !options.length;
    add(history, 'summary', 'Decision history' + (workflow.events?.length ? ' (' + workflow.events.length + ')' : ''));
    renderChangeHistory(history, item);
    const photos = [...(item.photos ?? []), ...(workflow.photos ?? [])];
    if (photos.length) {
      const evidence = add(content, 'details');
      evidence.open = changeState(item) === 'completed' || changeState(item) === 'verified';
      add(evidence, 'summary', 'Photos (' + photos.length + ')');
      const gallery = add(evidence, 'div');
      gallery.className = 'change-photos';
      for (const photo of photos) renderChangePhoto(gallery, photo, urls);
    }
  }

  function createActionForm(item, expected, options) {
    const form = add(content, 'form');
    form.id = 'change-action-form';
    const { field: selection } = control(form, 'Action', 'select', 'change-action');
    for (const option of options) selection.add(new Option(option.label, option.id));
    if (selection.value === 'submit' && !item.workflow?.estimate) selection.value = 'estimate';

    const { label: amountLabel, field: amount } = control(form, 'Estimate in AUD', 'input', 'change-amount');
    amount.type = 'number';
    amount.inputMode = 'decimal';
    amount.min = '0';
    amount.step = '0.01';
    if (item.workflow?.estimate) amount.value = (item.workflow.estimate.cents / 100).toFixed(2);
    const { label: fundingLabel, field: funding } = control(form, 'Funding source (optional)', 'input', 'change-funding');
    funding.value = item.workflow?.estimate?.funding ?? '';
    funding.maxLength = 200;
    const { field: actor } = control(form, 'Recorded by', 'input', 'change-actor');
    actor.required = true;
    actor.maxLength = 120;
    const { label: roleLabel, field: role } = control(form, 'Role or authority', 'input', 'change-role');
    role.maxLength = 120;
    const { label: noteLabel, field: note } = control(form, 'Note', 'textarea', 'change-action-note');
    note.rows = 3;
    note.required = true;
    note.maxLength = 2000;

    const evidence = add(form, 'div');
    const evidenceActions = add(evidence, 'div');
    evidenceActions.className = 'actions';
    const file = add(evidence, 'input');
    const camera = add(evidence, 'input');
    for (const input of [file, camera]) {
      input.type = 'file';
      input.accept = 'image/*';
      input.hidden = true;
    }
    file.id = 'change-action-photo';
    camera.setAttribute('capture', 'environment');
    button(evidenceActions, 'Take photo', () => camera.click());
    button(evidenceActions, 'Choose photo', () => file.click());
    const preview = add(evidence, 'img');
    preview.alt = 'Work photo preview';
    preview.hidden = true;
    let photo;
    let previewUrl;
    function clearPhoto() {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      preview.hidden = remove.hidden = true;
      preview.removeAttribute('src');
      previewUrl = photo = undefined;
    }
    const remove = button(evidenceActions, 'Remove photo', clearPhoto);
    remove.hidden = true;
    const feedback = add(form, 'p');
    feedback.className = 'change-error';
    feedback.setAttribute('role', 'alert');
    const submit = add(form, 'button', 'Save action');
    submit.type = 'submit';

    function lock(value) {
      busy = value;
      close.disabled = value;
      for (const input of form.elements) input.disabled = value;
    }
    function showAction() {
      const action = options.find(option => option.id === selection.value);
      const estimating = action.id === 'estimate';
      amountLabel.hidden = fundingLabel.hidden = !estimating;
      amount.required = estimating;
      role.required = Boolean(action.role);
      roleLabel.firstChild.textContent = action.role ? 'Decision authority or role' : 'Role (optional)';
      noteLabel.firstChild.textContent = action.note;
      evidence.hidden = !action.photo;
      clearPhoto();
      feedback.textContent = '';
    }
    selection.onchange = showAction;
    showAction();
    for (const input of [file, camera]) input.onchange = async () => {
      const [image] = input.files;
      input.value = '';
      if (!image || busy) return;
      lock(true);
      feedback.textContent = '';
      try {
        const resized = await compress(image);
        clearPhoto();
        photo = resized;
        previewUrl = URL.createObjectURL(photo);
        urls.push(previewUrl);
        preview.src = previewUrl;
        preview.hidden = remove.hidden = false;
      } catch {
        feedback.textContent = 'Could not open this photo. Try a smaller JPEG or PNG.';
      } finally { lock(false); }
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      const details = { actor: actor.value, role: role.value, note: note.value, amount: amount.value, funding: funding.value, photo };
      const action = selection.value;
      lock(true);
      feedback.textContent = '';
      try {
        const updated = await saveChangeAction(key, id, expected, action, details);
        document.dispatchEvent(new CustomEvent('change-workflow-saved', { detail: { key, item: updated } }));
        render(updated, { ...expected, eventCount: updated.workflow.events.length }, 'Action saved · ' + changeStatus(updated));
        dialog.scrollTop = 0;
        close.focus();
      } catch (error) {
        feedback.textContent = error.message || 'Could not save the action. Try again.';
      } finally { lock(false); }
    };
  }

  void readInspection(key).then(inspection => {
    if (!dialog.open) return;
    const item = inspection?.findings?.find(finding => finding.id === id);
    if (item) {
      const workflow = inspection.changeWorkflows?.[id];
      render({ ...item, workflow }, { visit: inspection.visit ?? 1, savedAt: inspection.savedAt, eventCount: workflow?.events.length ?? 0 });
      return;
    }
    const archived = [...(inspection?.history ?? [])].reverse().find(visit => visit.findings?.some(finding => finding.id === id));
    if (archived) {
      const original = archived.findings.find(finding => finding.id === id);
      render({ ...original, workflow: archived.changeWorkflows?.[id] }, null, 'Saved in visit ' + archived.visit);
      return;
    }
    content.textContent = 'Save this request in the room inspection before managing it.';
  }).catch(() => {
    if (dialog.open) content.textContent = 'The request could not be opened. Close this window and try again.';
  });
}
