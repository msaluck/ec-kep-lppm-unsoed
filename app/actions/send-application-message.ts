'use server';

import path from 'node:path';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendAndLogNotification } from '@/lib/notify';
import { isUploadedFile } from '@/lib/documents';
import { writeFile } from '@/lib/storage';
import { MAX_FILE_SIZE_BYTES } from '@/lib/panel-documents';
import { sanitizeApplicationNumberForFile } from '@/lib/application-number';

const ALLOWED_ATTACHMENT_EXTENSIONS = ['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg'];

function isAllowedAttachment(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return ALLOWED_ATTACHMENT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

const SENDER_ROLE_LABELS: Record<string, string> = {
  SECRETARIAT: 'Sekretariat KEP',
  CHAIRMAN: 'Ketua / Sekretaris KEP',
  RESEARCHER: 'Pengusul / Peneliti',
};

type SendMessageResult = { success: true } | { success: false; error: string };

export async function sendApplicationMessage(formData: FormData): Promise<SendMessageResult> {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user;

    if (!sessionUser?.id) {
      return { success: false, error: 'Sesi Anda telah berakhir. Silakan login kembali.' };
    }

    const { id: userId, role, name: userName } = sessionUser;
    if (role !== 'SECRETARIAT' && role !== 'CHAIRMAN' && role !== 'RESEARCHER') {
      return {
        success: false,
        error: 'Hanya Sekretariat, Ketua KEP, atau Pengusul terkait yang dapat mengirim pesan komunikasi.',
      };
    }

    const applicationId = formData.get('applicationId');
    const contentRaw = formData.get('content');
    const attachment = formData.get('attachment');

    if (typeof applicationId !== 'string' || applicationId.length === 0) {
      return { success: false, error: 'Missing applicationId.' };
    }

    const content = typeof contentRaw === 'string' ? contentRaw.trim() : '';
    if (content.length === 0) {
      return { success: false, error: 'Isi pesan tidak boleh kosong.' };
    }
    if (content.length > 4000) {
      return { success: false, error: 'Panjang pesan maksimal 4000 karakter.' };
    }

    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        researcher: { select: { id: true, name: true, email: true } },
        secretariatCheckedBy: { select: { id: true, name: true, email: true } },
        chairman: { select: { id: true, name: true, email: true } },
      },
    });
    if (!application) {
      return { success: false, error: 'Aplikasi tidak ditemukan.' };
    }

    if (role === 'RESEARCHER' && application.researcherId !== userId) {
      return { success: false, error: 'Anda hanya dapat mengirim pesan pada aplikasi milik Anda sendiri.' };
    }

    let attachmentName: string | null = null;
    let attachmentPath: string | null = null;
    let attachmentMime: string | null = null;

    if (isUploadedFile(attachment)) {
      if (!isAllowedAttachment(attachment.name)) {
        return {
          success: false,
          error: 'Format lampiran harus berupa PDF (.pdf), Word (.doc/.docx), atau gambar (.png/.jpg).',
        };
      }
      if (attachment.size > MAX_FILE_SIZE_BYTES) {
        return {
          success: false,
          error: `Ukuran lampiran "${attachment.name}" melebihi batas 4.5 MB.`,
        };
      }

      const buffer = Buffer.from(await attachment.arrayBuffer());
      const mimeType = attachment.type || 'application/octet-stream';
      const sanitizedName = attachment.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const safeFolder = sanitizeApplicationNumberForFile(application.applicationNumber);
      const relativePath = path.join(
        'applications',
        safeFolder,
        `msg-${Date.now()}-${sanitizedName}`,
      );
      attachmentPath = await writeFile(relativePath, buffer, mimeType);
      attachmentName = attachment.name;
      attachmentMime = mimeType;
    }

    await prisma.applicationMessage.create({
      data: {
        applicationId: application.id,
        senderId: userId,
        content,
        attachmentName,
        attachmentPath,
        attachmentMime,
      },
    });

    const senderLabel = SENDER_ROLE_LABELS[role] ?? role;
    const senderDisplay = userName ? `${userName} (${senderLabel})` : senderLabel;
    const attachmentNote = attachmentName ? `\n\nLampiran: ${attachmentName}` : '';

    if (role === 'SECRETARIAT' || role === 'CHAIRMAN') {
      await sendAndLogNotification({
        applicationId: application.id,
        userId: application.researcher.id,
        event: 'MESSAGE_RECEIVED',
        to: application.researcher.email,
        subject: `Pesan Baru dari ${senderLabel} - ${application.applicationNumber}`,
        text: `Anda menerima pesan baru terkait pengajuan "${application.title}" (${application.applicationNumber}) dari ${senderDisplay}:\n\n"${content}"${attachmentNote}\n\nSilakan masuk ke portal EC-KEP LPPM Unsoed untuk melihat dan membalas pesan ini.`,
      }).catch((err) => console.error('Notification error (message to researcher):', err));
    } else {
      // Researcher replied — notify assigned Chairman / Secretariat + active Secretariat staff
      const recipients = new Map<string, { id: string; email: string }>();
      if (application.chairman) {
        recipients.set(application.chairman.email, {
          id: application.chairman.id,
          email: application.chairman.email,
        });
      }
      if (application.secretariatCheckedBy) {
        recipients.set(application.secretariatCheckedBy.email, {
          id: application.secretariatCheckedBy.id,
          email: application.secretariatCheckedBy.email,
        });
      }
      if (!application.secretariatCheckedBy) {
        const activeSecretariat = await prisma.user.findMany({
          where: { role: 'SECRETARIAT', isActive: true },
          select: { id: true, email: true },
        });
        for (const sec of activeSecretariat) {
          recipients.set(sec.email, sec);
        }
      }

      await Promise.all(
        Array.from(recipients.values()).map((recipient) =>
          sendAndLogNotification({
            applicationId: application.id,
            userId: recipient.id,
            event: 'MESSAGE_RECEIVED',
            to: recipient.email,
            subject: `Balasan Pengusul - ${application.applicationNumber}`,
            text: `Pengusul (${senderDisplay}) mengirimkan pesan terkait pengajuan "${application.title}" (${application.applicationNumber}):\n\n"${content}"${attachmentNote}\n\nSilakan buka halaman detail aplikasi di portal EC-KEP LPPM Unsoed untuk meninjau.`,
          }).catch((err) => console.error('Notification error (message to staff):', err)),
        ),
      );
    }

    revalidatePath(`/applications/${application.id}`);
    revalidatePath('/applications');
    revalidatePath('/secretariat/queue');
    revalidatePath('/chairman/queue');

    return { success: true };
  } catch (err) {
    console.error('sendApplicationMessage error:', err);
    return {
      success: false,
      error: err instanceof Error ? `Gagal mengirim pesan: ${err.message}` : 'Terjadi kendala saat mengirim pesan.',
    };
  }
}
