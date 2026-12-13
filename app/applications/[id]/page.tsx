import { getServerSession } from 'next-auth';
import { notFound, redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PageShell } from '@/components/layout/page-shell';
import { StatusBadge } from '@/components/applications/status-badge';
import { DeadlineBadge } from '@/components/applications/deadline-badge';
import { DocumentsList } from '@/components/applications/documents-list';
import { StatusTimeline } from '@/components/applications/status-timeline';
import { getCurrentDeadline } from '@/lib/current-deadline';
import { PANEL_TYPE_LABELS, TRACK_LABELS, VOTE_LABELS } from '@/lib/status-labels';
import {
  DEFAULT_REVIEW_TEMPLATE_CONTENT,
  getSiteContent,
  type ReviewTemplateContent,
} from '@/lib/site-content';
import { formatReviewerPanelBadge } from '@/lib/reviewer-rules';
import { CompletenessForm } from '@/components/applications/actions/completeness-form';
import { ClassifyForm } from '@/components/applications/actions/classify-form';
import { ExemptionApprovalForm } from '@/components/applications/actions/exemption-approval-form';
import { ScheduleMeetingForm } from '@/components/applications/actions/schedule-meeting-form';
import { CompleteMeetingForm } from '@/components/applications/actions/complete-meeting-form';
import { FinalDecisionForm } from '@/components/applications/actions/final-decision-form';
import { VoteForm } from '@/components/applications/actions/vote-form';
import { UploadReviewDocumentForm } from '@/components/applications/actions/upload-review-document-form';
import { ResubmitRevisionForm } from '@/components/applications/actions/resubmit-revision-form';
import { ResubmitIncompleteForm } from '@/components/applications/actions/resubmit-incomplete-form';
import { AddDocumentForm } from '@/components/applications/actions/add-document-form';
import { ApplicationMessages } from '@/components/applications/application-messages';

const FINAL_DECISION_STATUSES = ['PENDING_FINAL_DECISION', 'REVISION_1_SUBMITTED', 'REVISION_2_SUBMITTED'];
const REVIEWER_VOTING_STATUSES = [
  'EXEMPTED_PROCESSING',
  'EXPEDITED_ASSIGNED',
  'EXPEDITED_REVIEWING',
  'FULL_BOARD_SCHEDULING',
  'FULL_BOARD_MEETING',
];

