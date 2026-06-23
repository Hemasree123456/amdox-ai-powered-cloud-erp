import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { verifyAuditChain } from '../../utils/audit';

const router = Router();
router.use(requireAuth);

router.get('/', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const logs = await prisma.auditLog.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json(logs);
  } catch (err) {
    next(err);
  }
});

/**
 * Verifies the hash chain integrity for this tenant's entire audit
 * history. If `valid: false`, the `brokenAt` log id pinpoints exactly
 * where tampering or deletion occurred.
 */
router.get('/verify', requireRole('TENANT_ADMIN'), async (req, res, next) => {
  try {
    const result = await verifyAuditChain(req.auth!.tenantId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
