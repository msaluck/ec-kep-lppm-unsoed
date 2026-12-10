'use server';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isUploadedFile, persistUpload } from '@/lib/documents';
import {
  getRequiredFormatForDocumentType,
  getUrlFieldForDocumentType,
  isValidFormat,
} from '@/lib/panel-documents';

const AddDocumentDocumentType = z.enum([
  'RESEARCH_PROTOCOL',
  'APPLICATION_FORM',
  'LEADER_STATEMENT',
  'CONFLICT_OF_INTEREST',
  'RESEARCH_INSTRUMENT',
  'INFORMED_CONSENT',
  'CV_RESEARCHER',
  'SUPPORTING_DOCUMENT',
  'OTHER',
]);

type AddDocumentResult = { success: true } | { success: false; error: string };

// Lets the owning researcher add a replacement/additional document while the
// application is awaiting Secretariat check (SUBMITTED) or has been returned
// as incomplete (RETURNED_INCOMPLETE).
export async function addDocument(formData: FormData): Promise<AddDocumentResult> {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || session.user.role !== 'RESEARCHER') {
      return { success: false, error: 'Unauthorized: only the submitting researcher may manage documents.' };
    }

    const applicationId = formData.get('applicationId');
    const documentTypeRaw = formData.get('documentType');
    const file = formData.get('file');

    if (typeof applicationId !== 'string' || applicationId.length === 0) {
      return { success: false, error: 'Missing applicationId.' };
    }
    const parsedType = AddDocumentDocumentType.safeParse(documentTypeRaw);
    if (!parsedType.success) {
      return { success: false, error: 'Invalid document type.' };
    }
    if (!isUploadedFile(file)) {
      return { success: false, error: 'A file is required.' };
    }

    const requiredFormat = getRequiredFormatForDocumentType(parsedType.data);
    if (requiredFormat && !isValidFormat(file.name, requiredFormat)) {
      return {
        success: false,
        error:
          requiredFormat === 'WORD'
            ? `Berkas "${file.name}" untuk Formulir Aplikasi harus berformat Word (.doc / .docx).`
            : `Berkas "${file.name}" harus berformat PDF (.pdf).`,
      };
    }

    const application = await prisma.application.findUnique({ where: { id: applicationId } });
    if (!application) {
      return { success: false, error: 'Application not found.' };
    }
    if (application.researcherId !== session.user.id) {
      return { success: false, error: 'You may only manage documents on your own application.' };
    }
    if (application.status !== 'SUBMITTED' && application.status !== 'RETURNED_INCOMPLETE') {
      return {
        success: false,
        error:
          'Dokumen hanya dapat ditambahkan atau diubah saat menunggu pemeriksaan Sekretariat atau ketika dikembalikan untuk dilengkapi.',
      };
    }

    const docId = randomUUID();
    const saved = await persistUpload(file, application.applicationNumber, parsedType.data);
    const docUrl =
      saved.filePath.startsWith('http://') || saved.filePath.startsWith('https://')
        ? saved.filePath
        : `/api/documents/${docId}`;

    const urlField = getUrlFieldForDocumentType(parsedType.data, application.panelType);

    await prisma.$transaction(async (tx) => {
      await tx.document.create({
        data: {
          id: docId,
          ...saved,
          applicationId: application.id,
          uploadedById: session.user.id,
        },
      });

      if (urlField) {
        await tx.application.update({
          where: { id: application.id },
          data: { [urlField]: docUrl },
        });
      }
    });

    revalidatePath(`/applications/${application.id}`);
    return { success: true };
  } catch (err) {
    console.error('addDocument error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Terjadi kendala saat menambahkan dokumen.',
    };
  }
}