export default async function ApplicationDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { submitted?: string; revised?: string; resubmitted?: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect('/login');
  }

  const application = await prisma.application.findUnique({
    where: { id: params.id },
    include: {
      researcher: true,
      chairman: true,
      secretariatCheckedBy: true,
      documents: { orderBy: { uploadedAt: 'desc' } },
      statusHistory: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { name: true } } } },
      reviewAssignments: {
        include: {
          reviewer: { select: { id: true, name: true, email: true, reviewerPanel: true } },
        },
      },
      plenaryMeeting: { include: { participants: { include: { user: { select: { name: true } } } } } },
      messages: {
        orderBy: { createdAt: 'asc' },
        include: { sender: { select: { id: true, name: true, role: true } } },
      },
    },
  });

  if (!application) {
    notFound();
  }

  const { role, id: userId } = session.user;
  const myAssignment = application.reviewAssignments.find((a) => a.reviewerId === userId);

  const isAuthorized =
    (role === 'RESEARCHER' && application.researcherId === userId) ||
    role === 'SECRETARIAT' ||
    role === 'CHAIRMAN' ||
    (role === 'REVIEWER' && Boolean(myAssignment));

  if (!isAuthorized) {
    notFound();
  }

  const deadlineInfo = getCurrentDeadline(application);
  const canManageDocuments =
    role === 'RESEARCHER' &&
    application.researcherId === userId &&
    (application.status === 'SUBMITTED' || application.status === 'RETURNED_INCOMPLETE');
  const latestReturnEntry = [...application.statusHistory]
    .reverse()
    .find((entry) => entry.toStatus === 'RETURNED_INCOMPLETE');

  const reviewTemplate =
    role === 'REVIEWER'
      ? await getSiteContent<ReviewTemplateContent>('review-template', DEFAULT_REVIEW_TEMPLATE_CONTENT)
      : null;
  const reviewerTemplateUrl =
    application.panelType === 'SOSHUM'
      ? reviewTemplate?.soshumTemplateUrl
      : reviewTemplate?.saintekTemplateUrl;

  let actionPanel: React.ReactNode = null;

  if (role === 'SECRETARIAT' && application.status === 'SUBMITTED') {
    actionPanel = <CompletenessForm applicationId={application.id} />;
  } else if (role === 'CHAIRMAN' && application.status === 'FORWARDED_TO_CHAIRMAN') {
    const reviewers = await prisma.user.findMany({
      where: { role: 'REVIEWER', isActive: true },
      select: { id: true, name: true, email: true, reviewerPanel: true },
      orderBy: [{ reviewerPanel: 'asc' }, { name: 'asc' }],
    });
    actionPanel = (
      <ClassifyForm applicationId={application.id} panelType={application.panelType} reviewers={reviewers} />
    );
  } else if (role === 'CHAIRMAN' && application.status === 'EXEMPTED_PROCESSING') {
    actionPanel = <ExemptionApprovalForm applicationId={application.id} />;
  } else if ((role === 'CHAIRMAN' || role === 'SECRETARIAT') && application.status === 'FULL_BOARD_SCHEDULING') {
    const internalMembers = await prisma.user.findMany({
      where: { role: { in: ['CHAIRMAN', 'REVIEWER', 'SECRETARIAT'] }, isActive: true },
      select: { id: true, name: true, email: true, role: true, reviewerPanel: true },
      orderBy: { name: 'asc' },
    });
    actionPanel = (
      <ScheduleMeetingForm
        applicationId={application.id}
        internalMembers={internalMembers}
        initialSelectedIds={application.reviewAssignments.map((a) => a.reviewerId)}
      />
    );
  } else if ((role === 'CHAIRMAN' || role === 'SECRETARIAT') && application.status === 'FULL_BOARD_MEETING') {
    actionPanel = <CompleteMeetingForm applicationId={application.id} />;
  } else if (role === 'CHAIRMAN' && FINAL_DECISION_STATUSES.includes(application.status)) {
    actionPanel = <FinalDecisionForm applicationId={application.id} />;
  } else if (
    role === 'REVIEWER' &&
    REVIEWER_VOTING_STATUSES.includes(application.status) &&
    myAssignment?.vote === 'PENDING'
  ) {
    actionPanel = (
      <VoteForm
        applicationId={application.id}
        templateUrl={reviewerTemplateUrl}
        templateInstructions={reviewTemplate?.instructions}
      />
    );
  } else if (role === 'REVIEWER' && myAssignment && myAssignment.vote !== 'PENDING') {
    const myReviewDocs = application.documents
      .filter((doc) => doc.documentType === 'REVIEW_DOCUMENT' && doc.uploadedById === userId)
      .map((doc) => ({
        id: doc.id,
        fileName: doc.fileName,
        uploadedAt: doc.uploadedAt.toLocaleDateString('id-ID'),
      }));
    const canUploadAfterVote = application.status !== 'APPROVED' && application.status !== 'REJECTED';
    actionPanel = (
      <UploadReviewDocumentForm
        applicationId={application.id}
        voteLabel={VOTE_LABELS[myAssignment.vote]}
        comments={myAssignment.comments}
        uploadedDocs={myReviewDocs}
        canUpload={canUploadAfterVote}
        templateUrl={reviewerTemplateUrl}
      />
    );
  } else if (role === 'RESEARCHER' && application.status === 'RETURNED_INCOMPLETE') {
    actionPanel = (
      <ResubmitIncompleteForm
        applicationId={application.id}
        panelType={application.panelType ?? 'SAINTEK'}
        returnNotes={latestReturnEntry?.notes}
        existingUrls={{
          saintekFormUrl: application.saintekFormUrl,
          soshumFormUrl: application.soshumFormUrl,
          proposalUrl: application.proposalUrl,
          leaderStatementUrl: application.leaderStatementUrl,
          conflictOfInterestUrl: application.conflictOfInterestUrl,
          informedConsentUrl: application.informedConsentUrl,
          researchInstrumentUrl: application.researchInstrumentUrl,
          supportingDocumentUrl: application.supportingDocumentUrl,
        }}
        existingDocuments={application.documents.map((doc) => ({
          id: doc.id,
          documentType: doc.documentType,
          fileName: doc.fileName,
        }))}
      />
    );
  } else if (role === 'RESEARCHER' && application.status === 'REVISION_REQUIRED') {
    actionPanel = <ResubmitRevisionForm applicationId={application.id} round={application.revisionRound} />;
  }

  return (
    <PageShell title={`${application.applicationNumber} - ${application.title}`}>
      {searchParams?.submitted === '1' && (
        <div className="alert success mb-6 flex items-start gap-3 p-4 rounded-xl border border-(--success) bg-(--success-bg) shadow-xs">
          <svg className="h-6 w-6 text-(--success) shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div>
            <h3 className="text-base font-bold text-(--success)">Pengajuan Proposal Berhasil Dikirim!</h3>
            <p className="text-sm text-(--success)/90 mt-1 leading-relaxed">
              Aplikasi Anda telah resmi terdaftar dengan nomor <strong>{application.applicationNumber}</strong>.
              Berkas saat ini sedang dalam antrean pemeriksaan kelengkapan administrasi oleh Sekretariat KEP (batas waktu maksimal 2 hari kerja).
            </p>
          </div>
        </div>
      )}

      {searchParams?.resubmitted === '1' && (
        <div className="alert success mb-6 flex items-start gap-3 p-4 rounded-xl border border-(--success) bg-(--success-bg) shadow-xs">
          <svg className="h-6 w-6 text-(--success) shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div>
            <h3 className="text-base font-bold text-(--success)">Berkas Berhasil Diajukan Kembali!</h3>
            <p className="text-sm text-(--success)/90 mt-1 leading-relaxed">
              Kelengkapan berkas untuk aplikasi <strong>{application.applicationNumber}</strong> telah dikirim ulang ke
              Sekretariat KEP untuk pemeriksaan ulang (maksimal 2 hari kerja).
            </p>
          </div>
        </div>
      )}

      {searchParams?.revised === '1' && (
        <div className="alert success mb-6 flex items-start gap-3 p-4 rounded-xl border border-(--success) bg-(--success-bg) shadow-xs">
          <svg className="h-6 w-6 text-(--success) shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div>
            <h3 className="text-base font-bold text-(--success)">Dokumen Perbaikan Revisi Berhasil Dikirim!</h3>
            <p className="text-sm text-(--success)/90 mt-1 leading-relaxed">
              Berkas perbaikan untuk nomor aplikasi <strong>{application.applicationNumber}</strong> telah berhasil disimpan.
              Ketua KEP dan tim penelaah akan segera meninjau kembali perbaikan Anda.
            </p>
          </div>
        </div>
      )}

      {role === 'RESEARCHER' && application.status === 'RETURNED_INCOMPLETE' && (
        <div className="alert error mb-6 flex items-start gap-3 p-4 rounded-xl border border-(--error) bg-(--error-bg) shadow-xs">
          <div>
            <h3 className="text-base font-bold text-(--error)">
              Berkas Dikembalikan oleh Sekretariat (Tidak Lengkap)
            </h3>
            {latestReturnEntry?.notes && (
              <p className="text-sm text-(--text) mt-1 whitespace-pre-line">
                <strong>Catatan Sekretariat:</strong> {latestReturnEntry.notes}
              </p>
            )}
            <p className="text-xs text-(--muted) mt-1.5 leading-relaxed">
              Silakan unggah ulang atau lengkapi berkas pada panel <strong>Lengkapi &amp; Ajukan Kembali ke Sekretariat</strong>{' '}
              di bawah ini, lalu tekan tombol kirim ulang.
            </p>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Informasi Aplikasi</h2>
        <dl className="detail-grid">
          <dt>Status</dt>
          <dd>
            <StatusBadge status={application.status} />
          </dd>
          <dt>Panel</dt>
          <dd>{application.panelType ? PANEL_TYPE_LABELS[application.panelType] : '-'}</dd>
          <dt>Jalur</dt>
          <dd>{application.track ? TRACK_LABELS[application.track] : '-'}</dd>
          <dt>Peneliti</dt>
          <dd>{application.researcher.name}</dd>
          <dt>Institusi</dt>
          <dd>{application.institution ?? application.researcher.institution ?? '-'}</dd>
          <dt>Jenis Penelitian / Kegiatan</dt>
          <dd>{application.researchType ?? '-'}</dd>
          <dt>Tanggal Pengajuan</dt>
          <dd>{application.submittedAt.toLocaleDateString('id-ID')}</dd>
          <dt>Batas Waktu Saat Ini</dt>
          <dd>{deadlineInfo && <DeadlineBadge deadline={deadlineInfo.deadline} label={deadlineInfo.label} />}</dd>
          <dt>Revisi</dt>
          <dd>{application.revisionRound || '-'}</dd>
        </dl>
      </div>

      {application.panelType && (
        <div className="card">
          <h2>
            Kelengkapan {application.panelType === 'SAINTEK' ? 'Panel Sains dan Teknologi' : 'Panel Sosial dan Humaniora'}
          </h2>
          <dl className="detail-grid">
            <dt>Nama Pengusul/Ketua Peneliti/Kegiatan Ilmiah</dt>
            <dd>{application.proposerName ?? '-'}</dd>
          </dl>
          <ul>
            {application.saintekFormUrl && (
              <li>
                <a href={application.saintekFormUrl} target="_blank" rel="noreferrer">
                  Formulir Aplikasi Saintek (Word)
                </a>
              </li>
            )}
            {application.soshumFormUrl && (
              <li>
                <a href={application.soshumFormUrl} target="_blank" rel="noreferrer">
                  Formulir Aplikasi Telaah Etik (Word)
                </a>
              </li>
            )}
            {application.proposalUrl && (
              <li>
                <a href={application.proposalUrl} target="_blank" rel="noreferrer">
                  Proposal Penelitian (Pdf)
                </a>
              </li>
            )}
            {application.leaderStatementUrl && (
              <li>
                <a href={application.leaderStatementUrl} target="_blank" rel="noreferrer">
                  Formulir Pernyataan Ketua Peneliti/Kegiatan Ilmiah (Pdf)
                </a>
              </li>
            )}
            {application.conflictOfInterestUrl && (
              <li>
                <a href={application.conflictOfInterestUrl} target="_blank" rel="noreferrer">
                  Formulir Pernyataan Ketua Peneliti/Kegiatan Ilmiah terkait Konflik Kepentingan (Pdf)
                </a>
              </li>
            )}
            {application.informedConsentUrl && (
              <li>
                <a href={application.informedConsentUrl} target="_blank" rel="noreferrer">
                  Lembar Informed Consent (Pdf)
                </a>
              </li>
            )}
            {application.researchInstrumentUrl && (
              <li>
                <a href={application.researchInstrumentUrl} target="_blank" rel="noreferrer">
                  Instrumen Penelitian (Pdf)
                </a>
              </li>
            )}
            {application.supportingDocumentUrl && (
              <li>
                <a href={application.supportingDocumentUrl} target="_blank" rel="noreferrer">
                  Dokumen Pendukung (Pdf)
                </a>
              </li>
            )}
          </ul>
        </div>
      )}

      {actionPanel}

      {(role === 'RESEARCHER' || role === 'SECRETARIAT' || role === 'CHAIRMAN') && (
        <ApplicationMessages
          applicationId={application.id}
          currentUserId={userId}
          currentUserRole={role}
          messages={application.messages.map((m) => ({
            id: m.id,
            content: m.content,
            attachmentName: m.attachmentName,
            createdAt: m.createdAt.toLocaleString('id-ID'),
            sender: m.sender,
          }))}
        />
      )}

      {application.reviewAssignments.length > 0 && (
        <div className="card">
          <h2>Tim Penelaah</h2>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Kategori Panel</th>
                  <th>Suara</th>
                  <th>Komentar</th>
                  <th>Dokumen Telaah</th>
                </tr>
              </thead>
              <tbody>
                {application.reviewAssignments.map((assignment) => {
                  const reviewerDocs = application.documents.filter(
                    (doc) => doc.documentType === 'REVIEW_DOCUMENT' && doc.uploadedById === assignment.reviewerId,
                  );
                  return (
                    <tr key={assignment.id}>
                      <td>{assignment.reviewer.name}</td>
                      <td>
                        <span className="badge">{formatReviewerPanelBadge(assignment.reviewer.reviewerPanel)}</span>
                      </td>
                      <td>{VOTE_LABELS[assignment.vote]}</td>
                      <td>{assignment.comments ?? '-'}</td>
                      <td>
                        {reviewerDocs.length === 0 ? (
                          '-'
                        ) : (
                          <ul className="list-none p-0 m-0 space-y-1">
                            {reviewerDocs.map((doc) => (
                              <li key={doc.id}>
                                <a href={`/api/documents/${doc.id}`} target="_blank" rel="noreferrer">
                                  {doc.fileName}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {application.plenaryMeeting && (
        <div className="card">
          <h2>Rapat Pleno</h2>
          <p>
            {application.plenaryMeeting.scheduledAt.toLocaleString('id-ID')}
            {application.plenaryMeeting.location ? ` - ${application.plenaryMeeting.location}` : ''}
          </p>
          <ul>
            {application.plenaryMeeting.participants.map((participant) => (
              <li key={participant.id}>
                {participant.isExternal
                  ? `${participant.externalName} (${participant.externalInstitution ?? 'Eksternal'})`
                  : participant.user?.name}
              </li>
            ))}
          </ul>
          {application.plenaryMeeting.minutesNotes && <p>{application.plenaryMeeting.minutesNotes}</p>}
        </div>
      )}

      <div className="card">
        <h2>Dokumen</h2>
        <DocumentsList documents={application.documents} deletable={canManageDocuments} />
      </div>

      {canManageDocuments && <AddDocumentForm applicationId={application.id} panelType={application.panelType} />}

      <div className="card">
        <h2>Riwayat Status</h2>
        <StatusTimeline entries={application.statusHistory} />
      </div>
    </PageShell>
  );
}
