'use server';

import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { deleteFile } from '@/lib/storage';
import { getUrlFieldForDocumentType } from '@/lib/panel-documents';

const DeleteDocumentInput = z.object({
  documentId: z.string().min(1),
});

type DeleteDocumentResult = { success: true } | { success: false; error: string };

// Lets the owning researcher remove a document they uploaded by mistake
// while awaiting Secretariat completeness check (SUBMITTED) or after being
// returned incomplete (RETURNED_INCOMPLETE).
export async function deleteDocument(
  input: z.infer<typeof DeleteDocumentInput>,
): Promise<DeleteDocumentResult> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.role !== 'RESEARCHER') {
    return { success: false, error: 'Unauthorized: only the submitting researcher may manage documents.' };
  }

  const parsed = DeleteDocumentInput.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: 'Invalid input.' };
  }

  const document = await prisma.document.findUnique({
    where: { id: parsed.data.documentId },
    include: { application: true },
  });
  if (!document) {
    return { success: false, error: 'Document not found.' };
  }
  if (document.application.researcherId !== session.user.id) {
    return { success: false, error: 'You may only manage documents on your own application.' };
  }
  if (document.application.status !== 'SUBMITTED' && document.application.status !== 'RETURNED_INCOMPLETE') {
    return {
      success: false,
      error:
        'Dokumen hanya dapat dihapus saat menunggu pemeriksaan Sekretariat atau ketika dikembalikan untuk dilengkapi.',
    };
  }

  if (document.documentType === 'RESEARCH_PROTOCOL' && document.application.status === 'SUBMITTED') {
    const protocolCount = await prisma.document.count({
      where: { applicationId: document.applicationId, documentType: 'RESEARCH_PROTOCOL' },
    });
    if (protocolCount <= 1 && !document.application.proposalUrl?.startsWith('http')) {
      return {
        success: false,
        error: 'Tidak dapat menghapus satu-satunya Proposal Penelitian — unggah berkas pengganti terlebih dahulu.',
      };
    }
  }

  const urlField = getUrlFieldForDocumentType(document.documentType, document.application.panelType);
  const currentUrlValue = urlField ? document.application[urlField] : null;
  const deletedDocUrl = `/api/documents/${document.id}`;
  const shouldSyncUrl =
    Boolean(urlField) && (currentUrlValue === deletedDocUrl || currentUrlValue === document.filePath);

  await prisma.$transaction(async (tx) => {
    await tx.document.delete({ where: { id: document.id } });

    if (shouldSyncUrl && urlField) {
      const replacement = await tx.document.findFirst({
        where: { applicationId: document.applicationId, documentType: document.documentType },
        orderBy: { uploadedAt: 'desc' },
      });
      const nextUrl = replacement
        ? replacement.filePath.startsWith('http://') || replacement.filePath.startsWith('https://')
          ? replacement.filePath
          : `/api/documents/${replacement.id}`
        : null;
      await tx.application.update({
        where: { id: document.applicationId },
        data: { [urlField]: nextUrl },
      });
    }
  });

  try {
    await deleteFile(document.filePath);
  } catch {
    // File already missing from storage - the DB row is still the source of truth, nothing more to do.
  }

  revalidatePath(`/applications/${document.applicationId}`);
  return { success: true };
}
