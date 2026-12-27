const sumKeys = ['applicable', 'assessed', 'passed', 'expectedUnits', 'presentUnits', 'unknownLines', 'knownShortage'];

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
    if (check.observed === null) {
      result.unknownLines++;
      continue;
    }
    result.presentUnits += Math.min(check.observed, check.expected);
    result.knownShortage += Math.max(0, check.expected - check.observed);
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
      const observed = quantity != null && quantity !== '' && Number.isInteger(Number(quantity)) && Number(quantity) >= 0
        ? Number(quantity) : null;
      return {
        ...check, state: exclusion ? 'excluded' : entry?.state ?? 'untouched',
        observed: exclusion ? null : observed, exclusion,
        reason: entry?.reason || undefined, evidence: entry?.evidence || undefined,
      };
    });
    const findings = inspection.findings ?? [];
    const note = inspection.note?.text.trim() ? inspection.note : null;
    const access = inspection.access ?? 'accessible';
    const visited = Boolean(inspection.savedAt || note || photo);
    const reviewed = Boolean(inspection.reviewedAt && access !== 'inaccessible' &&
      !checks.some(check => check.state === 'untouched') && (!note || note.confirmed));
    const holds = visited ? [
      ...findings.filter(finding => finding.type === 'defect' && ['S1', 'S2'].includes(finding.rating))
        .map(finding => `${finding.rating} · ${finding.description}`),
      ...checks.filter(check => check.hold && !['pass', 'excluded'].includes(check.state))
        .map(check => `${check.id} · Hold-point evidence outstanding`),
    ] : [];
    const scores = score(checks);
    let disposition = 'Untouched';
    if (holds.length) disposition = 'Hold';
    else if (visited) {
      if (access === 'inaccessible' || checks.some(check => ['untouched', 'unknown'].includes(check.state)) ||
          findings.some(finding => finding.type === 'clarification')) disposition = 'Revisit';
      else if (findings.some(finding => finding.type === 'defect') || checks.some(check => check.state === 'fail')) disposition = 'Rectification required';
      else if (!scores.applicable) disposition = 'Scope review';
      else disposition = reviewed ? 'Ready for reviewer' : 'Review pending';
    }
    return {
      id: room.id, number: room.number, name: room.name, level: room.level, area: room.area,
      drawing, drawingRevision, sheet, sheetRevision, access, accessReason: inspection.accessReason || undefined,
      savedAt: inspection.savedAt || null, reviewedAt: reviewed ? inspection.reviewedAt : null,
      visited, reviewed, disposition, holds, checks, findings, note, scores,
      photo: photo ? { filename: `${room.number}-photo.jpg`, type: photo.type, bytes: photo.size, embeddedInJson: false } : null,
    };
  });
  const visited = rooms.filter(room => room.visited);
  const findingCounts = { defect: 0, enhancement: 0, clarification: 0 };
  for (const room of rooms) for (const finding of room.findings) {
    if (Object.hasOwn(findingCounts, finding.type)) findingCounts[finding.type]++;
  }
  return {
    schemaVersion: 1, scoringRulesVersion: 1, project: schedule.project, facility: schedule.facility,
    building: schedule.building, baseline: schedule.baseline, timezone: schedule.timezone,
    round: '01', generatedAt, draft: rooms.some(room => !room.reviewed),
    visited: totals(visited), wholeRound: totals(rooms), findingCounts, rooms,
  };
}
