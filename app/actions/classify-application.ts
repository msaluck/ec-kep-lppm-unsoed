'use server';

import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendAndLogNotification } from '@/lib/notify';
import { addWorkingDays } from '@/lib/working-days';
import { getMaxReviewers } from '@/lib/reviewer-rules';

const REVIEW_DEADLINE_DAYS = 10; // Milestone 4 cap, applies to Expedited and Full Board, and assigned reviewer deadlines

const ClassifyApplicationInput = z.object({
  applicationId: z.string().min(1),
  track: z.enum(['EXEMPTED', 'EXPEDITED', 'FULL_BOARD']),
  notes: z.string().max(2000).optional(),
  reviewerIds: z
    .array(z.string().min(1))
    .min(1, 'Minimal 1 penelaah harus dipilih.')
    .max(13, 'Maksimal 13 penelaah dapat ditugaskan.'),
});

const TRACK_STATUS = {
  EXEMPTED: 'EXEMPTED_PROCESSING',
  EXPEDITED: 'EXPEDITED_ASSIGNED',
  FULL_BOARD: 'FULL_BOARD_SCHEDULING',
} as const;

type ClassifyApplicationResult = { success: true } | { success: false; error: string };

// Milestone 3 — Chairman/Secretary classifies a complete application into
// one of three streams (3 working-day deadline to reach this point) and
// assigns reviewers up to the panel+track cap:
//   - SAINTEK: Exempted <= 6, Expedited <= 6, Full Board <= 13
//   - SOSHUM:  Exempted <= 13, Expedited <= 13, Full Board <= 13
export async function classifyApplication(
  input: z.infer<typeof ClassifyApplicationInput>,
): Promise<ClassifyApplicationResult> {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user;

    if (!sessionUser?.id || sessionUser.role !== 'CHAIRMAN') {
      return { success: false, error: 'Unauthorized: only the Chairman/Secretary may classify an application.' };
    }

    const parsed = ClassifyApplicationInput.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' };
    }
    const { applicationId, track, notes, reviewerIds } = parsed.data;
    const uniqueReviewerIds = Array.from(new Set(reviewerIds));

    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      include: { researcher: true },
    });
    if (!application) {
      return { success: false, error: 'Application not found.' };
    }
    if (application.status !== 'FORWARDED_TO_CHAIRMAN') {
      return {
        success: false,
        error: `Application is not awaiting classification (current status: ${application.status}).`,
      };
    }

    const maxReviewers = getMaxReviewers(application.panelType, track);
    if (uniqueReviewerIds.length < 1 || uniqueReviewerIds.length > maxReviewers) {
      return {
        success: false,
        error: `Jumlah penelaah untuk jalur ${track} pada panel ${application.panelType ?? '-'} harus antara 1 hingga ${maxReviewers} orang (dipilih: ${uniqueReviewerIds.length}).`,
      };
    }

    const reviewers = await prisma.user.findMany({
      where: { id: { in: uniqueReviewerIds }, role: 'REVIEWER', isActive: true },
      select: { id: true, name: true, email: true },
    });
    if (reviewers.length !== uniqueReviewerIds.length) {
      return { success: false, error: 'Satu atau lebih penelaah yang dipilih tidak ditemukan atau tidak aktif.' };
    }

    const now = new Date();
    const nextStatus = TRACK_STATUS[track];
    const reviewDeadline = track === 'EXEMPTED' ? null : addWorkingDays(now, REVIEW_DEADLINE_DAYS);
    const assignmentDeadline = reviewDeadline ?? addWorkingDays(now, REVIEW_DEADLINE_DAYS);

    await prisma.$transaction(
      async (tx) => {
        await tx.application.update({
          where: { id: application.id },
          data: {
            status: nextStatus,
            track,
            chairmanId: sessionUser.id,
            classifiedAt: now,
            reviewDeadline,
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: application.id,
            fromStatus: application.status,
            toStatus: nextStatus,
            actorId: sessionUser.id,
            notes,
            deadlineAt: reviewDeadline,
          },
        });

        await tx.reviewAssignment.createMany({
          data: reviewers.map((reviewer) => ({
            applicationId: application.id,
            reviewerId: reviewer.id,
            deadline: assignmentDeadline,
          })),
        });
      },
      { maxWait: 15000, timeout: 30000 },
    );

    const researcherMessage = {
      EXEMPTED: `Aplikasi Anda (${application.applicationNumber}) diklasifikasikan sebagai EXEMPTED dan sedang diproses untuk penerbitan surat keterangan bebas kaji etik serta penelaahan.`,
      EXPEDITED: `Aplikasi Anda (${application.applicationNumber}) diklasifikasikan sebagai EXPEDITED dan sedang ditelaah oleh Tim Penelaah, paling lambat ${assignmentDeadline.toLocaleDateString('id-ID')}.`,
      FULL_BOARD: `Aplikasi Anda (${application.applicationNumber}) diklasifikasikan sebagai FULL BOARD dan akan dijadwalkan Rapat Pleno, paling lambat ${assignmentDeadline.toLocaleDateString('id-ID')}.`,
    }[track];

    await Promise.all([
      sendAndLogNotification({
        applicationId: application.id,
        userId: application.researcherId,
        event: 'CLASSIFIED',
        to: application.researcher.email,
        subject: `Klasifikasi Aplikasi - ${application.applicationNumber}`,
        text: researcherMessage,
      }).catch((err) => console.error('Notification error (classified researcher):', err)),
      ...reviewers.map((reviewer) =>
        sendAndLogNotification({
          applicationId: application.id,
          userId: reviewer.id,
          event: 'REVIEWER_ASSIGNED',
          to: reviewer.email,
          subject: `Penugasan Telaah (${track}) - ${application.applicationNumber}`,
          text: `Anda ditugaskan sebagai Tim Penelaah (${track}) untuk aplikasi ${application.applicationNumber} ("${application.title}"). Batas waktu telaah: ${assignmentDeadline.toLocaleDateString('id-ID')}.`,
        }).catch((err) => console.error('Notification error (reviewer assigned):', err)),
      ),
    ]);

    revalidatePath(`/applications/${application.id}`);
    revalidatePath('/chairman/queue');
    revalidatePath('/reviewer/assignments');
    return { success: true };
  } catch (err) {
    console.error('classifyApplication error:', err);
    return {
      success: false,
      error: err instanceof Error ? `Gagal menyimpan klasifikasi: ${err.message}` : 'Terjadi kendala saat klasifikasi.',
    };
  }
}
