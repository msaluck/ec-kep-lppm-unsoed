'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { PanelType } from '@prisma/client';
import { addDocument } from '@/app/actions/add-document';
import {
  MAX_FILE_SIZE_BYTES,
  getRequiredFormatForDocumentType,
  isValidFormat,
} from '@/lib/panel-documents';

export function AddDocumentForm({
  applicationId,
  panelType,
}: {
  applicationId: string;
  panelType?: PanelType | null;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [documentType, setDocumentType] = useState<string>('SUPPORTING_DOCUMENT');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const requiredFormat = getRequiredFormatForDocumentType(documentType);
  const acceptAttr = requiredFormat === 'WORD' ? '.doc,.docx' : requiredFormat === 'PDF' ? '.pdf' : undefined;
  const formatLabel =
    requiredFormat === 'WORD'
      ? 'Format wajib: Word (.doc / .docx), maks. 4.5 MB'
      : requiredFormat === 'PDF'
        ? 'Format wajib: PDF (.pdf), maks. 4.5 MB'
        : 'Maks. 4.5 MB';

  function validateSelectedFile(file: File | null): string | null {
    if (!file || file.size === 0) return 'Pilih berkas terlebih dahulu.';
    if (requiredFormat && !isValidFormat(file.name, requiredFormat)) {
      return requiredFormat === 'WORD'
        ? `Berkas "${file.name}" harus berformat Word (.doc / .docx).`
        : `Berkas "${file.name}" harus berformat PDF (.pdf).`;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `Ukuran berkas "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB.`;
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formRef.current) return;

    setError(null);
    setSuccessMessage(null);

    const formData = new FormData(formRef.current);
    const file = formData.get('file');
    const validationError = validateSelectedFile(file instanceof File ? file : null);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    formData.set('applicationId', applicationId);
    const result = await addDocument(formData);
    setIsSubmitting(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    setSuccessMessage('Dokumen berhasil diunggah.');
    formRef.current.reset();
    setDocumentType('SUPPORTING_DOCUMENT');
    router.refresh();
  }

  return (
    <div className="card">
      <h2>Tambah / Ganti Dokumen Satuan</h2>
      {error && <div className="alert error mb-3">{error}</div>}
      {successMessage && <div className="alert success mb-3">{successMessage}</div>}
      <form ref={formRef} onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="addDocType">Jenis Dokumen</label>
          <select
            id="addDocType"
            name="documentType"
            value={documentType}
            onChange={(e) => {
              setDocumentType(e.target.value);
              setError(null);
              setSuccessMessage(null);
            }}
          >
            <option value="APPLICATION_FORM">Formulir Aplikasi (Word)</option>
            <option value="RESEARCH_PROTOCOL">Proposal Penelitian (PDF)</option>
            <option value="LEADER_STATEMENT">Formulir Pernyataan Ketua Peneliti (PDF)</option>
            <option value="CONFLICT_OF_INTEREST">Formulir Pernyataan Konflik Kepentingan (PDF)</option>
            {(!panelType || panelType === 'SOSHUM') && (
              <option value="RESEARCH_INSTRUMENT">Instrumen Penelitian (PDF)</option>
            )}
            <option value="INFORMED_CONSENT">Lembar Informed Consent (PDF)</option>
            <option value="SUPPORTING_DOCUMENT">Dokumen Pendukung Lainnya (PDF)</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="addDocFile" className="flex items-center justify-between gap-2">
            <span>Berkas</span>
            <span className="text-[0.7rem] text-(--muted) font-normal">{formatLabel}</span>
          </label>
          <input
            id="addDocFile"
            name="file"
            type="file"
            accept={acceptAttr}
            required
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              if (file) {
                const msg = validateSelectedFile(file);
                if (msg) {
                  setError(msg);
                  e.target.value = '';
                } else {
                  setError(null);
                }
              }
            }}
          />
        </div>
        <button type="submit" className="btn secondary" disabled={isSubmitting}>
          {isSubmitting ? 'Mengunggah...' : 'Unggah Dokumen'}
        </button>
      </form>
    </div>
  );
}
