import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth.middleware';
import { queueNotification } from './notification.service';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { tenantId: req.auth!.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json(notifications);
  } catch (err) {
    next(err);
  }
});

const sendSchema = z.object({
  channel: z.enum(['IN_APP', 'EMAIL', 'SMS', 'WEBHOOK']),
  eventType: z.string().min(1),
  payload: z.record(z.unknown()),
  userId: z.string().uuid().optional(),
});

router.post('/send', async (req, res, next) => {
  try {
    const body = sendSchema.parse(req.body);
    const result = await queueNotification({ tenantId: req.auth!.tenantId, ...body });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
