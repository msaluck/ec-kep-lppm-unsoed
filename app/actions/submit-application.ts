'use server';

import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendAndLogNotification } from '@/lib/notify';
import { isUploadedFile, persistUpload } from '@/lib/documents';
import { addWorkingDays } from '@/lib/working-days';
import { formatApplicationNumber } from '@/lib/application-number';
import {
  isPdfFileName,
  isWordFileName,
  normalizeExternalUrl,
} from '@/lib/panel-documents';
import type { DocumentType } from '@prisma/client';

const SECRETARIAT_CHECK_DEADLINE_DAYS = 2;
const MAX_RETRIES_ON_NUMBER_COLLISION = 2;

type SubmitApplicationResult =
  | { success: true; applicationId: string; applicationNumber: string }
  | { success: false; error: string };

// Milestone 1 — Researcher submits an application with required documents
// (via direct file upload and/or cloud storage links). Sets the Milestone 2
// secretariat-review deadline (2 working days) at creation time.
export async function submitApplication(formData: FormData): Promise<SubmitApplicationResult> {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user;

    if (!sessionUser?.id || sessionUser.role !== 'RESEARCHER') {
      return { success: false, error: 'Unauthorized: only a registered researcher may submit an application.' };
    }

    const title = formData.get('title');
    const researchType = formData.get('researchType');
    const panelType = formData.get('panelType');
    const proposerName = formData.get('proposerName');
    const institution = formData.get('institution');

    if (typeof title !== 'string' || title.trim().length === 0) {
      return { success: false, error: 'Judul penelitian/usulan wajib diisi.' };
    }
    if (panelType !== 'SAINTEK' && panelType !== 'SOSHUM') {
      return { success: false, error: 'Jenis panel wajib dipilih.' };
    }
    if (typeof proposerName !== 'string' || proposerName.trim().length === 0) {
      return { success: false, error: 'Nama Pengusul/Ketua Peneliti wajib diisi.' };
    }
    if (typeof institution !== 'string' || institution.trim().length === 0) {
      return { success: false, error: 'Universitas/Institusi wajib diisi.' };
    }

    // Uploaded files
    const proposalFile = (formData.get('proposal') || formData.get('researchProtocol')) as FormDataEntryValue | null;
    const saintekFormFile = (formData.get('saintekForm') || formData.get('applicationForm')) as FormDataEntryValue | null;
    const soshumFormFile = (formData.get('soshumForm') || formData.get('applicationForm')) as FormDataEntryValue | null;
    const leaderStatementFile = (formData.get('leaderStatement') || formData.get('leaderStatementFile')) as FormDataEntryValue | null;
    const conflictOfInterestFile = (formData.get('conflictOfInterest') || formData.get('conflictOfInterestFile')) as FormDataEntryValue | null;
    const informedConsentFile = (formData.get('informedConsent') || formData.get('informedConsentFile')) as FormDataEntryValue | null;
    const researchInstrumentFile = (formData.get('researchInstrument') || formData.get('researchInstrumentFile')) as FormDataEntryValue | null;
    const supportingDocuments = formData.getAll('supportingDocuments');

    // Cloud URL links (optional if files are uploaded)
    const proposalUrl = normalizeExternalUrl(formData.get('proposalUrl'));
    const saintekFormUrl = normalizeExternalUrl(formData.get('saintekFormUrl'));
    const soshumFormUrl = normalizeExternalUrl(formData.get('soshumFormUrl'));
    const leaderStatementUrl = normalizeExternalUrl(formData.get('leaderStatementUrl'));
    const conflictOfInterestUrl = normalizeExternalUrl(formData.get('conflictOfInterestUrl'));
    const informedConsentUrl = normalizeExternalUrl(formData.get('informedConsentUrl'));
    const researchInstrumentUrl = normalizeExternalUrl(formData.get('researchInstrumentUrl'));
    const supportingDocumentUrl = normalizeExternalUrl(formData.get('supportingDocumentUrl'));

    // Validate requirement completeness (must have uploaded file OR valid link)
    if (panelType === 'SAINTEK') {
      if (!isUploadedFile(saintekFormFile) && !saintekFormUrl) {
        return { success: false, error: 'Form Aplikasi Saintek (Word) wajib diunggah atau dicantumkan tautannya.' };
      }
    } else {
      if (!isUploadedFile(soshumFormFile) && !soshumFormUrl) {
        return { success: false, error: 'Form Aplikasi Telaah Etik (Word) wajib diunggah atau dicantumkan tautannya.' };
      }
    }

    if (!isUploadedFile(proposalFile) && !proposalUrl) {
      return { success: false, error: 'Proposal Penelitian (PDF) wajib diunggah atau dicantumkan tautannya.' };
    }

    if (!isUploadedFile(leaderStatementFile) && !leaderStatementUrl) {
      return { success: false, error: 'Formulir Pernyataan Ketua Peneliti (PDF) wajib diunggah atau dicantumkan tautannya.' };
    }

    if (!isUploadedFile(conflictOfInterestFile) && !conflictOfInterestUrl) {
      return { success: false, error: 'Formulir Pernyataan Konflik Kepentingan (PDF) wajib diunggah atau dicantumkan tautannya.' };
    }

    // Validate strict file extensions for all uploaded files
    const applicationFormFile = panelType === 'SAINTEK' ? saintekFormFile : soshumFormFile;
    if (isUploadedFile(applicationFormFile) && !isWordFileName(applicationFormFile.name)) {
      return {
        success: false,
        error: `Form Aplikasi (${panelType}) harus berformat Word (.doc atau .docx).`,
      };
    }

    const pdfCandidates: Array<{ entry: FormDataEntryValue | null; label: string }> = [
      { entry: proposalFile, label: 'Proposal Penelitian' },
      { entry: leaderStatementFile, label: 'Formulir Pernyataan Ketua Peneliti' },
      { entry: conflictOfInterestFile, label: 'Formulir Pernyataan Konflik Kepentingan' },
      { entry: informedConsentFile, label: 'Lembar Informed Consent' },
      ...(panelType === 'SOSHUM' ? [{ entry: researchInstrumentFile, label: 'Instrumen Penelitian' }] : []),
      ...supportingDocuments.map((entry) => ({ entry, label: 'Dokumen Pendukung' })),
    ];

    for (const { entry, label } of pdfCandidates) {
      if (isUploadedFile(entry) && !isPdfFileName(entry.name)) {
        return {
          success: false,
          error: `${label} ("${entry.name}") harus berformat PDF (.pdf).`,
        };
      }
    }

    const uploads: Array<{ file: File; documentType: DocumentType; targetFieldKey: string }> = [];

    if (isUploadedFile(proposalFile)) {
      uploads.push({ file: proposalFile, documentType: 'RESEARCH_PROTOCOL', targetFieldKey: 'proposalUrl' });
    }
    if (panelType === 'SAINTEK' && isUploadedFile(saintekFormFile)) {
      uploads.push({ file: saintekFormFile, documentType: 'APPLICATION_FORM', targetFieldKey: 'saintekFormUrl' });
    }
    if (panelType === 'SOSHUM' && isUploadedFile(soshumFormFile)) {
      uploads.push({ file: soshumFormFile, documentType: 'APPLICATION_FORM', targetFieldKey: 'soshumFormUrl' });
    }
    if (isUploadedFile(leaderStatementFile)) {
      uploads.push({ file: leaderStatementFile, documentType: 'LEADER_STATEMENT', targetFieldKey: 'leaderStatementUrl' });
    }
    if (isUploadedFile(conflictOfInterestFile)) {
      uploads.push({ file: conflictOfInterestFile, documentType: 'CONFLICT_OF_INTEREST', targetFieldKey: 'conflictOfInterestUrl' });
    }
    if (isUploadedFile(informedConsentFile)) {
      uploads.push({ file: informedConsentFile, documentType: 'INFORMED_CONSENT', targetFieldKey: 'informedConsentUrl' });
    }
    if (panelType === 'SOSHUM' && isUploadedFile(researchInstrumentFile)) {
      uploads.push({ file: researchInstrumentFile, documentType: 'RESEARCH_INSTRUMENT', targetFieldKey: 'researchInstrumentUrl' });
    }
    for (const entry of supportingDocuments) {
      if (isUploadedFile(entry)) {
        uploads.push({ file: entry, documentType: 'SUPPORTING_DOCUMENT', targetFieldKey: 'supportingDocumentUrl' });
      }
    }

    const secretariatDeadline = addWorkingDays(new Date(), SECRETARIAT_CHECK_DEADLINE_DAYS);
    const uploadBatchFolder = `sub-${Date.now()}-${randomUUID().slice(0, 8)}`;

    const savedDocuments = await Promise.all(
      uploads.map(async ({ file, documentType, targetFieldKey }) => {
        const persisted = await persistUpload(file, uploadBatchFolder, documentType);
        return {
          ...persisted,
          targetFieldKey,
        };
      }),
    );

    // Pre-generate document IDs and compute target URLs in memory
    let finalProposalUrl = proposalUrl;
    let finalSaintekFormUrl = saintekFormUrl;
    let finalSoshumFormUrl = soshumFormUrl;
    let finalLeaderStatementUrl = leaderStatementUrl;
    let finalConflictOfInterestUrl = conflictOfInterestUrl;
    let finalInformedConsentUrl = informedConsentUrl;
    let finalResearchInstrumentUrl = researchInstrumentUrl;
    let finalSupportingDocumentUrl = supportingDocumentUrl;

    const docsToCreate = savedDocuments.map((doc) => {
      const docId = randomUUID();
      const docUrl =
        doc.filePath.startsWith('http://') || doc.filePath.startsWith('https://')
          ? doc.filePath
          : `/api/documents/${docId}`;

      if (doc.targetFieldKey === 'proposalUrl' && !finalProposalUrl) finalProposalUrl = docUrl;
      if (doc.targetFieldKey === 'saintekFormUrl' && !finalSaintekFormUrl) finalSaintekFormUrl = docUrl;
      if (doc.targetFieldKey === 'soshumFormUrl' && !finalSoshumFormUrl) finalSoshumFormUrl = docUrl;
      if (doc.targetFieldKey === 'leaderStatementUrl' && !finalLeaderStatementUrl) finalLeaderStatementUrl = docUrl;
      if (doc.targetFieldKey === 'conflictOfInterestUrl' && !finalConflictOfInterestUrl) finalConflictOfInterestUrl = docUrl;
      if (doc.targetFieldKey === 'informedConsentUrl' && !finalInformedConsentUrl) finalInformedConsentUrl = docUrl;
      if (doc.targetFieldKey === 'researchInstrumentUrl' && !finalResearchInstrumentUrl) finalResearchInstrumentUrl = docUrl;
      if (doc.targetFieldKey === 'supportingDocumentUrl' && !finalSupportingDocumentUrl) finalSupportingDocumentUrl = docUrl;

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

    for (let attempt = 0; attempt <= MAX_RETRIES_ON_NUMBER_COLLISION; attempt += 1) {
      try {
        const now = new Date();
        const application = await prisma.$transaction(
          async (tx) => {
            // Ensure counter row exists for this panel, then atomically increment
            await tx.submissionCounter.upsert({
              where: { panelType },
              create: { panelType, nextNumber: 1 },
              update: {},
            });

            let allocatedSeq =
              (
                await tx.submissionCounter.update({
                  where: { panelType },
                  data: { nextNumber: { increment: 1 } },
                })
              ).nextNumber - 1;

            let applicationNumber = formatApplicationNumber(panelType, allocatedSeq, now);

            // Guard in case Admin manually lowered counter into an already-issued number
            while (
              await tx.application.findUnique({
                where: { applicationNumber },
                select: { id: true },
              })
            ) {
              allocatedSeq =
                (
                  await tx.submissionCounter.update({
                    where: { panelType },
                    data: { nextNumber: { increment: 1 } },
                  })
                ).nextNumber - 1;
              applicationNumber = formatApplicationNumber(panelType, allocatedSeq, now);
            }

            return tx.application.create({
              data: {
                applicationNumber,
                title: title.trim(),
                researchType: typeof researchType === 'string' ? researchType : null,
                status: 'SUBMITTED',
                researcherId: sessionUser.id as string,
                secretariatDeadline,
                panelType,
                proposerName: proposerName.trim(),
                institution: institution.trim(),
                proposalUrl: finalProposalUrl,
                saintekFormUrl: panelType === 'SAINTEK' ? finalSaintekFormUrl : null,
                soshumFormUrl: panelType === 'SOSHUM' ? finalSoshumFormUrl : null,
                leaderStatementUrl: finalLeaderStatementUrl,
                conflictOfInterestUrl: finalConflictOfInterestUrl,
                informedConsentUrl: finalInformedConsentUrl,
                researchInstrumentUrl: panelType === 'SOSHUM' ? finalResearchInstrumentUrl : null,
                supportingDocumentUrl: finalSupportingDocumentUrl,
                documents: {
                  create: docsToCreate,
                },
                statusHistory: {
                  create: {
                    toStatus: 'SUBMITTED',
                    actorId: sessionUser.id as string,
                    deadlineAt: secretariatDeadline,
                  },
                },
              },
            });
          },
          { maxWait: 15000, timeout: 30000 },
        );

        const applicationNumber = application.applicationNumber;

        // Safe recipient email lookup
        const recipientEmail =
          session?.user?.email ||
          (await prisma.user.findUnique({ where: { id: sessionUser.id }, select: { email: true } }))?.email;

        if (recipientEmail) {
          await sendAndLogNotification({
            applicationId: application.id,
            userId: sessionUser.id as string,
            event: 'APPLICATION_SUBMITTED',
            to: recipientEmail,
            subject: `Aplikasi Diterima - ${applicationNumber}`,
            text: `Aplikasi Anda "${title.trim()}" (${applicationNumber}) telah diterima dan akan diperiksa kelengkapannya oleh Sekretariat KEP paling lambat ${secretariatDeadline.toLocaleDateString('id-ID')}.`,
          }).catch((notifyErr) => {
            console.error('Notification send error (non-fatal):', notifyErr);
          });
        }

        revalidatePath('/applications');
        revalidatePath('/admin/numbering');

        return { success: true, applicationId: application.id, applicationNumber };
      } catch (err) {
        const isUniqueCollision = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
        if (isUniqueCollision && attempt < MAX_RETRIES_ON_NUMBER_COLLISION) {
          continue; // retry atomic counter allocation on rare concurrent collision
        }
        console.error('submitApplication attempt error:', err);
        return {
          success: false,
          error:
            err instanceof Error
              ? `Gagal menyimpan aplikasi: ${err.message}`
              : 'Gagal menyimpan aplikasi. Silakan periksa koneksi dan coba lagi.',
        };
      }
    }

    return { success: false, error: 'Failed to allocate a unique application number. Please try again.' };
  } catch (outerErr) {
    console.error('submitApplication top-level fatal error:', outerErr);
    return {
      success: false,
      error:
        outerErr instanceof Error
          ? `Gagal memproses pengajuan: ${outerErr.message}`
          : 'Terjadi kendala saat memproses pengajuan. Silakan periksa kembali berkas Anda dan coba lagi.',
    };
  }
}
