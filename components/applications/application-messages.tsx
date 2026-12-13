'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { Role } from '@prisma/client';
import { sendApplicationMessage } from '@/app/actions/send-application-message';
import { MAX_FILE_SIZE_BYTES } from '@/lib/panel-documents';

export type MessageEntry = {
  id: string;
  content: string;
  attachmentName: string | null;
  createdAt: string;
  sender: {
    id: string;
    name: string;
    role: Role;
  };
};

const ROLE_LABELS: Record<Role, string> = {
  RESEARCHER: 'Pengusul / Peneliti',
  SECRETARIAT: 'Sekretariat KEP',
  CHAIRMAN: 'Ketua / Sekretaris KEP',
  REVIEWER: 'Penelaah',
  ADMIN: 'Admin',
};

const QUICK_STAFF_TEMPLATES = [
  'Mohon lengkapi atau unggah ulang Form Aplikasi dalam format Word (.doc/.docx).',
  'Mohon pastikan Proposal Penelitian sudah dalam format PDF (.pdf) dan terbaca dengan jelas.',
  'Formulir Pernyataan Ketua Peneliti dan/atau Konflik Kepentingan (PDF) belum lengkap atau belum ditandatangani. Mohon diperbaiki.',
  'Mohon konfirmasi apakah seluruh dokumen persyaratan wajib telah terunggah dan dapat diakses dengan baik.',
];

const ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg'];

function isValidAttachment(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function ApplicationMessages({
  applicationId,
  currentUserId,
  currentUserRole,
  messages,
}: {
  applicationId: string;
  currentUserId: string;
  currentUserRole: Role;
  messages: MessageEntry[];
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canSend =
    currentUserRole === 'SECRETARIAT' ||
    currentUserRole === 'CHAIRMAN' ||
    currentUserRole === 'RESEARCHER';
  const isStaff = currentUserRole === 'SECRETARIAT' || currentUserRole === 'CHAIRMAN';

  function handleAppendTemplate(snippet: string) {
    setSuccessMessage(null);
    setContent((prev) => (prev.trim().length > 0 ? `${prev.trim()}\n${snippet}` : snippet));
  }

  function validateFile(file: File | null): string | null {
    if (!file || file.size === 0) return null;
    if (!isValidAttachment(file)) {
      return 'Format lampiran harus berupa PDF (.pdf), Word (.doc/.docx), atau gambar (.png/.jpg).';
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `Ukuran lampiran "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)}MB) melebihi batas 4.5MB.`;
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!content.trim()) {
      setError('Tuliskan isi pesan terlebih dahulu.');
      return;
    }

    const file = fileInputRef.current?.files?.[0] ?? null;
    const fileError = validateFile(file);
    if (fileError) {
      setError(fileError);
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.set('applicationId', applicationId);
      formData.set('content', content.trim());
      if (file && file.size > 0) {
        formData.set('attachment', file);
      }

      const result = await sendApplicationMessage(formData);
      if (!result.success) {
        setError(result.error);
        setIsSubmitting(false);
        return;
      }

      setContent('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSuccessMessage('Pesan berhasil dikirim dan notifikasi email telah diteruskan.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kendala saat mengirim pesan.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div id="komunikasi" className="card space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="m-0">Komunikasi &amp; Klarifikasi Pengajuan</h2>
          <p className="text-xs text-(--muted) mt-1 m-0">
            Saluran komunikasi langsung antara Sekretariat / Ketua KEP dan Pengusul terkait kelengkapan berkas atau
            klarifikasi pengajuan.
          </p>
        </div>
        <span className="badge">{messages.length} Pesan</span>
      </div>

      {/* Message List */}
      <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-(--border) bg-(--bg) p-5 text-center text-xs text-(--muted)">
            Belum ada pesan komunikasi pada pengajuan ini.
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender.id === currentUserId;
            const isFromStaff = msg.sender.role === 'SECRETARIAT' || msg.sender.role === 'CHAIRMAN';

            return (
              <div
                key={msg.id}
                className={`rounded-xl border p-4 text-sm ${
                  isMine
                    ? 'border-(--accent)/35 bg-(--accent-soft-bg)/30'
                    : isFromStaff
                      ? 'border-(--border) bg-(--bg)'
                      : 'border-(--border) bg-(--surface)'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-(--text)">{msg.sender.name}</span>
                    <span className={`badge text-[0.7rem] ${isFromStaff ? 'approved' : ''}`}>
                      {ROLE_LABELS[msg.sender.role] ?? msg.sender.role}
                    </span>
                    {isMine && <span className="text-[0.7rem] text-(--muted) font-medium">(Anda)</span>}
                  </div>
                  <span className="text-xs text-(--muted)">{msg.createdAt}</span>
                </div>

                <p className="text-(--text) whitespace-pre-line m-0 leading-relaxed">{msg.content}</p>

                {msg.attachmentName && (
                  <div className="mt-2.5 pt-2 border-t border-(--border)">
                    <a
                      href={`/api/messages/${msg.id}/attachment`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--accent) hover:underline"
                    >
                      <span>📎 Lampiran: {msg.attachmentName}</span>
                    </a>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Composer */}
      {canSend && (
        <form onSubmit={handleSubmit} className="border-t border-(--border) pt-4 space-y-3">
          {error && <div className="alert error">{error}</div>}
          {successMessage && <div className="alert success">{successMessage}</div>}

          {isStaff && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-(--muted)">Pesan Cepat Kelengkapan Berkas:</div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_STAFF_TEMPLATES.map((snippet, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleAppendTemplate(snippet)}
                    className="rounded-lg border border-(--border) bg-(--bg) px-2.5 py-1 text-[0.7rem] font-medium text-(--text) hover:border-(--accent) hover:text-(--accent) transition-colors cursor-pointer text-left"
                  >
                    + {snippet}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="field m-0">
            <label htmlFor="messageContent">
              {isStaff ? 'Kirim Pesan ke Pengusul' : 'Kirim Balasan / Klarifikasi ke Sekretariat & Ketua KEP'}
            </label>
            <textarea
              id="messageContent"
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                isStaff
                  ? 'Tuliskan informasi berkas yang perlu dilengkapi atau pertanyaan untuk pengusul...'
                  : 'Tuliskan tanggapan, konfirmasi kelengkapan dokumen, atau pertanyaan Anda...'
              }
              required
            />
          </div>

          <div className="field m-0">
            <label htmlFor="messageAttachment" className="flex items-center justify-between gap-2">
              <span>Lampiran Berkas Pendukung (opsional)</span>
              <span className="text-[0.7rem] text-(--muted) font-normal">.pdf / .doc / .docx / gambar (maks. 4.5 MB)</span>
            </label>
            <input
              ref={fileInputRef}
              id="messageAttachment"
              name="attachment"
              type="file"
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                const msg = file ? validateFile(file) : null;
                if (msg) {
                  setError(msg);
                  e.target.value = '';
                } else {
                  setError(null);
                }
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[0.7rem] text-(--muted)">
              Notifikasi email akan dikirim otomatis setiap kali pesan dikirim.
            </span>
            <button type="submit" className="btn" disabled={isSubmitting}>
              {isSubmitting ? 'Mengirim Pesan...' : 'Kirim Pesan'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
