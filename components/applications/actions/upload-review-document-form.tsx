'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { uploadReviewDocument } from '@/app/actions/upload-review-document';
import { MAX_FILE_SIZE_BYTES, isPdfFileName, isWordFileName } from '@/lib/panel-documents';

type UploadedReviewDoc = {
  id: string;
  fileName: string;
  uploadedAt: string;
};

type UploadReviewDocumentFormProps = {
  applicationId: string;
  voteLabel: string;
  comments?: string | null;
  uploadedDocs: UploadedReviewDoc[];
  canUpload: boolean;
  templateUrl?: string;
};

export function UploadReviewDocumentForm({
  applicationId,
  voteLabel,
  comments,
  uploadedDocs,
  canUpload,
  templateUrl,
}: UploadReviewDocumentFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validateFile(file: File | null): string | null {
    if (!file || file.size === 0) return 'Pilih berkas dokumen hasil telaah terlebih dahulu.';
    if (!isPdfFileName(file.name) && !isWordFileName(file.name)) {
      return `Dokumen hasil telaah ("${file.name}") harus berformat PDF (.pdf) atau Word (.doc / .docx).`;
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
    const file = formData.get('reviewDocument');
    const validationError = validateFile(file instanceof File ? file : null);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    formData.set('applicationId', applicationId);
    const result = await uploadReviewDocument(formData);
    setIsSubmitting(false);

    if (!result.success) {
      setError(result.error);
      return;
    }

    setSuccessMessage('Dokumen hasil telaah berhasil diunggah!');
    formRef.current.reset();
    router.refresh();
  }

  return (
    <div className="card">
      <h2>Hasil Telaah Saya</h2>

      <dl className="detail-grid mb-4">
        <dt>Suara Telaah</dt>
        <dd>{voteLabel}</dd>
        <dt>Komentar</dt>
        <dd>{comments || '-'}</dd>
        <dt>Dokumen Hasil Telaah</dt>
        <dd>
          {uploadedDocs.length === 0 ? (
            <span className="text-(--muted)">Belum ada dokumen telaah yang diunggah.</span>
          ) : (
            <ul className="list-disc pl-4 m-0 space-y-1">
              {uploadedDocs.map((doc) => (
                <li key={doc.id}>
                  <a href={`/api/documents/${doc.id}`} target="_blank" rel="noreferrer">
                    {doc.fileName}
                  </a>{' '}
                  <span className="text-xs text-(--muted)">({doc.uploadedAt})</span>
                </li>
              ))}
            </ul>
          )}
        </dd>
      </dl>

      {canUpload && (
        <div className="border-t border-(--border) pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-(--text) m-0">Unggah / Tambahkan Dokumen Hasil Telaah</h3>
            {templateUrl && (
              <a
                href={templateUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-(--accent) hover:underline"
              >
                ⬇ Unduh Template Telaah
              </a>
            )}
          </div>

          {error && <div className="alert error mb-3">{error}</div>}
          {successMessage && <div className="alert success mb-3">{successMessage}</div>}

          <form ref={formRef} onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="postVoteReviewDocument" className="flex items-center justify-between gap-2">
                <span>Berkas Hasil Telaah</span>
                <span className="text-[0.7rem] text-(--muted) font-normal">.pdf / .doc / .docx (maks. 4.5 MB)</span>
              </label>
              <input
                id="postVoteReviewDocument"
                name="reviewDocument"
                type="file"
                accept=".pdf,.doc,.docx"
                required
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file) {
                    const msg = validateFile(file);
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
              {isSubmitting ? 'Mengunggah...' : 'Unggah Dokumen Telaah'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
