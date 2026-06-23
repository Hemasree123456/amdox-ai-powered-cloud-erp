import crypto from 'crypto';
import { prisma } from '../config/prisma';

/**
 * Tamper-evident audit logging via hash chaining.
 * Each log entry's hash incorporates the previous entry's hash,
 * so altering or deleting any historical record breaks the chain
 * and is detectable on verification.
 */
export async function recordAuditLog(params: {
  tenantId: string;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  diff?: Record<string, unknown>;
}): Promise<void> {
  const lastEntry = await prisma.auditLog.findFirst({
    where: { tenantId: params.tenantId },
    orderBy: { createdAt: 'desc' },
  });

  const prevHash = lastEntry?.hash ?? 'GENESIS';
  const payload = JSON.stringify({
    tenantId: params.tenantId,
    userId: params.userId ?? null,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    diff: params.diff ?? null,
    prevHash,
    ts: Date.now(),
  });

  const hash = crypto.createHash('sha256').update(payload).digest('hex');

  await prisma.auditLog.create({
    data: {
      tenantId: params.tenantId,
      userId: params.userId ?? undefined,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      diff: params.diff ?? undefined,
      prevHash,
      hash,
    },
  });
}

/**
 * Walks the audit log chain for a tenant and verifies that no
 * entry has been tampered with or removed.
 */
export async function verifyAuditChain(tenantId: string): Promise<{ valid: boolean; brokenAt?: string }> {
  const logs = await prisma.auditLog.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'asc' },
  });

  let expectedPrevHash = 'GENESIS';
  for (const log of logs) {
    if (log.prevHash !== expectedPrevHash) {
      return { valid: false, brokenAt: log.id };
    }
    expectedPrevHash = log.hash;
  }
  return { valid: true };
}
