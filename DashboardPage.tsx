import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { DashboardSummary } from '../types';

function StatCard({ label, value, hint, alert }: { label: string; value: string; hint?: string; alert?: boolean }) {
  return (
    <div className={`stat-card ${alert ? 'border-amdox-red/40 bg-red-50/50' : ''}`}>
      <span className="label-text">{label}</span>
      <span className="text-2xl font-bold text-amdox-navy">{value}</span>
      {hint && <span className={`text-xs ${alert ? 'text-amdox-red font-medium' : 'text-slate-500'}`}>{hint}</span>}
    </div>
  );
}

export default function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<DashboardSummary>('/dashboard/summary')
      .then((res) => setSummary(res.data))
      .catch(() => setError('Could not load dashboard summary.'));
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-amdox-navy">Executive Dashboard</h1>
      <p className="text-slate-500 text-sm mt-1">Real-time view across all ERP modules.</p>

      {error && <p className="text-red-600 text-sm mt-4">{error}</p>}

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-6">
          <StatCard label="Active Employees" value={summary.activeEmployees.toString()} />
          <StatCard
            label="Accounts Payable"
            value={`$${Number(summary.accountsPayable.total).toLocaleString()}`}
            hint={`${summary.accountsPayable.count} open invoices`}
          />
          <StatCard
            label="Accounts Receivable"
            value={`$${Number(summary.accountsReceivable.total).toLocaleString()}`}
            hint={`${summary.accountsReceivable.count} open invoices`}
          />
          <StatCard label="Active Projects" value={summary.activeProjects.toString()} />
          <StatCard
            label="Low Stock Alerts"
            value={summary.lowStockAlertCount.toString()}
            hint={summary.lowStockAlertCount > 0 ? 'Items at or below reorder point' : 'All items healthy'}
            alert={summary.lowStockAlertCount > 0}
          />
          <StatCard label="Pending Leave Requests" value={summary.pendingLeaveRequests.toString()} />
        </div>
      )}

      <div className="card p-6 mt-8">
        <h2 className="font-semibold text-amdox-navy mb-2">Getting started</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Use the sidebar to manage the General Ledger and AP/AR aging in <strong>Finance</strong>, employee
          records and payroll in <strong>HR & Payroll</strong>, vendors and stock in{' '}
          <strong>Supply Chain</strong>, demand predictions in <strong>AI Forecasting</strong>, and milestone
          tracking in <strong>Projects</strong>. Every mutation across modules is recorded in the tamper-evident{' '}
          <strong>Audit Log</strong>.
        </p>
      </div>
    </div>
  );
}
