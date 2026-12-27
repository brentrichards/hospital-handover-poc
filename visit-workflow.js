import { isChangeRequest } from './change-workflow.js?v=25';

export const repairLabels = {
  open: 'Open',
  reported: 'Repair reported',
  verified: 'Verified closed',
};

export function carryDefects(findings, visit) {
  return (findings ?? [])
    .filter(finding => isChangeRequest(finding) || (finding.type === 'defect'
      ? finding.repairStatus !== 'verified' : !['closed', 'declined'].includes(finding.followStatus)))
    .map(finding => ({
      ...finding,
      id: finding.id ?? crypto.randomUUID(),
      carried: true,
      originalVisit: finding.originalVisit ?? visit,
      photos: (finding.photos ?? []).map(photo => ({ ...photo, phase: photo.phase ?? 'before' })),
    }));
}

export function validateRepair(finding, previous, results, visit, now) {
  const from = previous?.repairStatus ?? 'open';
  const to = finding.repairStatus ?? 'open';
  if (to !== 'open' && !finding.photos.some(photo => photo.phase === 'after')) {
    throw new Error('Attach an after photo before reporting or verifying a repair.');
  }
  if (from === to) {
    if (from !== 'open' && (finding.repairBy !== previous.repairBy || finding.repairReason !== previous.repairReason)) {
      throw new Error('To record a new repair decision, reopen the defect first.');
    }
    if (to === 'verified' && finding.checkId && results[finding.checkId]?.state !== 'pass') {
      throw new Error('Reopen the verified defect before changing its linked check from Pass.');
    }
    return previous?.repairHistory ?? [];
  }
  if (to === 'verified' && from !== 'reported') throw new Error('Save the repair as reported before verifying closure.');
  const actor = finding.repairBy.trim();
  const reason = finding.repairReason.trim();
  if (!actor || !reason) throw new Error('Enter who made the repair decision and their reason.');
  if (to === 'verified') {
    if (actor.toLowerCase() === previous.repairBy.trim().toLowerCase()) {
      throw new Error('Enter a verifier different from the person who reported the repair.');
    }
    if (finding.checkId && results[finding.checkId]?.state !== 'pass') {
      throw new Error('Pass the linked check on this visit before verifying closure.');
    }
  }
  return [...(previous?.repairHistory ?? []), { from, to, actor, reason, visit, at: now }];
}
