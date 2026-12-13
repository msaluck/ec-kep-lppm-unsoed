import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { readFile } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const message = await prisma.applicationMessage.findUnique({
    where: { id: params.id },
    include: {
      application: { select: { researcherId: true } },
    },
  });

  if (!message || !message.attachmentPath || !message.attachmentName) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const { role, id: userId } = session.user;
  const isAuthorized =
    (role === 'RESEARCHER' && message.application.researcherId === userId) ||
    role === 'SECRETARIAT' ||
    role === 'CHAIRMAN' ||
    role === 'ADMIN';

  if (!isAuthorized) {
    return new NextResponse('Not Found', { status: 404 });
  }

  try {
    const fileBuffer = await readFile(message.attachmentPath);
    return new NextResponse(new Uint8Array(fileBuffer), {
      headers: {
        'Content-Type': message.attachmentMime || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${message.attachmentName}"`,
      },
    });
  } catch {
    return new NextResponse('File not found in storage', { status: 404 });
  }
}
