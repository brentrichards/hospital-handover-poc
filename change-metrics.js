import { changeState, isChangeRequest } from './change-workflow.js?v=25';

export const requestKey = (roomId, id) => JSON.stringify([roomId, id]);
export const inspectionKey = (baseline, roomId) => baseline + ':' + roomId;

export function requestsForRoom(room, record) {
  const current = record?.inspection ?? {};
  const latest = new Map();
  for (const visit of [...(current.history ?? []), current]) {
    for (const [position, item] of (visit.findings ?? []).entries()) {
      if (!isChangeRequest(item)) continue;
      const key = requestKey(room.id, item.id ?? 'legacy-' + (visit.visit ?? 1) + '-' + position);
      const workflow = visit.changeWorkflows?.[item.id];
      const revision = { visit: visit.visit ?? 1, savedAt: visit.savedAt, eventCount: workflow?.events.length ?? 0 };
      latest.set(key, { room, key, revision, current: visit === current, item: { ...item, workflow } });
    }
  }
  return [...latest.values()];
}

export function estimateFor(item) {
  return item.workflow?.estimate?.cents ?? null;
}

export function approvedCostFor(item) {
  const state = changeState(item);
  return ['approved', 'in-progress', 'completed', 'verified'].includes(state)
    ? item.workflow?.proposal?.estimate?.cents ?? null : null;
}

export function summariseChanges(entries) {
  const result = {
    requests: entries.length, rooms: new Set(entries.map(entry => entry.room.id)).size,
    estimated: 0, estimatesRecorded: 0, approved: 0, approvalsRecorded: 0, tracked: 0,
    completed: 0, awaitingVerification: 0, verified: 0, awaitingApproval: 0, inProgress: 0,
  };
  for (const { item } of entries) {
    const estimate = estimateFor(item);
    const approved = approvedCostFor(item);
    if (Number.isSafeInteger(estimate)) {
      result.estimated += estimate;
      result.estimatesRecorded++;
    }
    if (Number.isSafeInteger(approved)) {
      result.approved += approved;
      result.approvalsRecorded++;
    }
    const state = changeState(item);
    if (state !== 'declined' && state !== 'closed') result.tracked++;
    if (state === 'completed' || state === 'verified') result.completed++;
    if (state === 'completed') result.awaitingVerification++;
    if (state === 'verified') result.verified++;
    if (state === 'submitted') result.awaitingApproval++;
    if (state === 'in-progress') result.inProgress++;
  }
  return result;
}

export function changesByRoom(entries) {
  const rooms = new Map();
  for (const entry of entries) {
    if (!rooms.has(entry.room.id)) rooms.set(entry.room.id, []);
    rooms.get(entry.room.id).push(entry);
  }
  return [...rooms.values()].map(items => ({ room: items[0].room, ...summariseChanges(items) }));
}

export function indexProposals(proposals) {
  return new Map(proposals.filter(proposal => !proposal.archived).flatMap(proposal => proposal.members.map(key => [key, proposal])));
}

export function suggestProposals(entries, proposals) {
  const assigned = indexProposals(proposals);
  const matches = new Map();
  for (const entry of entries) {
    if (!entry.current || !entry.item.id || assigned.has(entry.key)) continue;
    const text = entry.item.description?.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!text) continue;
    const key = entry.item.type + ':' + text;
    if (!matches.has(key)) matches.set(key, []);
    matches.get(key).push(entry);
  }
  return [...matches.values()].filter(group => new Set(group.map(entry => entry.room.id)).size > 1);
}

const proposalActions = new Map([
  ['assess', 'Start assessment'],
  ['estimate', 'Set estimate per request'],
  ['submit', 'Submit for approval'],
  ['approve', 'Approve proposal'],
  ['revise', 'Return for reassessment'],
  ['defer', 'Defer proposal'],
  ['decline', 'Decline proposal'],
  ['resume', 'Resume assessment'],
]);

export const isProposalAction = id => proposalActions.has(id);
export const proposalActionLabel = id => proposalActions.get(id);

export function downloadCsv(rows, filename) {
  const csv = rows.map(row => row.map(value => {
    let text = String(value ?? '');
    if (/^[\s\x00-\x1f]*[=+@\-\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
