'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { DocumentType, PanelType } from '@prisma/client';
import { resubmitIncomplete } from '@/app/actions/resubmit-incomplete';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_UPLOAD_BYTES,
  autoPrefixUrl,
  formatRequirementHint,
  getPanelDocumentFields,
  isValidFormat,
  type AllowedFormat,
  type PanelUrlFieldKey,
} from '@/lib/panel-documents';

type ExistingDocSummary = {
  id: string;
  documentType: DocumentType;
  fileName: string;
};

type ResubmitIncompleteFormProps = {
  applicationId: string;
  panelType: PanelType;
  returnNotes?: string | null;
  existingUrls: Partial<Record<PanelUrlFieldKey, string | null>>;
  existingDocuments: ExistingDocSummary[];
};

export function ResubmitIncompleteForm({
  applicationId,
  panelType,
  returnNotes,
  existingUrls,
  existingDocuments,
}: ResubmitIncompleteFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const topAlertRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeFields = getPanelDocumentFields(panelType);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>, expectedFormat: AllowedFormat) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!isValidFormat(file.name, expectedFormat)) {
        setError(
          expectedFormat === 'WORD'
            ? `Berkas "${file.name}" harus berformat Word (.doc atau .docx).`
            : `Berkas "${file.name}" harus berformat PDF (.pdf).`,
        );
        event.target.value = '';
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setError(
          `Ukuran berkas "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB. Silakan kompres berkas Anda atau gunakan tautan Google Drive / Cloud.`,
        );
        event.target.value = '';
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formRef.current) return;

    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const formData = new FormData(formRef.current);
      formData.set('applicationId', applicationId);

      // Normalize any non-empty URL fields
      for (const field of activeFields) {
        const val = formData.get(field.urlInputName);
        if (typeof val === 'string' && val.trim().length > 0) {
          formData.set(field.urlInputName, autoPrefixUrl(val));
        }
      }

      // Validate newly selected files
      let totalUploadBytes = 0;
      for (const field of activeFields) {
        const entries = formData.getAll(field.fileInputName);
        for (const entry of entries) {
          if (entry instanceof File && entry.size > 0) {
            if (!isValidFormat(entry.name, field.format)) {
              setError(
                field.format === 'WORD'
                  ? `Berkas "${entry.name}" pada ${field.label} harus berformat Word (.doc / .docx).`
                  : `Berkas "${entry.name}" pada ${field.label} harus berformat PDF (.pdf).`,
              );
              setIsSubmitting(false);
              topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
              return;
            }
            if (entry.size > MAX_FILE_SIZE_BYTES) {
              setError(
                `Ukuran berkas "${entry.name}" (${(entry.size / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB.`,
              );
              setIsSubmitting(false);
              topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
              return;
            }
            totalUploadBytes += entry.size;
          }
        }
      }

      if (totalUploadBytes > MAX_TOTAL_UPLOAD_BYTES) {
        setError(
          `Total ukuran berkas baru (${(totalUploadBytes / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB untuk sekali unggah. Anda dapat mengunggah dokumen satu per satu di bagian "Tambah / Ganti Dokumen Satuan" di bawah, atau cantumkan tautan Google Drive / Cloud.`,
        );
        setIsSubmitting(false);
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }

      const result = await resubmitIncomplete(formData);
      if (!result.success) {
        setError(result.error);
        setIsSubmitting(false);
        topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
        return;
      }

      setSuccessMessage('Berkas berhasil diajukan kembali ke Sekretariat KEP!');
      router.push(`/applications/${applicationId}?resubmitted=1`);
      router.refresh();
    } catch (err) {
      console.error('Resubmit incomplete error:', err);
      let message = 'Terjadi kendala saat mengajukan kembali berkas. Silakan coba lagi.';
      if (err instanceof Error) {
        if (err.message.includes('Server Components render') || err.message.includes('digest')) {
          message =
            'Gagal memproses berkas di server. Pastikan total ukuran berkas yang diunggah tidak melebihi 4.5MB, atau gunakan tautan Google Drive / Cloud.';
        } else {
          message = err.message;
        }
      }
      setError(message);
      setIsSubmitting(false);
      topAlertRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <div className="card">
      <h2 className="text-lg font-bold text-(--text) mb-2">Lengkapi &amp; Ajukan Kembali ke Sekretariat</h2>
      {returnNotes && (
        <div className="mb-4 rounded-xl border border-(--error)/30 bg-(--error-bg) p-4 text-sm">
          <p className="font-bold text-(--error) mb-1">Catatan Ketidaklengkapan dari Sekretariat:</p>
          <p className="text-(--text) whitespace-pre-line m-0">{returnNotes}</p>
        </div>
      )}

      <p className="text-xs text-(--muted) mb-4 leading-relaxed">
        Unggah ulang dokumen yang diminta atau perbarui tautan Google Drive / Cloud pada kolom yang diperlukan di bawah
        ini. Berkas yang sudah sesuai tidak perlu diunggah ulang. Setelah selesai, klik{' '}
        <strong>Ajukan Kembali ke Sekretariat</strong>.
      </p>

      <div ref={topAlertRef}>
        {error && <div className="alert error mb-4">{error}</div>}
        {successMessage && <div className="alert success mb-4">{successMessage}</div>}
      </div>

      <form ref={formRef} onSubmit={handleSubmit}>
        {activeFields.map((field, index) => {
          const matchingDocs = existingDocuments.filter((d) => d.documentType === field.documentType);
          const currentUrl = existingUrls[field.urlInputName] ?? null;
          const isExternalUrl = Boolean(currentUrl && currentUrl.startsWith('http'));

          let currentStatusLabel = 'Belum ada berkas';
          if (matchingDocs.length > 0) {
            currentStatusLabel = `Terunggah: ${matchingDocs.map((d) => d.fileName).join(', ')}`;
          } else if (isExternalUrl && currentUrl) {
            currentStatusLabel = `Tautan tersimpan: ${currentUrl}`;
          }

          return (
            <div key={field.fileInputName} className="field rounded-xl border border-(--border) bg-(--surface) p-4 mb-4">
              <label
                htmlFor={`resubmit-${field.fileInputName}`}
                className="text-sm font-semibold text-(--text) flex items-center justify-between gap-2"
              >
                <span>
                  {index + 1}. {field.label} {field.required && <span className="text-(--error)">*</span>}
                </span>
                <span className="text-[0.7rem] text-(--muted) font-normal shrink-0">
                  {formatRequirementHint(field)}
                </span>
              </label>

              <p className="text-[0.75rem] text-(--muted) mt-1 mb-2 break-all">
                Status saat ini: <span className="font-medium text-(--text)">{currentStatusLabel}</span>
              </p>

              <div className="space-y-2">
                <input
                  id={`resubmit-${field.fileInputName}`}
                  name={field.fileInputName}
                  type="file"
                  multiple={field.multiple}
                  accept={field.format === 'WORD' ? '.doc,.docx' : '.pdf'}
                  onChange={(e) => handleFileChange(e, field.format)}
                />
                <input
                  id={`resubmit-${field.urlInputName}`}
                  name={field.urlInputName}
                  type="text"
                  defaultValue={isExternalUrl && currentUrl ? currentUrl : ''}
                  placeholder="Atau perbarui tautan Google Drive / Cloud (opsional)"
                  onBlur={(e) => {
                    if (e.target.value.trim()) e.target.value = autoPrefixUrl(e.target.value);
                  }}
                />
              </div>
            </div>
          );
        })}

        <div className="field">
          <label htmlFor="resubmit-responseNotes">Catatan Perbaikan untuk Sekretariat (opsional)</label>
          <textarea
            id="resubmit-responseNotes"
            name="responseNotes"
            rows={3}
            placeholder="Jelaskan dokumen yang telah dilengkapi atau diperbarui..."
          />
        </div>

        <button type="submit" className="btn" disabled={isSubmitting || Boolean(successMessage)}>
          {isSubmitting ? 'Mengunggah & Mengirim Kembali...' : 'Ajukan Kembali ke Sekretariat'}
        </button>
      </form>
    </div>
  );
}
