import 'server-only';

import { prisma } from '@/lib/db/prisma';

type AuditActor = {
  id?: string | null;
  email?: string | null;
  role?: string | null;
};

type AuditInput = {
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, string | number | boolean | null>;
};

/**
 * Records an administrative event. Global admin sessions use a synthetic ID,
 * so only persisted viewer IDs are written to the nullable User relation.
 * Audit failures are logged but never turn a completed business operation
 * into a misleading API failure.
 */
export async function recordAuditEvent(input: AuditInput) {
  try {
    const actorId = input.actor.id && input.actor.id !== 'acroreader-admin'
      ? input.actor.id
      : null;

    await prisma.auditEvent.create({
      data: {
        actorUserId: actorId,
        actorEmail: input.actor.email ?? null,
        actorRole: input.actor.role ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
        metadata: input.metadata ?? undefined,
      },
    });
  } catch (error) {
    console.error('[AcroReader] Audit event could not be recorded:', error);
  }
}
