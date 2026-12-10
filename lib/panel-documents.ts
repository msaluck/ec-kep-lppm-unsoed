import type { DocumentType, PanelType } from '@prisma/client';

export const MAX_FILE_SIZE_BYTES = 4.5 * 1024 * 1024; // 4.5 MB serverless upload threshold
export const MAX_TOTAL_UPLOAD_BYTES = 4.5 * 1024 * 1024; // 4.5 MB total request payload threshold

export type AllowedFormat = 'WORD' | 'PDF';

export type PanelUrlFieldKey =
  | 'saintekFormUrl'
  | 'soshumFormUrl'
  | 'proposalUrl'
  | 'leaderStatementUrl'
  | 'conflictOfInterestUrl'
  | 'informedConsentUrl'
  | 'researchInstrumentUrl'
  | 'supportingDocumentUrl';

export type PanelDocumentField = {
  fileInputName: string;
  urlInputName: PanelUrlFieldKey;
  documentType: DocumentType;
  label: string;
  format: AllowedFormat;
  required: boolean;
  multiple?: boolean;
};

export const SAINTEK_DOCUMENT_FIELDS: PanelDocumentField[] = [
  {
    fileInputName: 'saintekForm',
    urlInputName: 'saintekFormUrl',
    documentType: 'APPLICATION_FORM',
    label: 'Form Aplikasi Saintek (Word)',
    format: 'WORD',
    required: true,
  },
  {
    fileInputName: 'proposal',
    urlInputName: 'proposalUrl',
    documentType: 'RESEARCH_PROTOCOL',
    label: 'Proposal Penelitian',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'leaderStatement',
    urlInputName: 'leaderStatementUrl',
    documentType: 'LEADER_STATEMENT',
    label: 'Formulir Pernyataan Ketua Peneliti / Kegiatan Ilmiah',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'conflictOfInterest',
    urlInputName: 'conflictOfInterestUrl',
    documentType: 'CONFLICT_OF_INTEREST',
    label: 'Formulir Pernyataan Ketua Peneliti terkait Konflik Kepentingan',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'informedConsent',
    urlInputName: 'informedConsentUrl',
    documentType: 'INFORMED_CONSENT',
    label: 'Lembar Informed Consent (opsional)',
    format: 'PDF',
    required: false,
  },
  {
    fileInputName: 'supportingDocuments',
    urlInputName: 'supportingDocumentUrl',
    documentType: 'SUPPORTING_DOCUMENT',
    label: 'Dokumen Pendukung (opsional)',
    format: 'PDF',
    required: false,
    multiple: true,
  },
];

export const SOSHUM_DOCUMENT_FIELDS: PanelDocumentField[] = [
  {
    fileInputName: 'soshumForm',
    urlInputName: 'soshumFormUrl',
    documentType: 'APPLICATION_FORM',
    label: 'Form Aplikasi Telaah Etik (Word)',
    format: 'WORD',
    required: true,
  },
  {
    fileInputName: 'proposal',
    urlInputName: 'proposalUrl',
    documentType: 'RESEARCH_PROTOCOL',
    label: 'Proposal Penelitian',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'leaderStatement',
    urlInputName: 'leaderStatementUrl',
    documentType: 'LEADER_STATEMENT',
    label: 'Formulir Pernyataan Ketua Peneliti / Kegiatan Ilmiah',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'conflictOfInterest',
    urlInputName: 'conflictOfInterestUrl',
    documentType: 'CONFLICT_OF_INTEREST',
    label: 'Formulir Pernyataan Ketua Peneliti terkait Konflik Kepentingan',
    format: 'PDF',
    required: true,
  },
  {
    fileInputName: 'researchInstrument',
    urlInputName: 'researchInstrumentUrl',
    documentType: 'RESEARCH_INSTRUMENT',
    label: 'Instrumen Penelitian (opsional)',
    format: 'PDF',
    required: false,
  },
  {
    fileInputName: 'informedConsent',
    urlInputName: 'informedConsentUrl',
    documentType: 'INFORMED_CONSENT',
    label: 'Lembar Informed Consent (opsional)',
    format: 'PDF',
    required: false,
  },
  {
    fileInputName: 'supportingDocuments',
    urlInputName: 'supportingDocumentUrl',
    documentType: 'SUPPORTING_DOCUMENT',
    label: 'Dokumen Pendukung (opsional)',
    format: 'PDF',
    required: false,
    multiple: true,
  },
];

export function getPanelDocumentFields(panelType: PanelType): PanelDocumentField[] {
  return panelType === 'SOSHUM' ? SOSHUM_DOCUMENT_FIELDS : SAINTEK_DOCUMENT_FIELDS;
}

export function isWordFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.doc') || lower.endsWith('.docx');
}

export function isPdfFileName(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.pdf');
}

export function isValidFormat(fileName: string, format: AllowedFormat): boolean {
  return format === 'WORD' ? isWordFileName(fileName) : isPdfFileName(fileName);
}

export function getRequiredFormatForDocumentType(documentType: string): AllowedFormat | null {
  if (documentType === 'APPLICATION_FORM') return 'WORD';
  if (
    documentType === 'RESEARCH_PROTOCOL' ||
    documentType === 'LEADER_STATEMENT' ||
    documentType === 'CONFLICT_OF_INTEREST' ||
    documentType === 'RESEARCH_INSTRUMENT' ||
    documentType === 'INFORMED_CONSENT' ||
    documentType === 'SUPPORTING_DOCUMENT'
  ) {
    return 'PDF';
  }
  return null;
}

export function getUrlFieldForDocumentType(
  documentType: DocumentType,
  panelType: PanelType | null,
): PanelUrlFieldKey | null {
  switch (documentType) {
    case 'APPLICATION_FORM':
      return panelType === 'SOSHUM' ? 'soshumFormUrl' : 'saintekFormUrl';
    case 'RESEARCH_PROTOCOL':
      return 'proposalUrl';
    case 'LEADER_STATEMENT':
      return 'leaderStatementUrl';
    case 'CONFLICT_OF_INTEREST':
      return 'conflictOfInterestUrl';
    case 'INFORMED_CONSENT':
      return 'informedConsentUrl';
    case 'RESEARCH_INSTRUMENT':
      return 'researchInstrumentUrl';
    case 'SUPPORTING_DOCUMENT':
      return 'supportingDocumentUrl';
    default:
      return null;
  }
}

export function formatRequirementHint(field: PanelDocumentField): string {
  const reqLabel = field.required ? 'Wajib' : 'Opsional';
  const extLabel = field.format === 'WORD' ? '.doc / .docx' : '.pdf';
  const extra = field.multiple ? ', dapat lebih dari satu' : '';
  return `${reqLabel} (${extLabel}${extra})`;
}

export function autoPrefixUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function normalizeExternalUrl(value: FormDataEntryValue | null): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  const val = autoPrefixUrl(value);
  try {
    const url = new URL(val);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}
