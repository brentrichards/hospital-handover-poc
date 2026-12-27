import { changeDate, costLabel } from './change-workflow.js?v=25';
import { changesByRoom, downloadCsv, indexProposals, suggestProposals, summariseChanges } from './change-metrics.js?v=26';
import { editProposal, manageProposal, renderProposalHistory } from './proposal-editor.js?v=26';

const summaryCost = (total, count) => count ? costLabel(total) : '—';
const csvCost = (total, count) => count ? (total / 100).toFixed(2) : '';

function add(parent, tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

function button(parent, label, action, className = '') {
  const node = add(parent, 'button', label);
  node.type = 'button';
  node.className = className;
  node.onclick = action;
  return node;
}

export function setSelectOptions(select, options) {
  const selected = select.value;
  select.replaceChildren(select.options[0], ...options.map(([value, label]) => new Option(label, value)));
  if ([...select.options].some(option => option.value === selected)) select.value = selected;
}

export function setupChangeManagement(schedule, onSaved, showRequests) {
  const get = id => document.getElementById(id);
  const area = get('management-area');
  const group = get('management-proposal');
  const roomNumbers = new Map(schedule.rooms.map(room => [room.id, room.number]));
  let entries = [];
  let proposals = [];
  let report = { rooms: [], proposals: [] };

  function membersOf(proposal) {
    const keys = new Set(proposal.members);
    return entries.filter(entry => keys.has(entry.key));
  }

  function render() {
    const membership = indexProposals(proposals);
    const selectedProposal = proposals.find(proposal => proposal.id === group.value);
    const filtered = entries.filter(entry => (!area.value || entry.room.area === area.value) &&
      (!group.value || membership.get(entry.key)?.id === group.value));
    const total = summariseChanges(filtered);
    const rooms = changesByRoom(filtered);
    report = { rooms, proposals: [] };
    const tags = [schedule.baseline, area.value || 'All areas', selectedProposal?.title || 'All proposals and ungrouped requests'];
    get('management-scope').textContent = tags.join(' · ') + ' · ' + changeDate(new Date().toISOString());
    const cards = get('management-summary');
    cards.replaceChildren();
    const roomCount = rooms.filter(room => room.tracked > 0);
    const verifiedRooms = roomCount.filter(room => room.verified === room.tracked).length;
    const stats = [
      ['Requests', total.requests, total.rooms + ' rooms with requests'],
      ['Estimated cost (AUD)', summaryCost(total.estimated, total.estimatesRecorded),
        total.estimatesRecorded + ' of ' + total.requests + ' requests estimated'],
      ['Approved cost (AUD)', summaryCost(total.approved, total.approvalsRecorded),
        total.approvalsRecorded + ' requests with authorised estimates'],
      ['Verified rooms', verifiedRooms + ' / ' + roomCount.length, total.verified + ' of ' + total.tracked + ' tracked requests verified'],
    ];
    for (const [label, value, detail] of stats) {
      const card = add(cards, 'div');
      card.className = 'management-stat';
      add(card, 'h4', label);
      add(card, 'strong', value);
      add(card, 'small', detail);
    }
    drawRooms(rooms);
    drawProposals(filtered, selectedProposal);
  }

  function drawRooms(rooms) {
    const region = get('management-rooms');
    region.replaceChildren();
    if (!rooms.length) {
      add(region, 'p', 'No saved requests match this scope.');
      return;
    }
    const table = add(region, 'table');
    table.className = 'management-table';
    table.setAttribute('aria-label', 'Completion and costs by room');
    const header = add(add(table, 'thead'), 'tr');
    for (const label of ['Room', 'Requests', 'Estimated (AUD)', 'Approved (AUD)', 'Work completed', 'Awaiting verification', 'Verified']) {
      add(header, 'th', label).scope = 'col';
    }
    const body = add(table, 'tbody');
    function metric(row, label, value) {
      const cell = add(row, 'td', value);
      cell.dataset.label = label;
      return cell;
    }
    for (const entry of rooms) {
      const row = add(body, 'tr');
      const room = add(row, 'th');
      room.scope = 'row';
      button(room, entry.room.number, () => showRequests({ area: area.value, group: group.value, room: entry.room.id }), 'management-room-link');
      add(room, 'small', entry.room.name + ' · ' + entry.room.area);
      metric(row, 'Requests', entry.requests);
      const estimate = metric(row, 'Estimated (AUD)', summaryCost(entry.estimated, entry.estimatesRecorded));
      if (entry.estimatesRecorded < entry.requests) add(estimate, 'small', (entry.requests - entry.estimatesRecorded) + ' without estimate');
      metric(row, 'Approved (AUD)', summaryCost(entry.approved, entry.approvalsRecorded));
      metric(row, 'Work completed', entry.completed);
      metric(row, 'Awaiting verification', entry.awaitingVerification);
      const verified = metric(row, 'Verified', entry.verified + ' / ' + entry.tracked);
      if (entry.tracked) {
        const progress = add(verified, 'progress');
        progress.value = entry.verified;
        progress.max = entry.tracked;
        progress.setAttribute('aria-label', entry.room.number + ' requests verified');
      }
    }
  }

  function drawProposals(filtered, selectedProposal) {
    const list = get('proposal-list');
    const suggestions = get('proposal-suggestions');
    list.replaceChildren();
    suggestions.replaceChildren();
    const included = new Set(filtered.map(entry => entry.key));
    const shown = proposals.filter(proposal => !proposal.archived &&
      (!selectedProposal || selectedProposal.id === proposal.id) &&
      (!area.value || proposal.members.some(key => included.has(key))));
    if (!shown.length) add(list, 'p', 'No proposals in this scope. Create one to group related requests from different rooms.');
    for (const proposal of shown) {
      const members = membersOf(proposal);
      const scope = members.filter(entry => included.has(entry.key));
      const totals = summariseChanges(scope);
      report.proposals.push({ proposal, ...totals });
      const card = add(list, 'article');
      card.className = 'proposal-card';
      add(card, 'h5', proposal.title);
      if (proposal.notes) add(card, 'p', proposal.notes);
      const roomLabels = [...new Set(scope.map(entry => entry.room.number))];
      add(card, 'p', [totals.requests + ' requests', totals.rooms + ' rooms', ...roomLabels].join(' · '));
      add(card, 'p', ['Estimated AUD ' + summaryCost(totals.estimated, totals.estimatesRecorded),
        'Approved AUD ' + summaryCost(totals.approved, totals.approvalsRecorded),
        totals.verified + ' of ' + totals.tracked + ' requests verified'].join(' · '));
      if (totals.estimatesRecorded < totals.requests) add(card, 'p', (totals.requests - totals.estimatesRecorded) + ' requests without estimates');
      if (members.length !== proposal.members.length) add(card, 'p', (proposal.members.length - members.length) + ' linked requests unavailable');
      if (totals.awaitingApproval || totals.awaitingVerification) add(card, 'p',
        totals.awaitingApproval + ' awaiting approval · ' + totals.awaitingVerification + ' awaiting verification');
      const actions = add(card, 'div');
      actions.className = 'actions';
      button(actions, 'View requests', () => showRequests({ group: proposal.id, area: area.value }));
      button(actions, 'Manage proposal', () => manageProposal(schedule.baseline, proposal, members, onSaved), 'manage-change');
      button(actions, 'Edit proposal', () => editProposal(schedule.baseline, entries, proposals, onSaved, proposal));
      renderProposalHistory(card, proposal, id => roomNumbers.get(id) ?? id);
    }
    if (!selectedProposal) {
      const matches = suggestProposals(filtered, proposals);
      if (matches.length) {
        add(suggestions, 'h5', 'Repeated requests to review');
        for (const candidates of matches) {
          const row = add(suggestions, 'div');
          row.className = 'proposal-suggestion';
          const number = new Set(candidates.map(entry => entry.room.id)).size;
          add(row, 'span', candidates[0].item.description + ' · ' + number + ' rooms');
          button(row, 'Group requests', () => editProposal(schedule.baseline, entries, proposals, onSaved, undefined, candidates));
        }
      }
    }
    const archived = proposals.filter(proposal => proposal.archived);
    if (archived.length && !selectedProposal && !area.value) {
      const history = add(list, 'details');
      add(history, 'summary', 'Archived proposals (' + archived.length + ')');
      for (const proposal of archived) {
        add(history, 'h5', proposal.title);
        renderProposalHistory(history, proposal, id => roomNumbers.get(id) ?? id);
      }
    }
  }

  area.oninput = group.oninput = render;
  get('proposal-create').onclick = () => editProposal(schedule.baseline, entries, proposals, onSaved);
  get('management-csv').onclick = () => downloadCsv([
    ['Baseline', 'Scope area', 'Scope proposal', 'Room', 'Room name', 'Area', 'Requests', 'Requests estimated', 'Estimated AUD',
      'Requests with approval', 'Approved AUD', 'Work completed', 'Awaiting verification', 'Verified', 'Tracked requests'],
    ...report.rooms.map(row => [schedule.baseline, area.value, group.selectedOptions[0]?.textContent, row.room.number, row.room.name, row.room.area, row.requests, row.estimatesRecorded,
      csvCost(row.estimated, row.estimatesRecorded), row.approvalsRecorded, csvCost(row.approved, row.approvalsRecorded),
      row.completed, row.awaitingVerification, row.verified, row.tracked]),
  ], 'change-completion-by-room.csv');
  get('management-proposals-csv').onclick = () => downloadCsv([
    ['Baseline', 'Scope area', 'Proposal', 'Rooms', 'Requests', 'Requests estimated', 'Estimated AUD', 'Requests with approval',
      'Approved AUD', 'Awaiting approval', 'Work completed', 'Awaiting verification', 'Verified', 'Tracked requests'],
    ...report.proposals.map(row => [schedule.baseline, area.value, row.proposal.title, row.rooms, row.requests, row.estimatesRecorded,
      csvCost(row.estimated, row.estimatesRecorded), row.approvalsRecorded, csvCost(row.approved, row.approvalsRecorded),
      row.awaitingApproval, row.completed, row.awaitingVerification, row.verified, row.tracked]),
  ], 'change-proposals-management.csv');
  get('management-print').onclick = () => {
    const collapsed = [...get('proposal-list').querySelectorAll('.proposal-history:not([open])')];
    for (const details of collapsed) details.open = true;
    document.body.classList.add('printing-management');
    try { window.print(); } finally {
      document.body.classList.remove('printing-management');
      for (const details of collapsed) details.open = false;
    }
  };

  return {
    update(newEntries, newProposals) {
      entries = newEntries;
      proposals = newProposals;
      const areas = [...new Set(entries.map(entry => entry.room.area))].sort();
      setSelectOptions(area, areas.map(name => [name, name]));
      setSelectOptions(group, proposals.filter(proposal => !proposal.archived).map(proposal => [proposal.id, proposal.title]));
      render();
    },
  };
}
