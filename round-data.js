import { changeState, isChangeRequest } from './change-workflow.js?v=25';

const sumKeys = ['applicable', 'assessed', 'passed', 'expectedUnits', 'presentUnits', 'unknownLines', 'knownShortage', 'unverifiedUnits', 'wrongType'];

function isOpen(finding) {
  if (finding.type === 'defect') return finding.repairStatus !== 'verified';
  const status = isChangeRequest(finding) ? changeState(finding) : finding.followStatus;
  return !['verified', 'closed', 'declined'].includes(status);
}

export function fixtureResult(fixtures, positions = {}) {
  const states = fixtures.map(fixture => positions[fixture.id] || '');
  const present = states.filter(state => state === 'present').length;
  const missing = states.filter(state => state === 'missing').length;
  const wrongType = states.filter(state => state === 'wrong').length;
  const unverified = states.length - present - missing - wrongType;
  const state = missing || wrongType ? 'fail' : !unverified ? 'pass' : states.some(Boolean) ? 'unknown' : 'untouched';
  return { state, present, missing, wrongType, unverified };
}

function totals(rooms) {
  const result = Object.fromEntries(sumKeys.map(key => [key, rooms.reduce((sum, room) => sum + room.scores[key], 0)]));
  return { ...result, rooms: rooms.length, reviewedRooms: rooms.filter(room => room.reviewed).length };
}

function score(checks) {
  const result = Object.fromEntries(sumKeys.map(key => [key, 0]));
  for (const check of checks) {
    if (check.state === 'excluded') continue;
    result.applicable++;
    if (check.state === 'pass' || check.state === 'fail') result.assessed++;
    if (check.state === 'pass') result.passed++;
    if (check.expected === undefined) continue;
    result.expectedUnits += check.expected;
    if (check.fixtureCounts) {
      const { present, missing, wrongType, unverified } = check.fixtureCounts;
      result.presentUnits += present;
      result.knownShortage += missing;
      result.wrongType += wrongType;
      result.unverifiedUnits += unverified;
      if (unverified) result.unknownLines++;
      continue;
    }
    if (check.observed === null || check.state === 'untouched') {
      result.unknownLines++;
      result.unverifiedUnits += check.expected;
      continue;
    }
    result.presentUnits += Math.min(check.observed, check.expected);
    const difference = Math.max(0, check.expected - check.observed);
    if (check.state === 'unknown') {
      result.unverifiedUnits += difference;
      if (difference) result.unknownLines++;
    } else result.knownShortage += difference;
  }
  return result;
}

export function buildRound(schedule, records, generatedAt = new Date().toISOString()) {
  const rooms = schedule.rooms.map((room, index) => {
    const { inspection = {}, photo } = records[index] ?? {};
    const { drawing, drawingRevision, sheet, sheetRevision, checks: templateChecks } = schedule.templates[room.template];
    const checks = templateChecks.map(check => {
      const entry = inspection.results?.[check.id];
      const exclusion = room.exclusions?.[check.id];
      const quantity = entry?.quantity;
      const fixtureCounts = check.fixtures && fixtureResult(check.fixtures, entry?.positions);
      const observed = quantity != null && quantity !== '' && Number.isInteger(Number(quantity)) && Number(quantity) >= 0
        ? Number(quantity) : null;
      const extra = fixtureCounts ? Number(entry?.extra ?? 0) : Math.max(0, observed - (check.expected ?? observed));
      const actual = fixtureCounts ? fixtureCounts.present + extra : observed;
      const omitCount = exclusion || (!fixtureCounts && entry?.state === 'untouched');
      return {
        ...check, state: exclusion ? 'excluded' : fixtureCounts?.state ?? entry?.state ?? 'untouched',
        observed: omitCount ? null : actual,
        extra: omitCount ? 0 : extra,
        exclusion,
        fixtureCounts, positions: entry?.positions,
        reason: entry?.reason || undefined, evidence: entry?.evidence || undefined,
      };
    });
    const findings = (inspection.findings ?? []).map(finding => isChangeRequest(finding)
      ? { ...finding, workflow: inspection.changeWorkflows?.[finding.id] }
      : finding);
    const openFindings = findings.filter(isOpen);
    const note = inspection.note?.text.trim() ? inspection.note : null;
    const access = inspection.access ?? 'accessible';
    const visited = Boolean(inspection.savedAt || inspection.startedAt || note || photo);
    const reviewed = Boolean(inspection.reviewedAt && access !== 'inaccessible' &&
      !checks.some(check => check.state === 'untouched') && (!note || note.confirmed));
    const holds = visited ? [
      ...openFindings.filter(finding => finding.type === 'defect' && ['S1', 'S2'].includes(finding.rating))
        .map(finding => `${finding.rating} · ${finding.description}`),
      ...checks.filter(check => check.hold && !['pass', 'excluded'].includes(check.state))
        .map(check => `${check.id} · Hold-point evidence outstanding`),
    ] : [];
    const scores = score(checks);
    let disposition = 'Untouched';
    if (holds.length) disposition = 'Hold';
    else if (visited) {
      if (access === 'inaccessible' || checks.some(check => ['untouched', 'unknown'].includes(check.state)) ||
          openFindings.some(finding => finding.type === 'clarification')) disposition = 'Revisit';
      else if (openFindings.some(finding => finding.type === 'defect') || checks.some(check => check.state === 'fail')) disposition = 'Rectification required';
      else if (!scores.applicable) disposition = 'Scope review';
      else disposition = reviewed ? 'Ready for reviewer' : 'Review pending';
    }
    return {
      id: room.id, number: room.number, name: room.name, level: room.level, area: room.area,
      drawing, drawingRevision, sheet, sheetRevision, access, accessReason: inspection.accessReason || undefined,
      savedAt: inspection.savedAt || null, reviewedAt: reviewed ? inspection.reviewedAt : null,
      visit: inspection.visit ?? 1, startedAt: inspection.startedAt ?? null,
      history: (inspection.history ?? []).map(({ roomPhoto, ...original }) => ({
        ...buildRound({ ...schedule, rooms: [room] }, [{ inspection: original, photo: roomPhoto }], generatedAt).rooms[0],
        roomPhoto,
      })),
      fixtureEvidence: inspection.fixtureEvidence ?? {},
      inventory: inspection.inventory ?? [],
      visited, reviewed, disposition, holds, checks, findings, note, scores,
      photo: photo ? { filename: `${room.number}-photo.jpg`, type: photo.type, bytes: photo.size, embeddedInJson: false } : null,
    };
  });
  const visited = rooms.filter(room => room.visited);
  const findingCounts = { defect: 0, alteration: 0, enhancement: 0, clarification: 0 };
  for (const room of rooms) for (const finding of room.findings) {
    if (isOpen(finding) && Object.hasOwn(findingCounts, finding.type)) findingCounts[finding.type]++;
  }
  return {
    schemaVersion: 1, scoringRulesVersion: 1, project: schedule.project, facility: schedule.facility,
    building: schedule.building, baseline: schedule.baseline, timezone: schedule.timezone,
    round: '01', generatedAt, draft: rooms.some(room => !room.reviewed),
    visited: totals(visited), wholeRound: totals(rooms), findingCounts, rooms,
  };
}
