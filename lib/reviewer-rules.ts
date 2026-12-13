import type { PanelType, ReviewTrack } from '@prisma/client';

export const REVIEWER_LIMITS: Record<PanelType, Record<ReviewTrack, number>> = {
  SAINTEK: {
    EXEMPTED: 6,
    EXPEDITED: 6,
    FULL_BOARD: 13,
  },
  SOSHUM: {
    EXEMPTED: 13,
    EXPEDITED: 13,
    FULL_BOARD: 13,
  },
};

export function getMaxReviewers(panelType: PanelType | null | undefined, track: ReviewTrack): number {
  if (panelType === 'SOSHUM') {
    return REVIEWER_LIMITS.SOSHUM[track];
  }
  if (panelType === 'SAINTEK') {
    return REVIEWER_LIMITS.SAINTEK[track];
  }
  // Fallback if panelType was somehow unset on legacy records
  return track === 'FULL_BOARD' ? 13 : 6;
}

export function formatReviewerPanelBadge(panel: PanelType | null | undefined): string {
  if (panel === 'SAINTEK') return 'SAINTEK';
  if (panel === 'SOSHUM') return 'SOSHUM';
  return 'Belum Dikategorikan';
}
