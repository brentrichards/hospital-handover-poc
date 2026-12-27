import { readRound, readChangeProposals } from './room-photos.js?v=26';
import { changeBadge, openChangeManager, renderChangeHistory, renderChangePhoto } from './change-manager.js?v=26';
import { changeDate, changeEventLabel, changeState, changeStates, changeStatus, changeType, costLabel } from './change-workflow.js?v=25';
import { downloadCsv, indexProposals, requestsForRoom } from './change-metrics.js?v=26';
import { setSelectOptions, setupChangeManagement } from './change-management.js?v=26';

const priorityLabels = { P1: 'P1 · Time-sensitive', P2: 'P2 · Strong operational benefit', P3: 'P3 · Optional', P4: 'P4 · Future opportunity' };

export function setupChangeRegister(schedule, openRoom) {
  const get = id => document.getElementById(id);
  const panel = get('change-register');
  const urls = [];
  let entries = [];
  let membership = new Map();
  let refreshNumber = 0;
  const management = setupChangeManagement(schedule, async () => {
    await refresh();
    document.dispatchEvent(new CustomEvent('change-proposals-saved', { detail: { baseline: schedule.baseline, entries } }));
  }, showRequests);

  function releaseUrls() {
    while (urls.length) URL.revokeObjectURL(urls.pop());
  }

  function filtered() {
    const query = get('change-search').value.trim().toLowerCase();
    const kind = get('change-type').value;
    const status = get('change-status').value;
    const priority = get('change-priority').value;
    const area = get('change-area').value;
    const trade = get('change-trade').value;
    const selectedProposal = get('change-proposal').value;
    const roomId = get('change-room').value;
    return entries.filter(({ room, item, key }) => {
      const proposal = membership.get(key);
      const state = changeState(item);
      return (!kind || item.type === kind) && (!status || state === status) &&
        (!priority || item.rating === priority) && (!area || room.area === area) && (!trade || item.trade === trade) &&
        (!roomId || room.id === roomId) && (!selectedProposal || (selectedProposal === 'ungrouped' ? !proposal : proposal?.id === selectedProposal)) &&
        [room.number, room.name, room.area, changeType(item), item.description, item.location, item.requesterRole, proposal?.title,
          item.rationale, item.notes, item.trade, item.ownerRole, item.rating, changeStatus(item),
          item.workflow?.estimate?.funding, ...(item.workflow?.events ?? []).map(event => event.actor)].join(' ').toLowerCase().includes(query);
    });
  }

  function render() {
    releaseUrls();
    const list = get('change-list');
    list.replaceChildren();
    const shown = filtered();
    const count = state => shown.filter(({ item }) => changeState(item) === state).length;
    get('change-summary').textContent = `${shown.length} shown · ${count('submitted')} awaiting approval · ${count('in-progress')} in progress · ${count('completed')} awaiting verification · ${count('verified')} verified`;
    if (!shown.length) {
      list.textContent = entries.length ? 'No requests match these filters.' : 'No alterations or enhancements have been saved yet.';
      return;
    }
    for (const { room, item, key } of shown) {
      const article = document.createElement('article');
      article.className = 'finding-row change-entry';
      const title = document.createElement('strong');
      title.textContent = `${room.number} · ${changeType(item)} · ${priorityLabels[item.rating] || 'Priority not selected'}`;
      const heading = document.createElement('div');
      heading.className = 'change-entry-heading';
      heading.append(title);
      changeBadge(heading, item);
      article.append(heading);
      const estimate = item.workflow?.estimate;
      const approved = ['approved', 'in-progress', 'completed', 'verified'].includes(changeState(item)) && item.workflow?.proposal?.estimate;
      const verifier = item.workflow?.events?.findLast(event => event.action === 'verify');
      const values = [
        membership.has(key) && `Proposal · ${membership.get(key).title}`,
        approved ? `Approved estimate · AUD ${costLabel(approved.cents)}` : estimate && `Estimate · AUD ${costLabel(estimate.cents)}`,
        estimate?.funding && `Funding · ${estimate.funding}`,
        verifier && `Verified by ${verifier.actor} · ${changeDate(verifier.at)}`,
        item.location && `Plan location · ${item.location}`,
        item.description,
        item.requesterRole && `Requested by · ${item.requesterRole}`,
        item.rationale && `Expected benefit · ${item.rationale}`,
        item.notes && `Note · ${item.notes}`,
        [item.trade, item.ownerRole && `Owner · ${item.ownerRole}`, item.dueDate && `Target · ${item.dueDate}`].filter(Boolean).join(' · '),
        item.createdAt && `Raised · ${new Date(item.createdAt).toLocaleString('en-AU')}`,
      ];
      for (const value of values.filter(Boolean)) {
        const paragraph = document.createElement('p');
        paragraph.textContent = value;
        article.append(paragraph);
      }
      for (const photo of [...(item.photos ?? []), ...(item.workflow?.photos ?? [])]) renderChangePhoto(article, photo, urls);
      for (const pin of item.workflow?.proposal?.pins ?? item.pins ?? []) {
        const paragraph = document.createElement('p');
        paragraph.textContent = `${pin.role === 'proposed' ? 'Proposed location' : 'Plan pin'} · ${pin.drawing} rev ${pin.revision} · ${pin.x}% across, ${pin.y}% down`;
        article.append(paragraph);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `Open ${room.number}`;
      button.onclick = () => openRoom(room, item.id);
      const actions = document.createElement('div');
      actions.className = 'actions';
      if (item.id) {
        const manage = document.createElement('button');
        manage.type = 'button';
        manage.className = 'manage-change';
        manage.textContent = 'Manage request';
        manage.onclick = () => openChangeManager(`${schedule.baseline}:${room.id}`, item.id);
        actions.append(manage);
      }
      actions.append(button);
      article.append(actions);
      if (item.workflow?.events.length) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = `Decision history (${item.workflow.events.length})`;
        details.append(summary);
        renderChangeHistory(details, item);
        article.append(details);
      }
      list.append(article);
    }
  }

  async function refresh() {
    const currentRefresh = ++refreshNumber;
    releaseUrls();
    get('change-list').textContent = 'Loading saved requests…';
    try {
      const [records, proposals] = await Promise.all([readRound(schedule.baseline, schedule.rooms), readChangeProposals(schedule.baseline)]);
      if (currentRefresh !== refreshNumber || panel.hidden) return;
      entries = records.flatMap((record, index) => requestsForRoom(schedule.rooms[index], record));
      membership = indexProposals(proposals);
      for (const [name, values] of Object.entries({
        area: entries.map(({ room }) => room.area),
        trade: entries.map(({ item }) => item.trade),
      })) {
        const select = get(`change-${name}`);
        const selected = select.value;
        select.replaceChildren(select.options[0]);
        for (const value of [...new Set(values.filter(Boolean))].sort()) select.add(new Option(value, value));
        select.value = [...select.options].some(option => option.value === selected) ? selected : '';
      }
      setSelectOptions(get('change-room'), schedule.rooms.filter(room => entries.some(entry => entry.room.id === room.id)).map(room => [room.id, room.number]));
      setSelectOptions(get('change-proposal'), [['ungrouped', 'Ungrouped'], ...proposals.filter(item => !item.archived).map(item => [item.id, item.title])]);
      management.update(entries, proposals);
      render();
    } catch {
      if (currentRefresh === refreshNumber) get('change-list').textContent = 'Could not read saved requests. Refresh and try again.';
    }
  }

  function showView(showManagement) {
    get('change-management').hidden = !showManagement;
    get('change-register-view').hidden = showManagement;
    get('change-view-management').setAttribute('aria-pressed', String(showManagement));
    get('change-view-register').setAttribute('aria-pressed', String(!showManagement));
  }

  function showRequests(scope) {
    for (const id of ['change-search', 'change-type', 'change-status', 'change-priority', 'change-trade']) get(id).value = '';
    get('change-area').value = scope.area ?? '';
    get('change-proposal').value = scope.group ?? '';
    get('change-room').value = scope.room ?? '';
    showView(false);
    render();
    get('change-view-register').focus();
  }

  get('open-change-register').addEventListener('click', () => {
    if (!panel.hidden) return;
    panel.hidden = false;
    get('change-register-title').focus();
    void refresh();
  });
  get('change-refresh').onclick = refresh;
  get('management-refresh').onclick = refresh;
  get('change-view-management').onclick = () => showView(true);
  get('change-view-register').onclick = () => showView(false);
  for (const id of ['change-search', 'change-type', 'change-status', 'change-priority', 'change-area', 'change-trade', 'change-proposal', 'change-room']) {
    get(id).addEventListener('input', render);
  }
  document.addEventListener('inspection-saved', () => { if (!panel.hidden) void refresh(); });
  document.addEventListener('change-workflow-saved', () => { if (!panel.hidden) void refresh(); });
  for (const [state, name] of Object.entries(changeStates)) get('change-status').add(new Option(name, state));
  get('change-export').onclick = () => {
    const rows = [['Room','Area','Type','Priority','Status','Requested change','Requested by','Expected benefit','Trade','Owner','Target date','Plan location','Notes','Photos','Plan pins','Estimate AUD','Funding','Approved estimate AUD','Decision history','Proposal'],
      ...filtered().map(({ room, item, key }) => [room.number, room.area, changeType(item), item.rating, changeStatus(item), item.description,
        item.requesterRole, item.rationale, item.trade, item.ownerRole, item.dueDate, item.location, item.notes,
        (item.photos?.length ?? 0) + (item.workflow?.photos?.length ?? 0),
        (item.workflow?.proposal?.pins ?? item.pins ?? []).map(pin => `${pin.role === 'proposed' ? 'Proposed ' : ''}${pin.drawing} rev ${pin.revision} ${pin.x}%, ${pin.y}%`).join(' | '),
        item.workflow?.estimate ? (item.workflow.estimate.cents / 100).toFixed(2) : '', item.workflow?.estimate?.funding,
        item.workflow?.proposal && changeState(item) !== 'submitted' ? (item.workflow.proposal.estimate.cents / 100).toFixed(2) : '',
        (item.workflow?.events ?? []).map(event => [changeEventLabel(event), event.actor, event.role, event.at, event.note,
          event.proposal && `AUD ${costLabel(event.proposal.estimate.cents)}`].filter(Boolean).join(' · ')).join(' | '), membership.get(key)?.title])];
    downloadCsv(rows, 'alterations-and-enhancements.csv');
  };
  get('change-print').onclick = async () => {
    await Promise.allSettled(Array.from(get('change-list').querySelectorAll('img'), image => image.decode()));
    if (panel.hidden) return;
    const collapsed = [...get('change-list').querySelectorAll('details:not([open])')];
    for (const details of collapsed) details.open = true;
    document.body.classList.add('printing-changes');
    try { window.print(); } finally {
      document.body.classList.remove('printing-changes');
      for (const details of collapsed) details.open = false;
    }
  };
  get('open-change-register').disabled = false;
}
