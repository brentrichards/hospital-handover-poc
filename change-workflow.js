export const changeStates = {
  open: 'Requested',
  assessing: 'Under assessment',
  submitted: 'Awaiting approval',
  approved: 'Approved',
  'in-progress': 'In progress',
  completed: 'Awaiting verification',
  verified: 'Verified complete',
  deferred: 'Deferred',
  declined: 'Declined',
  closed: 'Closed in earlier inspection',
};

export const isChangeRequest = item => item?.type === 'alteration' || item?.type === 'enhancement';
export const changeType = item => item.type === 'alteration' ? 'Alteration' : 'Enhancement';
export const changeState = item => item.workflow?.status ?? item.followStatus ?? 'open';
export const changeStatus = item => changeStates[changeState(item)] ?? changeStates.open;

const currency = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const date = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Australia/Brisbane' });
export const costLabel = cents => Number.isSafeInteger(cents) ? currency.format(cents / 100) : 'No estimate';
export const changeDate = value => value ? date.format(new Date(value)) : '';

const actions = {
  estimate: { label: 'Record cost estimate', note: 'Estimate basis or assumptions' },
  assess: { label: 'Start assessment', to: 'assessing', note: 'Assessment note' },
  submit: { label: 'Submit for approval', to: 'submitted', note: 'Recommendation for the approver' },
  approve: { label: 'Approve request', to: 'approved', note: 'Decision and any conditions', role: true },
  revise: { label: 'Return for reassessment', to: 'assessing', note: 'What needs to change?' },
  defer: { label: 'Defer request', to: 'deferred', note: 'Reason for deferral' },
  decline: { label: 'Decline request', to: 'declined', note: 'Reason for declining', role: true },
  resume: { label: 'Resume assessment', to: 'assessing', note: 'Reason for resuming' },
  start: { label: 'Start work', to: 'in-progress', note: 'Work or contractor details' },
  complete: { label: 'Record work complete', to: 'completed', note: 'Work completed and details to check', photo: 'completion' },
  verify: { label: 'Verify completion', to: 'verified', note: 'What was checked and how did it meet the approved scope?', photo: 'verification' },
  rework: { label: 'Return for rework', to: 'in-progress', note: 'What still needs to be done?', photo: 'verification' },
};

const available = {
  open: ['assess', 'estimate', 'defer'],
  assessing: ['submit', 'estimate', 'defer', 'decline'],
  submitted: ['approve', 'revise', 'defer', 'decline'],
  approved: ['start', 'revise'],
  'in-progress': ['complete'],
  completed: ['verify', 'rework'],
  deferred: ['resume'],
  declined: ['resume'],
  verified: [],
  closed: [],
};

const eventLabels = {
  estimate: 'Cost estimate recorded', assess: 'Assessment started', submit: 'Submitted for approval',
  approve: 'Approved', revise: 'Returned for reassessment', defer: 'Deferred', decline: 'Declined',
  resume: 'Assessment resumed', start: 'Work started', complete: 'Work completion reported',
  verify: 'Completion verified', rework: 'Returned for rework',
};
export const changeEventLabel = event => eventLabels[event.action] ?? changeStates[event.to];
export const changePhotoLabel = photo => (
  { completion: 'Completion photo', verification: 'Verification photo', after: 'After repair', before: 'Before repair' }
)[photo.phase] ?? 'Request evidence';

export function changeActions(item) {
  return (available[changeState(item)] ?? []).map(id => ({ id, ...actions[id] }));
}

function amountInCents(amount) {
  const value = String(amount ?? '').trim();
  const parts = /^(\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!value || !parts || (!parts[1] && !parts[2])) throw new Error('Enter a non-negative estimate in AUD, using up to two decimal places.');
  const cents = Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new Error('Enter a smaller estimate.');
  return cents;
}

function proposalFor(item, estimate) {
  return {
    description: item.description,
    benefit: item.rationale,
    location: item.location,
    pins: (item.pins ?? []).map(pin => ({ ...pin })),
    estimate: { ...estimate },
  };
}

export function applyChangeAction(item, id, details, visit, at) {
  const action = changeActions(item).find(option => option.id === id);
  if (!action) throw new Error('This action is unavailable at the current stage. Reopen the request to see its latest status.');
  const actor = details.actor.trim();
  const role = details.role.trim();
  const note = details.note.trim();
  if (!actor || !note || (action.role && !role)) throw new Error('Enter the name, any required role, and a note for this action.');

  const workflow = item.workflow ?? {};
  const from = changeState(item);
  const to = action.to ?? from;
  let estimate = workflow.estimate ?? null;
  let proposal = workflow.proposal ?? null;
  const event = { action: id, from, to, actor, role, note, at, visit };
  if (id === 'estimate') {
    estimate = { cents: amountInCents(details.amount), funding: details.funding.trim(), basis: note };
    event.estimate = estimate;
  }
  if (id === 'submit') {
    if (!estimate) throw new Error('Record a cost estimate first. Enter zero for a request with no expected cost.');
    proposal = proposalFor(item, estimate);
    event.proposal = proposal;
  }
  if (id === 'approve') {
    if (!proposal) throw new Error('Return the request for assessment and submit a proposal before approval.');
    event.proposal = proposal;
  }
  if (['assessing', 'deferred', 'declined'].includes(to)) proposal = null;

  const photos = [...(workflow.photos ?? [])];
  if (details.photo && action.photo) {
    if (photos.filter(photo => photo.visit === visit).length >= 3) {
      throw new Error('This request already has three work or verification photos for this visit.');
    }
    const photo = { id: crypto.randomUUID(), phase: action.photo, blob: details.photo, capturedAt: at, visit };
    photos.push(photo);
    event.photoId = photo.id;
  }
  return { status: to, estimate, proposal, photos, events: [...(workflow.events ?? []), event] };
}
