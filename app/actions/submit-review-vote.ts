'use server';

import { randomUUID } from 'node:crypto';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendAndLogNotification } from '@/lib/notify';
import { addWorkingDays } from '@/lib/working-days';
import { isUploadedFile, persistUpload } from '@/lib/documents';
import { isPdfFileName, isWordFileName } from '@/lib/panel-documents';

const FINAL_DECISION_DEADLINE_DAYS = 5; // Milestone 5 clock, started once all reviewers have voted

const REVIEWER_VOTABLE_STATUSES = [
  'EXEMPTED_PROCESSING',
  'EXPEDITED_ASSIGNED',
  'EXPEDITED_REVIEWING',
  'FULL_BOARD_SCHEDULING',
  'FULL_BOARD_MEETING',
] as const;

type SubmitReviewVoteResult = { success: true; reviewComplete: boolean } | { success: false; error: string };

// Milestone 4 — a single assigned reviewer casts Agree/Disagree across Exempted,
// Expedited, or Full Board tracks, optionally attaching comments and a completed
// review document.
// For EXPEDITED: once every assigned reviewer has voted, the application
// automatically advances to PENDING_FINAL_DECISION and starts Milestone 5 (5 days).
// For EXEMPTED and FULL_BOARD: keeps their track workflow status intact while
// recording all reviewer votes/documents and notifying Chairman upon completion.
export async function submitReviewVote(formData: FormData): Promise<SubmitReviewVoteResult> {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user;

    if (!sessionUser?.id || sessionUser.role !== 'REVIEWER') {
      return { success: false, error: 'Unauthorized: only an assigned Review Team member may vote.' };
    }

    const applicationId = formData.get('applicationId');
    const voteRaw = formData.get('vote');
    const commentsRaw = formData.get('comments');
    const reviewDocument = formData.get('reviewDocument');

    if (typeof applicationId !== 'string' || applicationId.length === 0) {
      return { success: false, error: 'Missing applicationId.' };
    }
    if (voteRaw !== 'AGREE' && voteRaw !== 'DISAGREE') {
      return { success: false, error: 'Pilihan suara telaah tidak valid.' };
    }
    const vote = voteRaw;
    const comments =
      typeof commentsRaw === 'string' && commentsRaw.trim().length > 0 ? commentsRaw.trim().slice(0, 2000) : undefined;

    if (isUploadedFile(reviewDocument)) {
      if (!isPdfFileName(reviewDocument.name) && !isWordFileName(reviewDocument.name)) {
        return {
          success: false,
          error: `Dokumen hasil telaah ("${reviewDocument.name}") harus berformat PDF (.pdf) atau Word (.doc / .docx).`,
        };
      }
    }

    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      include: { chairman: { select: { id: true, name: true, email: true } } },
    });
    if (!application) {
      return { success: false, error: 'Application not found.' };
    }
    if (!REVIEWER_VOTABLE_STATUSES.includes(application.status as (typeof REVIEWER_VOTABLE_STATUSES)[number])) {
      return {
        success: false,
        error: `Application is not currently open for review voting (current status: ${application.status}).`,
      };
    }

    const assignment = await prisma.reviewAssignment.findUnique({
      where: { applicationId_reviewerId: { applicationId, reviewerId: sessionUser.id } },
    });
    if (!assignment) {
      return { success: false, error: 'You are not an assigned reviewer for this application.' };
    }
    if (assignment.vote !== 'PENDING') {
      return { success: false, error: 'You have already submitted your vote for this application.' };
    }

    const persistedDoc = isUploadedFile(reviewDocument)
      ? await persistUpload(reviewDocument, application.applicationNumber, 'REVIEW_DOCUMENT')
      : null;

    const now = new Date();

    const { allVoted: reviewComplete, finalDecisionDeadline } = await prisma.$transaction(
      async (tx) => {
        await tx.reviewAssignment.update({
          where: { id: assignment.id },
          data: { vote, comments, votedAt: now },
        });

        if (persistedDoc) {
          await tx.document.create({
            data: {
              id: randomUUID(),
              applicationId: application.id,
              documentType: persistedDoc.documentType,
              fileName: persistedDoc.fileName,
              filePath: persistedDoc.filePath,
              fileSize: persistedDoc.fileSize,
              mimeType: persistedDoc.mimeType,
              revisionRound: application.revisionRound,
              uploadedById: sessionUser.id,
            },
          });
        }

        const isExpedited = application.track === 'EXPEDITED' || application.status === 'EXPEDITED_ASSIGNED' || application.status === 'EXPEDITED_REVIEWING';

        if (isExpedited && application.status === 'EXPEDITED_ASSIGNED') {
          await tx.application.update({
            where: { id: application.id },
            data: { status: 'EXPEDITED_REVIEWING' },
          });
        }

        const remainingVotes = await tx.reviewAssignment.count({
          where: { applicationId, vote: 'PENDING' },
        });
        const allVoted = remainingVotes === 0;
        let deadline: Date | null = null;

        if (allVoted && isExpedited) {
          deadline = addWorkingDays(now, FINAL_DECISION_DEADLINE_DAYS);
          await tx.application.update({
            where: { id: application.id },
            data: { status: 'PENDING_FINAL_DECISION', finalDecisionDeadline: deadline },
          });
          await tx.applicationStatusHistory.create({
            data: {
              applicationId,
              fromStatus: 'EXPEDITED_REVIEWING',
              toStatus: 'PENDING_FINAL_DECISION',
              actorId: sessionUser.id,
              notes: 'All reviewer votes received.',
              deadlineAt: deadline,
            },
          });
        }

        return { allVoted, finalDecisionDeadline: deadline };
      },
      { maxWait: 15000, timeout: 30000 },
    );

    if (reviewComplete && application.chairman) {
      const deadlineNotice = finalDecisionDeadline
        ? ` Mohon keputusan akhir paling lambat ${finalDecisionDeadline.toLocaleDateString('id-ID')}.`
        : '';
      await sendAndLogNotification({
        applicationId,
        userId: application.chairman.id,
        event: 'REVIEW_COMPLETED',
        to: application.chairman.email,
        subject: `Telaah Selesai - ${application.applicationNumber}`,
        text: `Seluruh Tim Penelaah telah memberikan suara untuk aplikasi ${application.applicationNumber} ("${application.title}").${deadlineNotice}`,
      }).catch((err) => console.error('Notification error (review completed):', err));
    }

    revalidatePath(`/applications/${applicationId}`);
    revalidatePath('/reviewer/assignments');
    return { success: true, reviewComplete };
  } catch (err) {
    console.error('submitReviewVote error:', err);
    return {
      success: false,
      error:
        err instanceof Error
          ? `Gagal mengirim hasil telaah: ${err.message}`
          : 'Terjadi kendala saat mengirim hasil telaah.',
    };
  }
}
