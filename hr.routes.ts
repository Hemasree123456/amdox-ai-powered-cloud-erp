import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { recordAuditLog } from '../../utils/audit';
import { AppError } from '../../middleware/error.middleware';

const router = Router();
router.use(requireAuth);

// ---------------- Employee CRUD ----------------

const createEmployeeSchema = z.object({
  employeeCode: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  department: z.string().min(1),
  jobTitle: z.string().min(1),
  managerId: z.string().uuid().optional(),
  baseSalary: z.number().positive(),
  hiredAt: z.coerce.date(),
});

router.post('/employees', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const body = createEmployeeSchema.parse(req.body);
    const employee = await prisma.employee.create({
      data: { ...body, tenantId: req.auth!.tenantId },
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'EMPLOYEE_CREATED',
      entityType: 'Employee',
      entityId: employee.id,
    });
    res.status(201).json(employee);
  } catch (err) {
    next(err);
  }
});

router.get('/employees', async (req, res, next) => {
  try {
    const employees = await prisma.employee.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: { manager: { select: { firstName: true, lastName: true } } },
      orderBy: { lastName: 'asc' },
    });
    res.json(employees);
  } catch (err) {
    next(err);
  }
});

/**
 * Org chart: builds a tree from the self-referencing manager
 * relationship. Mirrors the "recursive CTE" requirement from the
 * spec, done application-side for portability across DBs.
 */
router.get('/employees/org-chart', async (req, res, next) => {
  try {
    const employees = await prisma.employee.findMany({
      where: { tenantId: req.auth!.tenantId, status: 'ACTIVE' },
    });

    type Node = (typeof employees)[number] & { reports: Node[] };
    const byId = new Map<string, Node>(
      employees.map((e: (typeof employees)[number]): [string, Node] => [e.id, { ...e, reports: [] }])
    );
    const roots: Node[] = [];

    for (const emp of byId.values()) {
      if (emp.managerId && byId.has(emp.managerId)) {
        byId.get(emp.managerId)!.reports.push(emp);
      } else {
        roots.push(emp);
      }
    }

    res.json(roots);
  } catch (err) {
    next(err);
  }
});

// ---------------- Leave Management ----------------

const leaveRequestSchema = z.object({
  employeeId: z.string().uuid(),
  leaveType: z.string().min(1),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  reason: z.string().optional(),
});

router.post('/leave-requests', async (req, res, next) => {
  try {
    const body = leaveRequestSchema.parse(req.body);
    if (body.endDate < body.startDate) {
      throw new AppError(400, 'endDate cannot be before startDate');
    }
    const leave = await prisma.leaveRequest.create({ data: body });
    res.status(201).json(leave);
  } catch (err) {
    next(err);
  }
});

router.patch('/leave-requests/:id', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const schema = z.object({ status: z.enum(['APPROVED', 'REJECTED']) });
    const { status } = schema.parse(req.body);
    const leave = await prisma.leaveRequest.update({
      where: { id: req.params.id },
      data: { status },
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: `LEAVE_${status}`,
      entityType: 'LeaveRequest',
      entityId: leave.id,
    });
    res.json(leave);
  } catch (err) {
    next(err);
  }
});

router.get('/leave-requests', async (req, res, next) => {
  try {
    const leaves = await prisma.leaveRequest.findMany({
      where: { employee: { tenantId: req.auth!.tenantId } },
      include: { employee: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(leaves);
  } catch (err) {
    next(err);
  }
});

// ---------------- Attendance ----------------

router.post('/attendance/clock-in', async (req, res, next) => {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.body);
    const record = await prisma.attendance.create({
      data: { employeeId, clockIn: new Date() },
    });
    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

router.post('/attendance/:id/clock-out', async (req, res, next) => {
  try {
    const existing = await prisma.attendance.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError(404, 'Attendance record not found');

    const clockOut = new Date();
    const workedMs = clockOut.getTime() - existing.clockIn.getTime();
    const standardDayMs = 8 * 60 * 60 * 1000;
    const overtimeMins = Math.max(0, Math.round((workedMs - standardDayMs) / 60000));

    const record = await prisma.attendance.update({
      where: { id: req.params.id },
      data: { clockOut, overtimeMins },
    });
    res.json(record);
  } catch (err) {
    next(err);
  }
});

// ---------------- Payroll Engine ----------------

/**
 * Gross-to-net payroll calculation. Simplified statutory deduction
 * model — swap getDeductionRate() for real tax-slab logic per
 * jurisdiction in production. Processes the whole tenant's active
 * employees as one synchronous batch (a BullMQ worker would do this
 * asynchronously at scale — see docs/ARCHITECTURE.md).
 */
function getDeductionRate(grossPay: number): number {
  // Simple progressive-style placeholder slabs.
  if (grossPay <= 25000) return 0.05;
  if (grossPay <= 60000) return 0.12;
  if (grossPay <= 120000) return 0.2;
  return 0.28;
}

const runPayrollSchema = z.object({
  periodMonth: z.number().int().min(1).max(12),
  periodYear: z.number().int().min(2020),
});

router.post('/payroll/run', requireRole('TENANT_ADMIN'), async (req, res, next) => {
  try {
    const { periodMonth, periodYear } = runPayrollSchema.parse(req.body);

    const employees = await prisma.employee.findMany({
      where: { tenantId: req.auth!.tenantId, status: 'ACTIVE' },
    });

    const results = [];
    const errors = [];

    for (const employee of employees) {
      try {
        const grossPay = Number(employee.baseSalary) / 12;
        const deductionRate = getDeductionRate(grossPay);
        const deductions = Math.round(grossPay * deductionRate * 100) / 100;
        const netPay = Math.round((grossPay - deductions) * 100) / 100;

        const payslip = await prisma.payslip.upsert({
          where: { employeeId_periodMonth_periodYear: { employeeId: employee.id, periodMonth, periodYear } },
          create: {
            employeeId: employee.id,
            periodMonth,
            periodYear,
            grossPay: new Prisma.Decimal(grossPay),
            deductions: new Prisma.Decimal(deductions),
            netPay: new Prisma.Decimal(netPay),
            status: 'PROCESSED',
          },
          update: {
            grossPay: new Prisma.Decimal(grossPay),
            deductions: new Prisma.Decimal(deductions),
            netPay: new Prisma.Decimal(netPay),
            status: 'PROCESSED',
          },
        });
        results.push(payslip);
      } catch (e) {
        // Saga-style compensation: a single employee's failure doesn't
        // abort the whole run; it's recorded for manual retry.
        errors.push({ employeeId: employee.id, error: (e as Error).message });
      }
    }

    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'PAYROLL_RUN',
      entityType: 'Payslip',
      entityId: `${periodYear}-${periodMonth}`,
      diff: { processed: results.length, failed: errors.length },
    });

    res.json({ processed: results.length, failed: errors.length, errors, payslips: results });
  } catch (err) {
    next(err);
  }
});

router.get('/payroll/payslips', async (req, res, next) => {
  try {
    const payslips = await prisma.payslip.findMany({
      where: { employee: { tenantId: req.auth!.tenantId } },
      include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
      orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
    });
    res.json(payslips);
  } catch (err) {
    next(err);
  }
});

export default router;
