import { Router } from 'express';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();
router.use(requireAuth);

/**
 * Executive dashboard aggregation (F-08): pulls KPIs across every
 * module into one payload so the frontend can render a single-page
 * summary without N+1 round trips.
 */
router.get('/summary', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;

    const [employeeCount, openInvoicesPayable, openInvoicesReceivable, activeProjects, lowStockItems, pendingLeaves] =
      await Promise.all([
        prisma.employee.count({ where: { tenantId, status: 'ACTIVE' } }),
        prisma.invoice.aggregate({
          where: { tenantId, type: 'PAYABLE', status: { in: ['PENDING', 'OVERDUE'] } },
          _sum: { amount: true },
          _count: true,
        }),
        prisma.invoice.aggregate({
          where: { tenantId, type: 'RECEIVABLE', status: { in: ['PENDING', 'OVERDUE'] } },
          _sum: { amount: true },
          _count: true,
        }),
        prisma.project.count({ where: { tenantId, status: 'IN_PROGRESS' } }),
        prisma.inventoryItem.findMany({
          where: { tenantId },
          select: { id: true, sku: true, name: true, quantity: true, reorderPoint: true },
        }),
        prisma.leaveRequest.count({ where: { employee: { tenantId }, status: 'PENDING' } }),
      ]);

    res.json({
      activeEmployees: employeeCount,
      accountsPayable: {
        count: openInvoicesPayable._count,
        total: openInvoicesPayable._sum.amount ?? 0,
      },
      accountsReceivable: {
        count: openInvoicesReceivable._count,
        total: openInvoicesReceivable._sum.amount ?? 0,
      },
      activeProjects,
      lowStockAlertCount: lowStockItems.filter((i: { quantity: number; reorderPoint: number }) => i.quantity <= i.reorderPoint)
        .length,
      pendingLeaveRequests: pendingLeaves,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
