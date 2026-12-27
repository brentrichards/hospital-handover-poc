import { readRound } from './room-photos.js?v=24';

const typeLabel = item => item.type === 'alteration' ? 'Alteration' : 'Enhancement';
const statusLabels = { open: 'Requested', assessing: 'Under assessment', deferred: 'Deferred', closed: 'Completed', declined: 'Declined' };
const priorityLabels = { P1: 'P1 · Time-sensitive', P2: 'P2 · Strong operational benefit', P3: 'P3 · Optional', P4: 'P4 · Future opportunity' };

export function setupChangeRegister(schedule, openRoom) {
  const get = id => document.getElementById(id);
  const panel = get('change-register');
  const urls = new Set();
  let entries = [];
  let refreshNumber = 0;

  function releaseUrls() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  }

  function filtered() {
    const query = get('change-search').value.trim().toLowerCase();
    const kind = get('change-type').value;
    const status = get('change-status').value;
    const priority = get('change-priority').value;
    const area = get('change-area').value;
    const trade = get('change-trade').value;
    return entries.filter(({ room, item }) => {
      const state = item.followStatus || 'open';
      return (!kind || item.type === kind) && (!status || state === status) &&
        (!priority || item.rating === priority) && (!area || room.area === area) && (!trade || item.trade === trade) &&
        [room.number, room.name, room.area, typeLabel(item), item.description, item.location, item.requesterRole,
          item.rationale, item.notes, item.trade, item.ownerRole, item.rating, state].join(' ').toLowerCase().includes(query);
    });
  }

  function render() {
    releaseUrls();
    const list = get('change-list');
    list.replaceChildren();
    const shown = filtered();
    const outstanding = shown.filter(({ item }) => !['closed', 'declined'].includes(item.followStatus || 'open'));
    get('change-summary').textContent = `${shown.length} shown · ${outstanding.length} active · ${shown.filter(({ item }) => item.followStatus === 'assessing').length} under assessment · ${shown.filter(({ item }) => item.followStatus === 'deferred').length} deferred · ${outstanding.filter(({ item }) => item.rating === 'P1').length} P1 time-sensitive`;
    if (!shown.length) {
      list.textContent = entries.length ? 'No requests match these filters.' : 'No alterations or enhancements have been saved yet.';
      return;
    }
    for (const { room, item } of shown) {
      const article = document.createElement('article');
      article.className = 'finding-row change-entry';
      const title = document.createElement('strong');
      title.textContent = `${room.number} · ${typeLabel(item)} · ${priorityLabels[item.rating] || 'Priority not selected'} · ${statusLabels[item.followStatus || 'open'] || 'Requested'}`;
      article.append(title);
      const values = [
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
      for (const photo of item.photos ?? []) {
        if (!(photo.blob instanceof Blob)) continue;
        const figure = document.createElement('figure');
        const image = document.createElement('img');
        image.src = URL.createObjectURL(photo.blob);
        image.alt = photo.caption || `${typeLabel(item)} evidence for ${room.number}`;
        urls.add(image.src);
        const caption = document.createElement('figcaption');
        caption.textContent = [photo.caption || 'Request evidence', `Visit ${photo.visit ?? 1}`].join(' · ');
        figure.append(image, caption);
        article.append(figure);
      }
      for (const pin of item.pins ?? []) {
        const paragraph = document.createElement('p');
        paragraph.textContent = `${pin.role === 'proposed' ? 'Proposed location' : 'Plan pin'} · ${pin.drawing} rev ${pin.revision} · ${pin.x}% across, ${pin.y}% down`;
        article.append(paragraph);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `Open ${room.number}`;
      button.onclick = () => openRoom(room, item.id);
      article.append(button);
      list.append(article);
    }
  }

  async function refresh() {
    const currentRefresh = ++refreshNumber;
    releaseUrls();
    get('change-list').textContent = 'Loading saved requests…';
    try {
      const records = await readRound(schedule.baseline, schedule.rooms);
      if (currentRefresh !== refreshNumber || panel.hidden) return;
      entries = records.flatMap((record, index) => {
        const inspection = record.inspection || {};
        const latest = new Map();
        for (const visit of [...(inspection.history || []), inspection]) {
          for (const [position, item] of (visit.findings || []).entries()) {
            if (item.type !== 'alteration' && item.type !== 'enhancement') continue;
            latest.set(item.id || `legacy-${visit.visit || 1}-${position}`, item);
          }
        }
        return [...latest.values()].map(item => ({ room: schedule.rooms[index], item }));
      });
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
      render();
    } catch {
      if (currentRefresh === refreshNumber) get('change-list').textContent = 'Could not read saved requests. Refresh and try again.';
    }
  }

  get('open-change-register').addEventListener('click', () => {
    if (!panel.hidden) return;
    panel.hidden = false;
    get('change-register-title').focus();
    void refresh();
  });
  get('change-refresh').onclick = refresh;
  for (const id of ['change-search', 'change-type', 'change-status', 'change-priority', 'change-area', 'change-trade']) {
    get(id).addEventListener('input', render);
  }
  document.addEventListener('inspection-saved', () => { if (!panel.hidden) void refresh(); });
  get('change-export').onclick = () => {
    const rows = [['Room','Area','Type','Priority','Status','Requested change','Requested by','Expected benefit','Trade','Owner','Target date','Plan location','Notes','Photos','Plan pins'],
      ...filtered().map(({ room, item }) => [room.number, room.area, typeLabel(item), item.rating, statusLabels[item.followStatus || 'open'], item.description,
        item.requesterRole, item.rationale, item.trade, item.ownerRole, item.dueDate, item.location, item.notes,
        item.photos?.length ?? 0, (item.pins ?? []).map(pin => `${pin.role === 'proposed' ? 'Proposed ' : ''}${pin.drawing} rev ${pin.revision} ${pin.x}%, ${pin.y}%`).join(' | ')])];
    const csv = rows.map(row => row.map(value => {
      let text = String(value ?? '');
      if (/^[\s\x00-\x1f]*[=+@\-\t\r]/.test(text)) text = "'" + text;
      return `"${text.replaceAll('"', '""')}"`;
    }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'alterations-and-enhancements.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  get('change-print').onclick = async () => {
    await Promise.allSettled(Array.from(get('change-list').querySelectorAll('img'), image => image.decode()));
    if (panel.hidden) return;
    document.body.classList.add('printing-changes');
    try { window.print(); } finally { document.body.classList.remove('printing-changes'); }
  };
  get('open-change-register').disabled = false;
}
