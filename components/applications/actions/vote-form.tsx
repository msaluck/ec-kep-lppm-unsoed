'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { submitReviewVote } from '@/app/actions/submit-review-vote';
import { MAX_FILE_SIZE_BYTES, isPdfFileName, isWordFileName } from '@/lib/panel-documents';

type VoteFormProps = {
  applicationId: string;
  templateUrl?: string;
  templateInstructions?: string;
};

export function VoteForm({ applicationId, templateUrl, templateInstructions }: VoteFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [comments, setComments] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<'AGREE' | 'DISAGREE' | null>(null);

  function validateFile(file: File | null): string | null {
    if (!file || file.size === 0) return null;
    if (!isPdfFileName(file.name) && !isWordFileName(file.name)) {
      return `Dokumen hasil telaah ("${file.name}") harus berformat PDF (.pdf) atau Word (.doc / .docx).`;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `Ukuran berkas "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB.`;
    }
    return null;
  }

  async function handleVote(vote: 'AGREE' | 'DISAGREE') {
    setError(null);

    const selectedFile = fileInputRef.current?.files?.[0] ?? null;
    const fileError = validateFile(selectedFile);
    if (fileError) {
      setError(fileError);
      return;
    }

    setIsSubmitting(vote);
    try {
      const formData = new FormData();
      formData.set('applicationId', applicationId);
      formData.set('vote', vote);
      if (comments.trim()) {
        formData.set('comments', comments.trim());
      }
      if (selectedFile && selectedFile.size > 0) {
        formData.set('reviewDocument', selectedFile);
      }

      const result = await submitReviewVote(formData);
      setIsSubmitting(null);

      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch (err) {
      console.error('Vote error:', err);
      setIsSubmitting(null);
      setError(
        err instanceof Error ? err.message : 'Terjadi kendala saat mengirim hasil telaah. Silakan coba lagi.',
      );
    }
  }

  const busy = isSubmitting !== null;

  return (
    <div className="card">
      <h2>Telaah Aplikasi</h2>

      {(templateUrl || templateInstructions) && (
        <div className="mb-4 rounded-xl border border-(--border) bg-(--bg) p-4 text-xs space-y-2">
          <div className="font-bold text-(--text)">Template Dokumen Hasil Telaah</div>
          {templateInstructions && <p className="text-(--muted) m-0 leading-relaxed">{templateInstructions}</p>}
          {templateUrl ? (
            <div>
              <a
                href={templateUrl}
                target="_blank"
                rel="noreferrer"
                className="btn secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 no-underline"
              >
                ⬇ Unduh Template Telaah
              </a>
            </div>
          ) : (
            <p className="text-(--muted) italic m-0">
              Tautan template formulir telaah akan tersedia setelah diunggah oleh Admin.
            </p>
          )}
        </div>
      )}

      {error && <div className="alert error mb-3">{error}</div>}

      <div className="field">
        <label htmlFor="comments">Komentar / Catatan Telaah (opsional)</label>
        <textarea
          id="comments"
          rows={3}
          value={comments}
          onChange={(e) => setComments(e.target.value)}
          placeholder="Tuliskan catatan, saran perbaikan, atau ringkasan hasil telaah..."
        />
      </div>

      <div className="field">
        <label htmlFor="reviewDocument" className="flex items-center justify-between gap-2">
          <span>Unggah Dokumen Hasil Telaah (opsional)</span>
          <span className="text-[0.7rem] text-(--muted) font-normal">.pdf / .doc / .docx (maks. 4.5 MB)</span>
        </label>
        <input
          ref={fileInputRef}
          id="reviewDocument"
          name="reviewDocument"
          type="file"
          accept=".pdf,.doc,.docx"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            const msg = validateFile(file);
            if (msg) {
              setError(msg);
              e.target.value = '';
            } else {
              setError(null);
            }
          }}
        />
      </div>

      <div className="action-row">
        <button type="button" className="btn" disabled={busy} onClick={() => handleVote('AGREE')}>
          {isSubmitting === 'AGREE' ? 'Memproses...' : 'Sepakat'}
        </button>
        <button type="button" className="btn danger" disabled={busy} onClick={() => handleVote('DISAGREE')}>
          {isSubmitting === 'DISAGREE' ? 'Memproses...' : 'Tidak Sepakat'}
        </button>
      </div>
    </div>
  );
}
