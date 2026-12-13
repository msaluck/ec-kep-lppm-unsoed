import { requireRole } from '@/lib/require-session';
import { prisma } from '@/lib/prisma';
import { PageShell } from '@/components/layout/page-shell';
import { SubmissionCounterManager } from '@/components/admin/submission-counter-manager';

export const metadata = {
  title: 'Penomoran Pengajuan - EC-KEP LPPM Unsoed',
  description: 'Pengaturan nomor antrean pengajuan Panel SAINTEK dan SOSHUM',
};

export default async function AdminNumberingPage() {
  await requireRole(['ADMIN']);

  const [counters, lastSaintek, lastSoshum] = await Promise.all([
    prisma.submissionCounter.findMany(),
    prisma.application.findFirst({
      where: { panelType: 'SAINTEK' },
      orderBy: { submittedAt: 'desc' },
      select: { applicationNumber: true },
    }),
    prisma.application.findFirst({
      where: { panelType: 'SOSHUM' },
      orderBy: { submittedAt: 'desc' },
      select: { applicationNumber: true },
    }),
  ]);

  const saintekCounter = counters.find((c) => c.panelType === 'SAINTEK');
  const soshumCounter = counters.find((c) => c.panelType === 'SOSHUM');

  return (
    <PageShell title="Penomoran Pengajuan (SAINTEK & SOSHUM)">
      <SubmissionCounterManager
        initialSaintekNext={saintekCounter?.nextNumber ?? 1}
        initialSoshumNext={soshumCounter?.nextNumber ?? 1}
        lastSaintekNumber={lastSaintek?.applicationNumber ?? null}
        lastSoshumNumber={lastSoshum?.applicationNumber ?? null}
      />
    </PageShell>
  );
}
