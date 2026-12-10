'use server';

import { randomUUID } from 'node:crypto';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendAndLogNotification } from '@/lib/notify';
import { isUploadedFile, persistUpload } from '@/lib/documents';
import { addWorkingDays } from '@/lib/working-days';
import {
  getPanelDocumentFields,
  isValidFormat,
  normalizeExternalUrl,
  type PanelUrlFieldKey,
} from '@/lib/panel-documents';

const SECRETARIAT_CHECK_DEADLINE_DAYS = 2;

type ResubmitIncompleteResult = { success: true } | { success: false; error: string };

// Resubmits an application previously marked RETURNED_INCOMPLETE by Secretariat.
// Allows uploading/re-uploading panel documents and/or updating cloud URLs, then
// returns the application to SUBMITTED with a fresh 2-working-day Secretariat clock.
export async function resubmitIncomplete(formData: FormData): Promise<ResubmitIncompleteResult> {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user;

    if (!sessionUser?.id || sessionUser.role !== 'RESEARCHER') {
      return {
        success: false,
        error: 'Unauthorized: only the submitting researcher may resubmit an application.',
      };
    }

    const applicationId = formData.get('applicationId');
    const responseNotes = formData.get('responseNotes');

    if (typeof applicationId !== 'string' || applicationId.length === 0) {
      return { success: false, error: 'Missing applicationId.' };
    }

    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      include: { documents: true, researcher: true },
    });

    if (!application) {
      return { success: false, error: 'Aplikasi tidak ditemukan.' };
    }
    if (application.researcherId !== sessionUser.id) {
      return { success: false, error: 'Anda hanya dapat mengajukan ulang aplikasi milik Anda sendiri.' };
    }
    if (application.status !== 'RETURNED_INCOMPLETE') {
      return {
        success: false,
        error: `Aplikasi tidak sedang dalam status dikembalikan oleh Sekretariat (status saat ini: ${application.status}).`,
      };
    }

    const panelType = application.panelType ?? 'SAINTEK';
    const activeFields = getPanelDocumentFields(panelType);

    const pendingUploads: Array<{
      file: File;
      fieldKey: PanelUrlFieldKey;
      documentType: (typeof activeFields)[number]['documentType'];
    }> = [];
    const submittedUrls: Partial<Record<PanelUrlFieldKey, string | null>> = {};

    for (const field of activeFields) {
      const entries = formData.getAll(field.fileInputName);
      for (const entry of entries) {
        if (isUploadedFile(entry)) {
          if (!isValidFormat(entry.name, field.format)) {
            return {
              success: false,
              error:
                field.format === 'WORD'
                  ? `Berkas "${entry.name}" pada ${field.label} harus berformat Word (.doc / .docx).`
                  : `Berkas "${entry.name}" pada ${field.label} harus berformat PDF (.pdf).`,
            };
          }
          pendingUploads.push({
            file: entry,
            fieldKey: field.urlInputName,
            documentType: field.documentType,
          });
        }
      }

      submittedUrls[field.urlInputName] = normalizeExternalUrl(formData.get(field.urlInputName));
    }

    const savedDocuments = await Promise.all(
      pendingUploads.map(async ({ file, fieldKey, documentType }) => {
        const persisted = await persistUpload(file, application.applicationNumber, documentType);
        return {
          ...persisted,
          fieldKey,
        };
      }),
    );

    const urlUpdates: Partial<Record<PanelUrlFieldKey, string | null>> = {};
    const docsToCreate = savedDocuments.map((doc) => {
      const docId = randomUUID();
      const docUrl =
        doc.filePath.startsWith('http://') || doc.filePath.startsWith('https://')
          ? doc.filePath
          : `/api/documents/${docId}`;

      if (!urlUpdates[doc.fieldKey]) {
        urlUpdates[doc.fieldKey] = docUrl;
      }

      return {
        id: docId,
        documentType: doc.documentType,
        fileName: doc.fileName,
        filePath: doc.filePath,
        fileSize: doc.fileSize,
        mimeType: doc.mimeType,
        uploadedById: sessionUser.id as string,
      };
    });

    // Resolve final value for each field (new upload > manual external URL > existing value)
    for (const field of activeFields) {
      const existingUrl = application[field.urlInputName];
      const existingDoc = application.documents.find((d) => d.documentType === field.documentType);
      const manualUrl = submittedUrls[field.urlInputName];

      let resolvedUrl = urlUpdates[field.urlInputName];
      if (!resolvedUrl) {
        if (manualUrl) {
          resolvedUrl = manualUrl;
        } else if (existingUrl) {
          resolvedUrl = existingUrl;
        } else if (existingDoc) {
          resolvedUrl =
            existingDoc.filePath.startsWith('http://') || existingDoc.filePath.startsWith('https://')
              ? existingDoc.filePath
              : `/api/documents/${existingDoc.id}`;
        }
      }

      if (resolvedUrl) {
        urlUpdates[field.urlInputName] = resolvedUrl;
      }

      if (field.required && !resolvedUrl) {
        return {
          success: false,
          error: `${field.label} wajib diunggah atau dicantumkan tautannya sebelum diajukan kembali.`,
        };
      }
    }

    const secretariatDeadline = addWorkingDays(new Date(), SECRETARIAT_CHECK_DEADLINE_DAYS);
    const noteText =
      typeof responseNotes === 'string' && responseNotes.trim().length > 0
        ? responseNotes.trim()
        : 'Berkas dilengkapi dan diajukan kembali oleh pengusul.';

    await prisma.application.update({
      where: { id: application.id },
      data: {
        status: 'SUBMITTED',
        secretariatDeadline,
        secretariatCheckedById: null,
        secretariatCheckedAt: null,
        ...urlUpdates,
        ...(docsToCreate.length > 0 ? { documents: { create: docsToCreate } } : {}),
        statusHistory: {
          create: {
            fromStatus: 'RETURNED_INCOMPLETE',
            toStatus: 'SUBMITTED',
            actorId: sessionUser.id,
            notes: noteText,
            deadlineAt: secretariatDeadline,
          },
        },
      },
    });

    const secretariatUsers = await prisma.user.findMany({
      where: { role: 'SECRETARIAT', isActive: true },
      select: { id: true, email: true },
    });

    await Promise.all([
      sendAndLogNotification({
        applicationId: application.id,
        userId: sessionUser.id,
        event: 'APPLICATION_SUBMITTED',
        to: application.researcher.email,
        subject: `Pengajuan Ulang Diterima - ${application.applicationNumber}`,
        text: `Kelengkapan berkas Anda untuk "${application.title}" (${application.applicationNumber}) telah diajukan kembali dan akan diperiksa oleh Sekretariat KEP paling lambat ${secretariatDeadline.toLocaleDateString('id-ID')}.`,
      }).catch((err) => console.error('Notification error (researcher resubmit):', err)),
      ...secretariatUsers.map((sec) =>
        sendAndLogNotification({
          applicationId: application.id,
          userId: sec.id,
          event: 'APPLICATION_SUBMITTED',
          to: sec.email,
          subject: `Berkas Diajukan Kembali - ${application.applicationNumber}`,
          text: `Pengusul telah melengkapi dan mengajukan kembali berkas aplikasi ${application.applicationNumber} ("${application.title}").\n\nCatatan pengusul: ${noteText}\n\nMohon diperiksa paling lambat ${secretariatDeadline.toLocaleDateString('id-ID')}.`,
        }).catch((err) => console.error('Notification error (secretariat resubmit):', err)),
      ),
    ]);

    revalidatePath('/applications');
    revalidatePath('/secretariat/queue');
    revalidatePath(`/applications/${application.id}`);

    return { success: true };
  } catch (err) {
    console.error('resubmitIncomplete error:', err);
    return {
      success: false,
      error:
        err instanceof Error
          ? `Gagal mengajukan kembali berkas: ${err.message}`
          : 'Terjadi kendala saat mengajukan kembali berkas. Silakan coba lagi.',
    };
  }
}
