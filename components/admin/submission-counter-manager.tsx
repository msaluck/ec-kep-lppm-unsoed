'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { PanelType } from '@prisma/client';
import { updateSubmissionCounter } from '@/app/actions/update-submission-counter';
import { formatApplicationNumber } from '@/lib/application-number';

type PanelCounterProps = {
  initialSaintekNext: number;
  initialSoshumNext: number;
  lastSaintekNumber: string | null;
  lastSoshumNumber: string | null;
};

export function SubmissionCounterManager({
  initialSaintekNext,
  initialSoshumNext,
  lastSaintekNumber,
  lastSoshumNumber,
}: PanelCounterProps) {
  const router = useRouter();
  const [saintekNext, setSaintekNext] = useState<string>(String(initialSaintekNext));
  const [soshumNext, setSoshumNext] = useState<string>(String(initialSoshumNext));
  const [savingPanel, setSavingPanel] = useState<PanelType | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function handleSave(panelType: PanelType) {
    setFeedback(null);
    const raw = panelType === 'SAINTEK' ? saintekNext : soshumNext;
    const parsedNum = Number.parseInt(raw, 10);

    if (!Number.isInteger(parsedNum) || parsedNum < 1) {
      setFeedback({ type: 'error', text: 'Nomor antrean berikutnya harus berupa bilangan bulat minimal 1.' });
      return;
    }

    setSavingPanel(panelType);
    const res = await updateSubmissionCounter({ panelType, nextNumber: parsedNum });
    setSavingPanel(null);

    if (!res.success) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    const preview = formatApplicationNumber(panelType, parsedNum);
    setFeedback({
      type: 'success',
      text: `Nomor antrean berikutnya untuk panel ${panelType} berhasil disimpan menjadi ${parsedNum} (Pratinjau: ${preview}).`,
    });
    router.refresh();
  }

  const parsedSaintek = Number.parseInt(saintekNext, 10);
  const saintekPreview =
    Number.isInteger(parsedSaintek) && parsedSaintek >= 1
      ? formatApplicationNumber('SAINTEK', parsedSaintek)
      : '-';

  const parsedSoshum = Number.parseInt(soshumNext, 10);
  const soshumPreview =
    Number.isInteger(parsedSoshum) && parsedSoshum >= 1
      ? formatApplicationNumber('SOSHUM', parsedSoshum)
      : '-';

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-(--border) bg-(--surface) p-4 text-sm text-(--muted) leading-relaxed">
        Atur angka awal/berikutnya secara terpisah untuk masing-masing panel. Setiap kali pengusul mengirimkan
        pengajuan baru, nomor antrean pada panel terkait akan terpakai dan otomatis bertambah <strong>+1</strong>.
      </div>

      {feedback && (
        <div className={`alert ${feedback.type === 'success' ? 'success' : 'error'}`}>
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* SAINTEK */}
        <div className="card space-y-4">
          <div className="border-b border-(--border) pb-3">
            <h2 className="m-0">Panel SAINTEK</h2>
            <p className="text-xs text-(--muted) mt-1 m-0">
              Format: <code>{'{nomor}/{bulan}/KEPST/{tahun}'}</code> (contoh: <code>100/10/KEPST/2026</code>)
            </p>
          </div>

          <div className="field">
            <label htmlFor="saintekNext">Nomor Antrean Berikutnya (SAINTEK)</label>
            <input
              id="saintekNext"
              type="number"
              min={1}
              step={1}
              value={saintekNext}
              onChange={(e) => setSaintekNext(e.target.value)}
            />
          </div>

          <div className="rounded-xl border border-(--border) bg-(--bg) p-3 text-xs space-y-1">
            <div>
              <span className="text-(--muted)">Pratinjau nomor pengajuan berikutnya:</span>{' '}
              <strong className="text-(--text)">{saintekPreview}</strong>
            </div>
            <div>
              <span className="text-(--muted)">Pengajuan SAINTEK terakhir tercatat:</span>{' '}
              <strong className="text-(--text)">{lastSaintekNumber ?? 'Belum ada'}</strong>
            </div>
          </div>

          <button
            type="button"
            className="btn"
            disabled={savingPanel !== null}
            onClick={() => handleSave('SAINTEK')}
          >
            {savingPanel === 'SAINTEK' ? 'Menyimpan...' : 'Simpan Nomor SAINTEK'}
          </button>
        </div>

        {/* SOSHUM */}
        <div className="card space-y-4">
          <div className="border-b border-(--border) pb-3">
            <h2 className="m-0">Panel SOSHUM</h2>
            <p className="text-xs text-(--muted) mt-1 m-0">
              Format: <code>{'{nomor}/KEPSH/{bulan-romawi}/{tahun}'}</code> (contoh: <code>96/KEPSH/XI/2026</code>)
            </p>
          </div>

          <div className="field">
            <label htmlFor="soshumNext">Nomor Antrean Berikutnya (SOSHUM)</label>
            <input
              id="soshumNext"
              type="number"
              min={1}
              step={1}
              value={soshumNext}
              onChange={(e) => setSoshumNext(e.target.value)}
            />
          </div>

          <div className="rounded-xl border border-(--border) bg-(--bg) p-3 text-xs space-y-1">
            <div>
              <span className="text-(--muted)">Pratinjau nomor pengajuan berikutnya:</span>{' '}
              <strong className="text-(--text)">{soshumPreview}</strong>
            </div>
            <div>
              <span className="text-(--muted)">Pengajuan SOSHUM terakhir tercatat:</span>{' '}
              <strong className="text-(--text)">{lastSoshumNumber ?? 'Belum ada'}</strong>
            </div>
          </div>

          <button
            type="button"
            className="btn"
            disabled={savingPanel !== null}
            onClick={() => handleSave('SOSHUM')}
          >
            {savingPanel === 'SOSHUM' ? 'Menyimpan...' : 'Simpan Nomor SOSHUM'}
          </button>
        </div>
      </div>
    </div>
  );
}
