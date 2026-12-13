'use server';

import { z } from 'zod';
import { getServerSession } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const UpdateReviewerPanelInput = z.object({
  userId: z.string().min(1),
  reviewerPanel: z.enum(['SAINTEK', 'SOSHUM']),
});

type UpdateReviewerPanelResult = { success: true } | { success: false; error: string };

export async function updateReviewerPanel(
  input: z.infer<typeof UpdateReviewerPanelInput>,
): Promise<UpdateReviewerPanelResult> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.role !== 'ADMIN') {
    return { success: false, error: 'Unauthorized: only an Admin may update reviewer panel categories.' };
  }

  const parsed = UpdateReviewerPanelInput.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: 'Kategori panel penelaah tidak valid.' };
  }

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!user) {
    return { success: false, error: 'Pengguna tidak ditemukan.' };
  }
  if (user.role !== 'REVIEWER') {
    return { success: false, error: 'Kategori panel hanya berlaku untuk akun dengan peran REVIEWER.' };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { reviewerPanel: parsed.data.reviewerPanel },
  });

  revalidatePath('/admin/users');
  revalidatePath(`/admin/users/${user.id}`);
  return { success: true };
}
