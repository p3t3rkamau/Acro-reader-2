import { NextResponse } from 'next/server';
import { auth } from '../../../../../../auth';
import { registerPublicDocument } from '@/lib/server/registerPublicDocument';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const session = await auth();

  if (session?.user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  }

  try {
    const input: unknown = await request.json();
    const revision = await registerPublicDocument(input, session.user.id === 'acroreader-admin' ? null : session.user.id);
    await recordAuditEvent({ actor: { id: session.user.id, email: session.user.email, role: session.user.role }, action: 'REVISION_UPLOADED', entityType: 'document_revision', entityId: revision.id, summary: 'PDF revision uploaded and registered in private storage.', metadata: { documentId: revision.documentId, revision: revision.revision, versionNumber: revision.versionNumber, status: revision.status } });

    return NextResponse.json(
      { success: true, revisionId: revision.id, versionNumber: revision.versionNumber },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not save the uploaded document.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
