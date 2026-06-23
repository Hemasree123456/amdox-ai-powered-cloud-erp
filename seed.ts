import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding AMDOX ERP demo data...');

  const passwordHash = await bcrypt.hash('Demo@1234', 12);

  const tenant = await prisma.tenant.create({
    data: {
      name: 'Acme Manufacturing Co.',
      domain: 'acme-demo',
      users: {
        create: [
          { email: 'admin@acme.com', passwordHash, firstName: 'Avery', lastName: 'Admin', role: 'TENANT_ADMIN' },
          { email: 'manager@acme.com', passwordHash, firstName: 'Morgan', lastName: 'Manager', role: 'MANAGER' },
          { email: 'viewer@acme.com', passwordHash, firstName: 'Vic', lastName: 'Viewer', role: 'VIEWER' },
        ],
      },
    },
    include: { users: true },
  });

  // ---- Chart of Accounts ----
  const accounts = await Promise.all([
    prisma.account.create({ data: { tenantId: tenant.id, code: '1000', name: 'Cash', type: 'ASSET' } }),
    prisma.account.create({ data: { tenantId: tenant.id, code: '1200', name: 'Accounts Receivable', type: 'ASSET' } }),
    prisma.account.create({ data: { tenantId: tenant.id, code: '2000', name: 'Accounts Payable', type: 'LIABILITY' } }),
    prisma.account.create({ data: { tenantId: tenant.id, code: '3000', name: 'Owner Equity', type: 'EQUITY' } }),
    prisma.account.create({ data: { tenantId: tenant.id, code: '4000', name: 'Sales Revenue', type: 'REVENUE' } }),
    prisma.account.create({ data: { tenantId: tenant.id, code: '5000', name: 'Operating Expenses', type: 'EXPENSE' } }),
  ]);

  await prisma.journalEntry.create({
    data: {
      tenantId: tenant.id,
      reference: 'JE-0001',
      description: 'Initial capital injection',
      entryDate: new Date(),
      status: 'POSTED',
      createdById: tenant.users[0].id,
      lines: {
        create: [
          { accountId: accounts[0].id, debit: new Prisma.Decimal(100000), credit: new Prisma.Decimal(0) },
          { accountId: accounts[3].id, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100000) },
        ],
      },
    },
  });

  await prisma.journalEntry.create({
    data: {
      tenantId: tenant.id,
      reference: 'JE-0002',
      description: 'Q2 product sale',
      entryDate: new Date(),
      status: 'POSTED',
      createdById: tenant.users[0].id,
      lines: {
        create: [
          { accountId: accounts[1].id, debit: new Prisma.Decimal(15000), credit: new Prisma.Decimal(0) },
          { accountId: accounts[4].id, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(15000) },
        ],
      },
    },
  });

  // ---- Vendors ----
  const vendor = await prisma.vendor.create({
    data: { tenantId: tenant.id, name: 'Global Components Ltd.', email: 'orders@globalcomponents.example', rating: 4.5 },
  });

  // ---- Inventory + demand history (90 days, for forecasting) ----
  const item = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      sku: 'SKU-1001',
      name: 'Precision Bearing Unit',
      category: 'Mechanical Parts',
      quantity: 120,
      reorderPoint: 30,
      reorderQty: 200,
      unitCost: new Prisma.Decimal(8.5),
    },
  });

  const today = new Date();
  const demandRecords = [];
  for (let i = 90; i >= 1; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    // Simulated demand: base 10/day with mild upward trend + weekday noise
    const trend = (90 - i) * 0.08;
    const noise = Math.sin(i / 3) * 3 + Math.random() * 2;
    const units = Math.max(1, Math.round(10 + trend + noise));
    demandRecords.push({ itemId: item.id, date, unitsSold: units });
  }
  await prisma.demandRecord.createMany({ data: demandRecords });

  // ---- Employees ----
  const ceo = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeCode: 'EMP-001',
      firstName: 'Dana',
      lastName: 'Director',
      department: 'Executive',
      jobTitle: 'CEO',
      baseSalary: new Prisma.Decimal(180000),
      hiredAt: new Date('2020-01-15'),
    },
  });

  const engManager = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeCode: 'EMP-002',
      firstName: 'Priya',
      lastName: 'Patel',
      department: 'Engineering',
      jobTitle: 'Engineering Manager',
      managerId: ceo.id,
      baseSalary: new Prisma.Decimal(130000),
      hiredAt: new Date('2021-03-01'),
    },
  });

  await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeCode: 'EMP-003',
      firstName: 'Sam',
      lastName: 'Lee',
      department: 'Engineering',
      jobTitle: 'Software Engineer',
      managerId: engManager.id,
      baseSalary: new Prisma.Decimal(95000),
      hiredAt: new Date('2023-06-10'),
    },
  });

  // ---- Project ----
  const project = await prisma.project.create({
    data: {
      tenantId: tenant.id,
      name: 'ERP Module Rollout',
      description: 'Internal rollout of finance and HR modules',
      status: 'IN_PROGRESS',
      budget: new Prisma.Decimal(50000),
      actualSpend: new Prisma.Decimal(38000),
      startDate: new Date('2026-04-01'),
      endDate: new Date('2026-06-30'),
    },
  });

  await prisma.task.create({
    data: {
      projectId: project.id,
      name: 'Finance module integration testing',
      status: 'IN_PROGRESS',
      startDate: new Date('2026-04-10'),
      endDate: new Date('2026-04-20'),
    },
  });

  console.log('Seed complete.');
  console.log('---------------------------------------------------');
  console.log('Demo login:');
  console.log('  Tenant domain: acme-demo');
  console.log('  Admin:   admin@acme.com   / Demo@1234');
  console.log('  Manager: manager@acme.com / Demo@1234');
  console.log('  Viewer:  viewer@acme.com  / Demo@1234');
  console.log('---------------------------------------------------');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
