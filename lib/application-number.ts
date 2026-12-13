import type { PanelType } from '@prisma/client';

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'] as const;

export function getJakartaDateParts(date: Date = new Date()): { month: number; year: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date);

  const monthPart = parts.find((p) => p.type === 'month')?.value;
  const yearPart = parts.find((p) => p.type === 'year')?.value;

  const month = monthPart ? Number.parseInt(monthPart, 10) : date.getMonth() + 1;
  const year = yearPart ? Number.parseInt(yearPart, 10) : date.getFullYear();

  return { month, year };
}

/**
 * Formats sequential application numbers per panel:
 * - SAINTEK: {number}/{MM}/KEPST/{YYYY} (e.g. 100/10/KEPST/2026)
 * - SOSHUM:  {number}/KEPSH/{ROMAN_MONTH}/{YYYY} (e.g. 96/KEPSH/XI/2026)
 */
export function formatApplicationNumber(
  panelType: PanelType,
  sequenceNumber: number,
  date: Date = new Date(),
): string {
  const { month, year } = getJakartaDateParts(date);

  if (panelType === 'SOSHUM') {
    const romanMonth = ROMAN_MONTHS[month - 1] ?? String(month);
    return `${sequenceNumber}/KEPSH/${romanMonth}/${year}`;
  }

  const numericMonth = String(month).padStart(2, '0');
  return `${sequenceNumber}/${numericMonth}/KEPST/${year}`;
}

export function sanitizeApplicationNumberForFile(applicationNumber: string): string {
  return applicationNumber.replace(/[^a-zA-Z0-9._-]/g, '-');
}
