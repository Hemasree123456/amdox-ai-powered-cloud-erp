import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { recordAuditLog } from '../../utils/audit';
import { AppError } from '../../middleware/error.middleware';

const router = Router();
router.use(requireAuth);

// ---------------- Chart of Accounts ----------------

const createAccountSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  currency: z.string().default('USD'),
});

router.get('/accounts', async (req, res, next) => {
  try {
    const accounts = await prisma.account.findMany({
      where: { tenantId: req.auth!.tenantId, isActive: true },
      orderBy: { code: 'asc' },
    });
    res.json(accounts);
  } catch (err) {
    next(err);
  }
});

router.post('/accounts', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const body = createAccountSchema.parse(req.body);
    const account = await prisma.account.create({
      data: { ...body, tenantId: req.auth!.tenantId },
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'ACCOUNT_CREATED',
      entityType: 'Account',
      entityId: account.id,
      diff: body,
    });
    res.status(201).json(account);
  } catch (err) {
    next(err);
  }
});

// ---------------- Journal Entries (double-entry GL) ----------------

const journalLineSchema = z.object({
  accountId: z.string().uuid(),
  debit: z.number().min(0).default(0),
  credit: z.number().min(0).default(0),
  memo: z.string().optional(),
});

const createJournalEntrySchema = z.object({
  reference: z.string().min(1),
  description: z.string().optional(),
  entryDate: z.coerce.date(),
  lines: z.array(journalLineSchema).min(2), // double-entry requires at least 2 lines
});

/**
 * Creates a journal entry enforcing strict double-entry bookkeeping:
 * total debits must equal total credits. This is the single most
 * important invariant in the entire Finance module (Acceptance
 * Criteria F-02: "Zero unbalanced entries").
 */
router.post('/journal-entries', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const body = createJournalEntrySchema.parse(req.body);

    const totalDebit = body.lines.reduce((sum, l) => sum + l.debit, 0);
    const totalCredit = body.lines.reduce((sum, l) => sum + l.credit, 0);

    if (Math.abs(totalDebit - totalCredit) > 0.001) {
      throw new AppError(
        400,
        `Unbalanced journal entry: total debits (${totalDebit}) must equal total credits (${totalCredit})`
      );
    }
    if (totalDebit === 0) {
      throw new AppError(400, 'Journal entry cannot have zero value on both sides');
    }

    const entry = await prisma.journalEntry.create({
      data: {
        tenantId: req.auth!.tenantId,
        reference: body.reference,
        description: body.description,
        entryDate: body.entryDate,
        status: 'POSTED',
        createdById: req.auth!.userId,
        lines: {
          create: body.lines.map((l) => ({
            accountId: l.accountId,
            debit: new Prisma.Decimal(l.debit),
            credit: new Prisma.Decimal(l.credit),
            memo: l.memo,
          })),
        },
      },
      include: { lines: { include: { account: true } } },
    });

    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'JOURNAL_ENTRY_POSTED',
      entityType: 'JournalEntry',
      entityId: entry.id,
      diff: { totalDebit, totalCredit, lineCount: body.lines.length },
    });

    res.status(201).json(entry);
  } catch (err) {
    next(err);
  }
});

router.get('/journal-entries', async (req, res, next) => {
  try {
    const entries = await prisma.journalEntry.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: { lines: { include: { account: true } } },
      orderBy: { entryDate: 'desc' },
      take: 100,
    });
    res.json(entries);
  } catch (err) {
    next(err);
  }
});

/**
 * Trial balance: sum of debits/credits per account.
 * The foundation of every financial statement.
 */
router.get('/trial-balance', async (req, res, next) => {
  try {
    const lines = await prisma.journalLine.findMany({
      where: { entry: { tenantId: req.auth!.tenantId, status: 'POSTED' } },
      include: { account: true },
    });

    const byAccount = new Map<string, { code: string; name: string; type: string; debit: number; credit: number }>();
    for (const line of lines) {
      const key = line.accountId;
      const existing = byAccount.get(key) ?? {
        code: line.account.code,
        name: line.account.name,
        type: line.account.type,
        debit: 0,
        credit: 0,
      };
      existing.debit += Number(line.debit);
      existing.credit += Number(line.credit);
      byAccount.set(key, existing);
    }

    const rows = Array.from(byAccount.values());
    const totalDebit = rows.reduce((s, r) => s + r.debit, 0);
    const totalCredit = rows.reduce((s, r) => s + r.credit, 0);

    res.json({ rows, totalDebit, totalCredit, balanced: Math.abs(totalDebit - totalCredit) < 0.01 });
  } catch (err) {
    next(err);
  }
});

// ---------------- AP / AR Invoices ----------------

const createInvoiceSchema = z.object({
  type: z.enum(['PAYABLE', 'RECEIVABLE']),
  vendorId: z.string().uuid().optional(),
  customerName: z.string().optional(),
  invoiceNo: z.string().min(1),
  amount: z.number().positive(),
  currency: z.string().default('USD'),
  dueDate: z.coerce.date(),
});

router.post('/invoices', async (req, res, next) => {
  try {
    const body = createInvoiceSchema.parse(req.body);
    const invoice = await prisma.invoice.create({
      data: { ...body, tenantId: req.auth!.tenantId },
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'INVOICE_CREATED',
      entityType: 'Invoice',
      entityId: invoice.id,
      diff: { amount: body.amount, type: body.type },
    });
    res.status(201).json(invoice);
  } catch (err) {
    next(err);
  }
});

router.get('/invoices', async (req, res, next) => {
  try {
    const { type, status } = req.query;
    const invoices = await prisma.invoice.findMany({
      where: {
        tenantId: req.auth!.tenantId,
        ...(type ? { type: type as 'PAYABLE' | 'RECEIVABLE' } : {}),
        ...(status ? { status: status as never } : {}),
      },
      include: { vendor: true },
      orderBy: { dueDate: 'asc' },
    });
    res.json(invoices);
  } catch (err) {
    next(err);
  }
});

/**
 * Aging report: buckets outstanding invoices by days-past-due.
 * Standard AP/AR acceptance criteria deliverable.
 */
router.get('/invoices/aging-report', async (req, res, next) => {
  try {
    const invoices = await prisma.invoice.findMany({
      where: { tenantId: req.auth!.tenantId, status: { in: ['PENDING', 'OVERDUE', 'APPROVED'] } },
    });

    const now = Date.now();
    const buckets = { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };

    for (const inv of invoices) {
      const daysPastDue = Math.floor((now - inv.dueDate.getTime()) / (1000 * 60 * 60 * 24));
      const amount = Number(inv.amount);
      if (daysPastDue <= 0) buckets.current += amount;
      else if (daysPastDue <= 30) buckets['1-30'] += amount;
      else if (daysPastDue <= 60) buckets['31-60'] += amount;
      else if (daysPastDue <= 90) buckets['61-90'] += amount;
      else buckets['90+'] += amount;
    }

    res.json(buckets);
  } catch (err) {
    next(err);
  }
});

router.patch('/invoices/:id/status', requireRole('TENANT_ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const statusSchema = z.object({ status: z.enum(['PENDING', 'MATCHED', 'APPROVED', 'PAID', 'OVERDUE', 'DISPUTED']) });
    const { status } = statusSchema.parse(req.body);

    const invoice = await prisma.invoice.update({
      where: { id: req.params.id },
      data: { status },
    });

    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'INVOICE_STATUS_CHANGED',
      entityType: 'Invoice',
      entityId: invoice.id,
      diff: { newStatus: status },
    });

    res.json(invoice);
  } catch (err) {
    next(err);
  }
});

export default router;
