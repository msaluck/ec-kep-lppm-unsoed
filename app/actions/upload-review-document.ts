'use server';

import { randomUUID } from 'node:crypto';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isUploadedFile, persistUpload } from '@/lib/documents';
import { isPdfFileName, isWordFileName } from '@/lib/panel-documents';

type UploadReviewDocumentResult = { success: true } | { success: false; error: string };

// Allows an assigned reviewer to upload or add a review document after
// submitting their vote (or while the application is still under decision).
export async function uploadReviewDocument(formData: FormData): Promise<UploadReviewDocumentResult> {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user;

    if (!sessionUser?.id || sessionUser.role !== 'REVIEWER') {
      return { success: false, error: 'Unauthorized: only an assigned reviewer may upload a review document.' };
    }

    const applicationId = formData.get('applicationId');
    const file = formData.get('reviewDocument');

    if (typeof applicationId !== 'string' || applicationId.length === 0) {
      return { success: false, error: 'Missing applicationId.' };
    }
    if (!isUploadedFile(file)) {
      return { success: false, error: 'Berkas dokumen hasil telaah wajib dipilih.' };
    }
    if (!isPdfFileName(file.name) && !isWordFileName(file.name)) {
      return {
        success: false,
        error: `Dokumen hasil telaah ("${file.name}") harus berformat PDF (.pdf) atau Word (.doc / .docx).`,
      };
    }

    const application = await prisma.application.findUnique({
      where: { id: applicationId },
    });
    if (!application) {
      return { success: false, error: 'Aplikasi tidak ditemukan.' };
    }
    if (application.status === 'APPROVED' || application.status === 'REJECTED') {
      return {
        success: false,
        error: 'Dokumen hasil telaah tidak dapat ditambahkan setelah keputusan akhir diterbitkan.',
      };
    }

    const assignment = await prisma.reviewAssignment.findUnique({
      where: { applicationId_reviewerId: { applicationId, reviewerId: sessionUser.id } },
    });
    if (!assignment) {
      return { success: false, error: 'Anda bukan penelaah yang ditugaskan untuk aplikasi ini.' };
    }

    const saved = await persistUpload(file, application.applicationNumber, 'REVIEW_DOCUMENT');

    await prisma.document.create({
      data: {
        id: randomUUID(),
        applicationId: application.id,
        documentType: saved.documentType,
        fileName: saved.fileName,
        filePath: saved.filePath,
        fileSize: saved.fileSize,
        mimeType: saved.mimeType,
        revisionRound: application.revisionRound,
        uploadedById: sessionUser.id,
      },
    });

    revalidatePath(`/applications/${application.id}`);
    return { success: true };
  } catch (err) {
    console.error('uploadReviewDocument error:', err);
    return {
      success: false,
      error:
        err instanceof Error
          ? `Gagal mengunggah dokumen hasil telaah: ${err.message}`
          : 'Terjadi kendala saat mengunggah dokumen hasil telaah.',
    };
  }
}
