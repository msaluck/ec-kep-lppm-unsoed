'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { PanelType, ReviewTrack } from '@prisma/client';
import { classifyApplication } from '@/app/actions/classify-application';
import { formatReviewerPanelBadge, getMaxReviewers } from '@/lib/reviewer-rules';

type ReviewerOption = {
  id: string;
  name: string;
  email: string;
  reviewerPanel: PanelType | null;
};

const TRACK_LABELS: Record<ReviewTrack, string> = {
  EXEMPTED: 'Exempted (Bebas Kaji Etik)',
  EXPEDITED: 'Expedited (Telaah Cepat)',
  FULL_BOARD: 'Full Board (Sidang Pleno)',
};

export function ClassifyForm({
  applicationId,
  panelType,
  reviewers,
}: {
  applicationId: string;
  panelType: PanelType | null;
  reviewers: ReviewerOption[];
}) {
  const router = useRouter();
  const [track, setTrack] = useState<ReviewTrack>('EXEMPTED');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showAllPanels, setShowAllPanels] = useState<boolean>(!panelType);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const maxReviewers = getMaxReviewers(panelType, track);
  const atLimit = selectedIds.length >= maxReviewers;
  const overLimit = selectedIds.length > maxReviewers;

  const selectedReviewers = selectedIds
    .map((id) => reviewers.find((r) => r.id === id))
    .filter((r): r is ReviewerOption => Boolean(r));

  const unselectedReviewers = reviewers.filter((r) => !selectedIds.includes(r.id));
  const matchingPanelReviewers = panelType
    ? unselectedReviewers.filter((r) => r.reviewerPanel === panelType)
    : unselectedReviewers;

  const saintekGroup = unselectedReviewers.filter((r) => r.reviewerPanel === 'SAINTEK');
  const soshumGroup = unselectedReviewers.filter((r) => r.reviewerPanel === 'SOSHUM');
  const uncategorizedGroup = unselectedReviewers.filter((r) => !r.reviewerPanel);

  function handleSelectFromDropdown(reviewerId: string) {
    if (!reviewerId) return;
    setError(null);
    if (selectedIds.includes(reviewerId)) return;
    if (selectedIds.length >= maxReviewers) {
      setError(`Maksimal ${maxReviewers} penelaah untuk jalur ${TRACK_LABELS[track]} pada panel ${panelType ?? '-'}.`);
      return;
    }
    setSelectedIds((current) => [...current, reviewerId]);
  }

  function handleRemoveReviewer(reviewerId: string) {
    setError(null);
    setSelectedIds((current) => current.filter((id) => id !== reviewerId));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (selectedIds.length < 1) {
      setError('Minimal 1 penelaah harus dipilih sebelum menyimpan klasifikasi.');
      return;
    }
    if (selectedIds.length > maxReviewers) {
      setError(
        `Jumlah penelaah (${selectedIds.length}) melebihi batas maksimal ${maxReviewers} orang untuk jalur ${track} pada panel ${panelType ?? '-'}. Hapus kelebihan penelaah pada tabel.`,
      );
      return;
    }

    setIsSubmitting(true);

    const result = await classifyApplication({
      applicationId,
      track,
      notes: notes || undefined,
      reviewerIds: selectedIds,
    });

    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="card space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0">Klasifikasi Aplikasi &amp; Penugasan Penelaah</h2>
        {panelType && (
          <span className="badge">
            Panel Usulan: {panelType}
          </span>
        )}
      </div>

      {error && <div className="alert error">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="field">
          <label htmlFor="track">Jalur Penelaahan</label>
          <select
            id="track"
            value={track}
            onChange={(e) => {
              setTrack(e.target.value as ReviewTrack);
              setError(null);
            }}
          >
            <option value="EXEMPTED">Exempted (Maks. {getMaxReviewers(panelType, 'EXEMPTED')} Penelaah)</option>
            <option value="EXPEDITED">Expedited (Maks. {getMaxReviewers(panelType, 'EXPEDITED')} Penelaah)</option>
            <option value="FULL_BOARD">Full Board (Maks. {getMaxReviewers(panelType, 'FULL_BOARD')} Penelaah)</option>
          </select>
        </div>

        {/* Reviewer Dropdown Selector */}
        <div className="rounded-xl border border-(--border) bg-(--bg) p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label htmlFor="reviewerPicker" className="block text-sm font-bold text-(--text) m-0">
                Pilih Tim Penelaah (Dropdown)
              </label>
              <p className="text-xs text-(--muted) mt-0.5 m-0">
                Pilih penelaah dari dropdown untuk menambahkannya ke tabel penugasan di bawah.
              </p>
            </div>
            <span
              className={`badge ${overLimit ? 'rejected' : atLimit ? 'approved' : ''}`}
            >
              Terpilih: {selectedIds.length} / {maxReviewers} Penelaah
            </span>
          </div>

          {overLimit && (
            <div className="alert error text-xs">
              Jumlah penelaah terpilih ({selectedIds.length}) melebihi batas maksimal untuk{' '}
              <strong>
                {panelType ?? 'Panel'} - {track}
              </strong>{' '}
              ({maxReviewers} orang). Hapus {selectedIds.length - maxReviewers} penelaah dari tabel.
            </div>
          )}

          <div className="field m-0">
            <select
              id="reviewerPicker"
              value=""
              disabled={atLimit || reviewers.length === 0}
              onChange={(e) => handleSelectFromDropdown(e.target.value)}
            >
              <option value="">
                {reviewers.length === 0
                  ? '-- Tidak ada akun Penelaah aktif --'
                  : atLimit
                    ? `-- Batas maksimal (${maxReviewers}) penelaah telah tercapai --`
                    : showAllPanels || !panelType
                      ? `-- Pilih Penelaah (${unselectedReviewers.length} tersedia) --`
                      : `-- Pilih Penelaah Panel ${panelType} (${matchingPanelReviewers.length} tersedia) --`}
              </option>

              {!showAllPanels && panelType ? (
                matchingPanelReviewers.map((reviewer) => (
                  <option key={reviewer.id} value={reviewer.id}>
                    {reviewer.name} ({reviewer.email})
                  </option>
                ))
              ) : (
                <>
                  {saintekGroup.length > 0 && (
                    <optgroup label="Panel SAINTEK">
                      {saintekGroup.map((reviewer) => (
                        <option key={reviewer.id} value={reviewer.id}>
                          {reviewer.name} ({reviewer.email})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {soshumGroup.length > 0 && (
                    <optgroup label="Panel SOSHUM">
                      {soshumGroup.map((reviewer) => (
                        <option key={reviewer.id} value={reviewer.id}>
                          {reviewer.name} ({reviewer.email})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {uncategorizedGroup.length > 0 && (
                    <optgroup label="Belum Dikategorikan">
                      {uncategorizedGroup.map((reviewer) => (
                        <option key={reviewer.id} value={reviewer.id}>
                          {reviewer.name} ({reviewer.email})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              )}
            </select>

            {panelType && (
              <div className="checkbox-row mt-2">
                <input
                  id="showAllPanels"
                  type="checkbox"
                  checked={showAllPanels}
                  onChange={(e) => setShowAllPanels(e.target.checked)}
                />
                <label htmlFor="showAllPanels" className="text-xs text-(--muted)">
                  Tampilkan juga penelaah dari panel lain &amp; yang belum dikategorikan ({unselectedReviewers.length}{' '}
                  total tersedia)
                </label>
              </div>
            )}

            {!showAllPanels && panelType && matchingPanelReviewers.length === 0 && unselectedReviewers.length > 0 && (
              <p className="text-xs text-(--muted) mt-1.5 m-0">
                Belum ada penelaah lain dengan kategori <strong>{panelType}</strong>. Centang opsi di atas untuk
                memilih dari seluruh penelaah yang terdaftar.
              </p>
            )}
          </div>

          {/* Selected Reviewers Table */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-(--muted) mb-2">
              Daftar Penelaah yang Akan Ditugaskan
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Nama Penelaah</th>
                    <th>Email</th>
                    <th>Kategori Panel</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedReviewers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center text-xs text-(--muted) py-4">
                        Belum ada penelaah dipilih. Pilih penelaah dari dropdown di atas (1 s.d. {maxReviewers}{' '}
                        penelaah).
                      </td>
                    </tr>
                  ) : (
                    selectedReviewers.map((reviewer, index) => (
                      <tr key={reviewer.id}>
                        <td>{index + 1}</td>
                        <td className="font-medium">{reviewer.name}</td>
                        <td>{reviewer.email}</td>
                        <td>
                          <span className="badge">{formatReviewerPanelBadge(reviewer.reviewerPanel)}</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn danger text-xs py-1 px-2.5"
                            onClick={() => handleRemoveReviewer(reviewer.id)}
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="field">
          <label htmlFor="notes">Catatan (opsional)</label>
          <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <button type="submit" className="btn" disabled={isSubmitting || overLimit || selectedIds.length === 0}>
          {isSubmitting ? 'Memproses...' : 'Simpan Klasifikasi & Tugaskan Penelaah'}
        </button>
      </form>
    </div>
  );
}
