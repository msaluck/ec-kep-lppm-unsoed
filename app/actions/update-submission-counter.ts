'use server';

import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const UpdateCounterInput = z.object({
  panelType: z.enum(['SAINTEK', 'SOSHUM']),
  nextNumber: z.coerce.number().int().min(1, 'Nomor antrean minimal 1.').max(9999999, 'Nomor antrean terlalu besar.'),
});

type UpdateCounterResult = { success: true } | { success: false; error: string };

export async function updateSubmissionCounter(
  input: z.infer<typeof UpdateCounterInput>,
): Promise<UpdateCounterResult> {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || session.user.role !== 'ADMIN') {
      return { success: false, error: 'Unauthorized: hanya Admin yang dapat mengatur nomor antrean pengajuan.' };
    }

    const parsed = UpdateCounterInput.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? 'Input tidak valid.' };
    }

    const { panelType, nextNumber } = parsed.data;

    await prisma.submissionCounter.upsert({
      where: { panelType },
      create: {
        panelType,
        nextNumber,
        updatedBy: session.user.id,
      },
      update: {
        nextNumber,
        updatedBy: session.user.id,
      },
    });

    revalidatePath('/admin/numbering');
    return { success: true };
  } catch (err) {
    console.error('updateSubmissionCounter error:', err);
    return {
      success: false,
      error: err instanceof Error ? `Gagal menyimpan nomor: ${err.message}` : 'Terjadi kendala saat menyimpan nomor.',
    };
  }
}
