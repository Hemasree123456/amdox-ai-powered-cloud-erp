import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';

const router = Router();
router.use(requireAuth);

const createProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  budget: z.number().positive(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

router.post('/', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const body = createProjectSchema.parse(req.body);
    const project = await prisma.project.create({ data: { ...body, tenantId: req.auth!.tenantId } });
    res.status(201).json(project);
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const projects = await prisma.project.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: { tasks: true },
      orderBy: { startDate: 'desc' },
    });

    // Budget variance: flags projects where actual spend exceeds
    // budget by more than 10% (F-07 acceptance criteria).
    const withVariance = projects.map((p: (typeof projects)[number]) => {
      const budget = Number(p.budget);
      const actual = Number(p.actualSpend);
      const variancePct = budget === 0 ? 0 : ((actual - budget) / budget) * 100;
      return { ...p, variancePct: Math.round(variancePct * 100) / 100, overBudgetAlert: variancePct > 10 };
    });

    res.json(withVariance);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/spend', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const { amount } = z.object({ amount: z.number() }).parse(req.body);
    const project = await prisma.project.update({
      where: { id: req.params.id },
      data: { actualSpend: { increment: amount } },
    });
    res.json(project);
  } catch (err) {
    next(err);
  }
});

// ---------------- Tasks (Gantt data) ----------------

const createTaskSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  dependsOnId: z.string().uuid().optional(),
  assigneeIds: z.array(z.string().uuid()).default([]),
});

/**
 * Creates a task with optional dependency. Validates the dependency
 * graph stays acyclic — a hard requirement for Gantt rendering and
 * the DAG validation mentioned in the spec (Day 18).
 */
router.post('/tasks', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const body = createTaskSchema.parse(req.body);

    if (body.dependsOnId) {
      const wouldCycle = await detectCycle(body.dependsOnId, body.projectId);
      if (wouldCycle) {
        throw new AppError(400, 'This dependency would create a cycle in the task graph');
      }
    }

    const task = await prisma.task.create({
      data: {
        projectId: body.projectId,
        name: body.name,
        startDate: body.startDate,
        endDate: body.endDate,
        dependsOnId: body.dependsOnId,
        assignments: { create: body.assigneeIds.map((employeeId) => ({ employeeId })) },
      },
      include: { assignments: { include: { employee: true } } },
    });

    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
});

async function detectCycle(startTaskId: string, projectId: string): Promise<boolean> {
  const tasks = await prisma.task.findMany({ where: { projectId } });
  const byId = new Map(tasks.map((t: (typeof tasks)[number]) => [t.id, t]));

  let current: string | null = startTaskId;
  const visited = new Set<string>();
  while (current) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = byId.get(current)?.dependsOnId ?? null;
  }
  return false;
}

router.patch('/tasks/:id/status', async (req, res, next) => {
  try {
    const { status } = z.object({ status: z.enum(['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE']) }).parse(req.body);
    const task = await prisma.task.update({ where: { id: req.params.id }, data: { status } });
    res.json(task);
  } catch (err) {
    next(err);
  }
});

router.get('/:projectId/gantt', async (req, res, next) => {
  try {
    const tasks = await prisma.task.findMany({
      where: { projectId: req.params.projectId },
      include: { assignments: { include: { employee: { select: { firstName: true, lastName: true } } } } },
      orderBy: { startDate: 'asc' },
    });
    res.json(tasks);
  } catch (err) {
    next(err);
  }
});

/**
 * Resource utilization heatmap: counts active task assignments per
 * employee across the date range, used by F-07's "utilisation
 * heatmap" requirement.
 */
router.get('/resource-utilization', async (req, res, next) => {
  try {
    const assignments = await prisma.taskAssignment.findMany({
      where: { task: { project: { tenantId: req.auth!.tenantId } } },
      include: { employee: { select: { id: true, firstName: true, lastName: true } }, task: true },
    });

    const byEmployee = new Map<string, { name: string; activeTasks: number }>();
    for (const a of assignments) {
      if (a.task.status === 'DONE') continue;
      const key = a.employee.id;
      const existing = byEmployee.get(key) ?? { name: `${a.employee.firstName} ${a.employee.lastName}`, activeTasks: 0 };
      existing.activeTasks += 1;
      byEmployee.set(key, existing);
    }

    res.json(Array.from(byEmployee.entries()).map(([employeeId, data]) => ({ employeeId, ...data })));
  } catch (err) {
    next(err);
  }
});

export default router;
