import { readRound } from './room-photos.js?v=24';

export function setupRegister(schedule, openRoom) {
  const get = id => document.getElementById(id);
  const panel = get('register');
  let entries = [];
  const photoUrls = new Set();
  function releasePhotos() {
    for (const url of photoUrls) URL.revokeObjectURL(url);
    photoUrls.clear();
  }
  const statusOf = finding => finding.type === 'defect' ? (finding.repairStatus || 'open') : (finding.followStatus || 'open');
  const closed = finding => ['verified', 'closed', 'declined'].includes(statusOf(finding));
  const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Australia/Brisbane', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
  const overdue = finding => !closed(finding) && finding.dueDate && finding.dueDate < today();
  function filtered() {
    const query = get('register-search').value.toLowerCase();
    const type = get('register-type').value;
    const state = get('register-status').value;
    const dimensions = {room: get('register-room').value, area: get('register-area').value, trade: get('register-trade').value, owner: get('register-owner').value, rating: get('register-rating').value};
    return entries.filter(({room, finding}) => {
      const status = statusOf(finding);
      return (!type || finding.type === type) &&
        (!dimensions.room || room.number === dimensions.room) && (!dimensions.area || room.area === dimensions.area) &&
        (!dimensions.trade || finding.trade === dimensions.trade) && (!dimensions.owner || finding.ownerRole === dimensions.owner) && (!dimensions.rating || finding.rating === dimensions.rating) &&
        (state === 'all' || (state === 'outstanding' ? !closed(finding) : state === 'closed' ? closed(finding) : status === state)) &&
        [room.number, room.name, room.area, finding.id, finding.description, finding.location, finding.notes, repairLog(finding), finding.trade, finding.ownerRole, finding.rating, status].join(' ').toLowerCase().includes(query);
    });
  }
  function repairLog(finding) {
    return (finding.repairHistory ?? []).map(event =>
      [event.to === 'verified' ? 'Verified closed' : event.to === 'reported' ? 'Repair reported' : 'Reopened',
        event.actor, event.reason, new Date(event.at).toLocaleString()].join(' · ')).join(' | ');
  }
  function render() {
    const list = get('register-list');
    releasePhotos();
    list.replaceChildren();
    const shown = filtered();
    const active = shown.filter(({finding}) => !closed(finding));
    const filters = [];
    const query = get('register-search').value.trim();
    if (query) filters.push(`Search “${query}”`);
    for (const [id, label] of [['type', 'Type'], ['status', 'Status'], ['room', 'Room'], ['area', 'Area'], ['trade', 'Trade'], ['owner', 'Owner'], ['rating', 'Rating']]) {
      const select = get(`register-${id}`);
      if (id === 'status' || select.value) filters.push(`${label} ${select.selectedOptions[0].textContent}`);
    }
    get('register-filters').textContent = `Filters · ${filters.join(' · ')}`;
    get('register-summary').textContent = `${shown.length} shown · ${active.length} outstanding · ${shown.length - active.length} closed or declined · ${active.filter(({finding}) => finding.rating === 'S1').length} critical · ${active.filter(({finding}) => overdue(finding)).length} overdue · ${active.filter(({finding}) => statusOf(finding) === 'reported').length} awaiting verification`;
    if (!shown.length) list.textContent = 'No findings match these filters.';
    for (const {room, finding} of shown) {
      const article = document.createElement('article'); article.className = 'finding-row';
      const title = document.createElement('strong'); title.textContent = `${room.number} · ${finding.type} · ${finding.rating || ''} · ${statusOf(finding)}${overdue(finding) ? ' · OVERDUE' : ''}`; article.append(title);
      for (const value of [finding.location, finding.description, finding.notes && finding.notes !== finding.description && `Note · ${finding.notes}`, repairLog(finding), `Reference ${finding.id || 'Created before finding IDs'}`, [finding.trade, finding.ownerRole, finding.dueDate, finding.action].filter(Boolean).join(' · ')]) {
        if (value) { const p = document.createElement('p'); p.textContent = value; article.append(p); }
      }
      for (const photo of finding.photos ?? []) {
        if (!(photo.blob instanceof Blob)) continue;
        const figure = document.createElement('figure');
        const image = document.createElement('img');
        const caption = document.createElement('figcaption');
        const url = URL.createObjectURL(photo.blob);
        photoUrls.add(url);
        image.src = url;
        image.alt = photo.caption || finding.location || 'Defect photo';
        caption.textContent = [photo.phase === 'request' ? 'Request evidence' : photo.phase === 'after' ? 'After repair' : 'Before repair',
          'Visit ' + (photo.visit ?? 1), photo.caption].filter(Boolean).join(' · ');
        figure.append(image, caption);
        article.append(figure);
      }
      const button = document.createElement('button'); button.type = 'button'; button.textContent = `Open ${room.number}`;
      button.onclick = () => openRoom(room); article.append(button); list.append(article);
    }
  }
  async function refresh() {
    releasePhotos();
    get('register-list').textContent = 'Loading saved inspections…';
    try {
      const records = await readRound(schedule.baseline, schedule.rooms);
      entries = records.flatMap((record, index) => {
        const inspection = record.inspection || {};
        const latest = new Map();
        for (const visit of [...(inspection.history || []), inspection]) {
          for (const [position, finding] of (visit.findings || []).entries()) {
            if (finding.type === 'alteration' || finding.type === 'enhancement') continue;
            latest.set(finding.id || `legacy-${visit.visit || 1}-${position}`, finding);
          }
        }
        return [...latest.values()].map(finding => ({room: schedule.rooms[index], finding}));
      });
      for (const [name, values] of Object.entries({room: entries.map(x => x.room.number), area: entries.map(x => x.room.area), trade: entries.map(x => x.finding.trade), owner: entries.map(x => x.finding.ownerRole), rating: entries.map(x => x.finding.rating)})) {
        const select = get(`register-${name}`), selected = select.value;
        select.replaceChildren(select.options[0]);
        for (const value of [...new Set(values.filter(Boolean))].sort()) select.add(new Option(value, value));
        select.value = [...select.options].some(option => option.value === selected) ? selected : '';
      }
      render();
    } catch { get('register-list').textContent = 'Could not read saved inspections. Try again.'; }
  }
  document.addEventListener('inspection-saved', () => { if (!panel.hidden) void refresh(); });
  get('open-register').onclick = () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) void refresh();
  };
  get('register-refresh').onclick = refresh;
  for (const id of ['register-search', 'register-type', 'register-status', 'register-room', 'register-area', 'register-trade', 'register-owner', 'register-rating']) get(id).addEventListener('input', render);
  get('register-print').onclick = async () => {
    await Promise.allSettled(Array.from(get('register-list').querySelectorAll('img'), img => img.decode()));
    if (panel.hidden) return;
    document.body.classList.add('printing-register');
    try { window.print(); } finally { document.body.classList.remove('printing-register'); }
  };
  get('register-export').onclick = () => {
    const rows = [['Room','Area','Reference','Type','Rating','Status','Description','Trade','Owner','Due','Action','Location','Notes','Photos','Repair history'], ...filtered().map(({room, finding}) => [room.number, room.area, finding.id, finding.type, finding.rating, statusOf(finding), finding.description, finding.trade, finding.ownerRole, finding.dueDate, finding.action, finding.location, finding.notes, finding.photos?.length ?? 0, repairLog(finding)])];
    const csv = rows.map(row => row.map(value => { let text = String(value ?? ''); if (/^[\s\x00-\x1f]*[=+@\-\t\r]/.test(text)) text = "'" + text; return '"' + text.replaceAll('"','""') + '"'; }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], {type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'outstanding-work.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  get('open-register').disabled = false;
}
