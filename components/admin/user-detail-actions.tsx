'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { setUserActive } from '@/app/actions/set-user-active';
import { resetUserPassword } from '@/app/actions/reset-user-password';
import { updateReviewerPanel } from '@/app/actions/update-reviewer-panel';
import { ImpersonateButton } from '@/components/admin/impersonate-button';

export function UserDetailActions({
  userId,
  userName,
  userRole,
  reviewerPanel,
  isActive,
  isSelf,
}: {
  userId: string;
  userName?: string;
  userRole?: string;
  reviewerPanel?: 'SAINTEK' | 'SOSHUM' | null;
  isActive: boolean;
  isSelf: boolean;
}) {
  const router = useRouter();
  const [panelValue, setPanelValue] = useState<'SAINTEK' | 'SOSHUM'>(reviewerPanel ?? 'SAINTEK');
  const [panelSaved, setPanelSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSavePanel() {
    setError(null);
    setPanelSaved(false);
    setIsSubmitting(true);
    const result = await updateReviewerPanel({ userId, reviewerPanel: panelValue });
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setPanelSaved(true);
    router.refresh();
  }

  async function handleToggleActive() {
    setError(null);
    setIsSubmitting(true);
    const result = await setUserActive({ userId, isActive: !isActive });
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  async function handleResetPassword() {
    if (!confirm('Reset kata sandi pengguna ini?')) return;
    setError(null);
    setIsSubmitting(true);
    const result = await resetUserPassword({ userId });
    setIsSubmitting(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setTemporaryPassword(result.temporaryPassword);
  }

  return (
    <div className="card space-y-5">
      <h2>Kelola Akun</h2>
      {error && <div className="alert error">{error}</div>}
      {panelSaved && <div className="alert success">Kategori panel penelaah berhasil diperbarui.</div>}
      {temporaryPassword && (
        <div className="alert success">
          Kata sandi baru (tampil sekali saja, catat sekarang): <code>{temporaryPassword}</code>
        </div>
      )}

      {userRole === 'REVIEWER' && (
        <div className="rounded-xl border border-(--border) bg-(--bg) p-4 space-y-3">
          <div className="field m-0">
            <label htmlFor="detailReviewerPanel">Kategori Panel Penelaah</label>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <select
                id="detailReviewerPanel"
                value={panelValue}
                onChange={(e) => {
                  setPanelValue(e.target.value as 'SAINTEK' | 'SOSHUM');
                  setPanelSaved(false);
                }}
                className="flex-1 min-w-[220px]"
              >
                <option value="SAINTEK">Panel Sains dan Teknologi (SAINTEK)</option>
                <option value="SOSHUM">Panel Sosial dan Humaniora (SOSHUM)</option>
              </select>
              <button type="button" className="btn secondary" disabled={isSubmitting} onClick={handleSavePanel}>
                Simpan Kategori Panel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="action-row items-center gap-3">
        {!isSelf && isActive && userName && userRole && (
          <ImpersonateButton
            targetUserId={userId}
            targetUserName={userName}
            targetUserRole={userRole}
          />
        )}
        <button type="button" className="btn secondary" disabled={isSubmitting} onClick={handleResetPassword}>
          Reset Kata Sandi
        </button>
        <button
          type="button"
          className={isActive ? 'btn danger' : 'btn'}
          disabled={isSubmitting || (isSelf && isActive)}
          onClick={handleToggleActive}
          title={isSelf && isActive ? 'Anda tidak dapat menonaktifkan akun sendiri' : undefined}
        >
          {isActive ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
        </button>
      </div>
    </div>
  );
}
