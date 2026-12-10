import Link from 'next/link';
import { requireRole } from '@/lib/require-session';
import { prisma } from '@/lib/prisma';
import { PageShell } from '@/components/layout/page-shell';
import { DeadlineBadge } from '@/components/applications/deadline-badge';
import { StatusBadge } from '@/components/applications/status-badge';
import { PAGE_SIZE, Pagination, parsePage } from '@/components/layout/pagination';
import { VOTE_LABELS } from '@/lib/status-labels';

export default async function ReviewerAssignmentsPage({ searchParams }: { searchParams: { page?: string } }) {
  const session = await requireRole(['REVIEWER']);
  const page = parsePage(searchParams.page);

  const [assignments, total, completedAssignments] = await Promise.all([
    prisma.reviewAssignment.findMany({
      where: { reviewerId: session.user.id, vote: 'PENDING' },
      include: { application: true },
      orderBy: { deadline: 'asc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.reviewAssignment.count({ where: { reviewerId: session.user.id, vote: 'PENDING' } }),
    prisma.reviewAssignment.findMany({
      where: { reviewerId: session.user.id, vote: { not: 'PENDING' } },
      include: { application: true },
      orderBy: { votedAt: 'desc' },
      take: 20,
    }),
  ]);

  return (
    <PageShell title="Penugasan Telaah Saya">
      {assignments.length === 0 ? (
        <div className="empty-state">Tidak ada penugasan telaah yang menunggu suara Anda.</div>
      ) : (
        <>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nomor</th>
                  <th>Judul</th>
                  <th>Batas Waktu</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((assignment) => (
                  <tr key={assignment.id}>
                    <td>
                      <Link href={`/applications/${assignment.applicationId}`}>
                        {assignment.application.applicationNumber}
                      </Link>
                    </td>
                    <td>{assignment.application.title}</td>
                    <td>
                      <DeadlineBadge deadline={assignment.deadline} label="Batas Telaah" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} total={total} basePath="/reviewer/assignments" />
        </>
      )}

      {completedAssignments.length > 0 && (
        <div className="card mt-6">
          <h2>Riwayat Penugasan Selesai</h2>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nomor</th>
                  <th>Judul</th>
                  <th>Suara Saya</th>
                  <th>Status Aplikasi</th>
                </tr>
              </thead>
              <tbody>
                {completedAssignments.map((assignment) => (
                  <tr key={assignment.id}>
                    <td>
                      <Link href={`/applications/${assignment.applicationId}`}>
                        {assignment.application.applicationNumber}
                      </Link>
                    </td>
                    <td>{assignment.application.title}</td>
                    <td>{VOTE_LABELS[assignment.vote]}</td>
                    <td>
                      <StatusBadge status={assignment.application.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PageShell>
  );
}
