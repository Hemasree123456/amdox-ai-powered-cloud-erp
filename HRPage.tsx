import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { Employee, LeaveRequest } from '../types';

type Tab = 'employees' | 'leave' | 'payroll';

export default function HRPage() {
  const [tab, setTab] = useState<Tab>('employees');

  return (
    <div>
      <h1 className="text-2xl font-bold text-amdox-navy">HR & Payroll</h1>
      <p className="text-slate-500 text-sm mt-1">Employee lifecycle, leave, and payroll processing.</p>

      <div className="flex gap-2 mt-6 border-b border-slate-200">
        {(['employees', 'leave', 'payroll'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t ? 'border-amdox-blue text-amdox-blue' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t === 'employees' ? 'Employees' : t === 'leave' ? 'Leave Requests' : 'Payroll'}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'employees' && <EmployeesPanel />}
        {tab === 'leave' && <LeavePanel />}
        {tab === 'payroll' && <PayrollPanel />}
      </div>
    </div>
  );
}

function EmployeesPanel() {
  const [employees, setEmployees] = useState<Employee[]>([]);

  useEffect(() => {
    api.get<Employee[]>('/hr/employees').then((r) => setEmployees(r.data));
  }, []);

  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
          <tr>
            <th className="text-left px-4 py-3">Code</th>
            <th className="text-left px-4 py-3">Name</th>
            <th className="text-left px-4 py-3">Department</th>
            <th className="text-left px-4 py-3">Title</th>
            <th className="text-left px-4 py-3">Manager</th>
            <th className="text-right px-4 py-3">Annual Salary</th>
            <th className="text-left px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          {employees.map((e) => (
            <tr key={e.id} className="border-t border-slate-100">
              <td className="px-4 py-3 font-mono text-xs">{e.employeeCode}</td>
              <td className="px-4 py-3 font-medium">
                {e.firstName} {e.lastName}
              </td>
              <td className="px-4 py-3">{e.department}</td>
              <td className="px-4 py-3 text-slate-500">{e.jobTitle}</td>
              <td className="px-4 py-3 text-slate-500">
                {e.manager ? `${e.manager.firstName} ${e.manager.lastName}` : '—'}
              </td>
              <td className="px-4 py-3 text-right">${Number(e.baseSalary).toLocaleString()}</td>
              <td className="px-4 py-3">
                <span className="badge bg-green-100 text-green-700">{e.status}</span>
              </td>
            </tr>
          ))}
          {employees.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                No employees yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function LeavePanel() {
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);

  function load() {
    api.get<LeaveRequest[]>('/hr/leave-requests').then((r) => setLeaves(r.data));
  }
  useEffect(load, []);

  async function updateStatus(id: string, status: 'APPROVED' | 'REJECTED') {
    await api.patch(`/hr/leave-requests/${id}`, { status });
    load();
  }

  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
          <tr>
            <th className="text-left px-4 py-3">Employee</th>
            <th className="text-left px-4 py-3">Type</th>
            <th className="text-left px-4 py-3">Dates</th>
            <th className="text-left px-4 py-3">Status</th>
            <th className="text-left px-4 py-3">Actions</th>
          </tr>
        </thead>
        <tbody>
          {leaves.map((l) => (
            <tr key={l.id} className="border-t border-slate-100">
              <td className="px-4 py-3 font-medium">
                {l.employee ? `${l.employee.firstName} ${l.employee.lastName}` : '—'}
              </td>
              <td className="px-4 py-3">{l.leaveType}</td>
              <td className="px-4 py-3 text-slate-500">
                {new Date(l.startDate).toLocaleDateString()} – {new Date(l.endDate).toLocaleDateString()}
              </td>
              <td className="px-4 py-3">
                <span
                  className={`badge ${
                    l.status === 'APPROVED'
                      ? 'bg-green-100 text-green-700'
                      : l.status === 'REJECTED'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {l.status}
                </span>
              </td>
              <td className="px-4 py-3">
                {l.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button className="text-xs text-green-700 font-medium" onClick={() => updateStatus(l.id, 'APPROVED')}>
                      Approve
                    </button>
                    <button className="text-xs text-red-700 font-medium" onClick={() => updateStatus(l.id, 'REJECTED')}>
                      Reject
                    </button>
                  </div>
                )}
              </td>
            </tr>
          ))}
          {leaves.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                No leave requests yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function PayrollPanel() {
  const [payslips, setPayslips] = useState<any[]>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ processed: number; failed: number } | null>(null);
  const now = new Date();

  function load() {
    api.get('/hr/payroll/payslips').then((r) => setPayslips(r.data));
  }
  useEffect(load, []);

  async function runPayroll() {
    setRunning(true);
    setResult(null);
    try {
      const { data } = await api.post('/hr/payroll/run', {
        periodMonth: now.getMonth() + 1,
        periodYear: now.getFullYear(),
      });
      setResult({ processed: data.processed, failed: data.failed });
      load();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <div className="card p-5 mb-5 flex justify-between items-center">
        <div>
          <h2 className="font-semibold text-amdox-navy">
            Run payroll — {now.toLocaleString('default', { month: 'long' })} {now.getFullYear()}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Calculates gross-to-net pay for every active employee using current base salary.
          </p>
        </div>
        <button className="btn-primary" disabled={running} onClick={runPayroll}>
          {running ? 'Processing…' : 'Run Payroll'}
        </button>
      </div>

      {result && (
        <p className="text-sm text-green-700 mb-4">
          Processed {result.processed} payslip(s){result.failed > 0 ? `, ${result.failed} failed` : ''}.
        </p>
      )}

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">Employee</th>
              <th className="text-left px-4 py-3">Period</th>
              <th className="text-right px-4 py-3">Gross</th>
              <th className="text-right px-4 py-3">Deductions</th>
              <th className="text-right px-4 py-3">Net Pay</th>
              <th className="text-left px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {payslips.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-medium">
                  {p.employee.firstName} {p.employee.lastName}
                </td>
                <td className="px-4 py-3 text-slate-500">
                  {p.periodMonth}/{p.periodYear}
                </td>
                <td className="px-4 py-3 text-right">${Number(p.grossPay).toLocaleString()}</td>
                <td className="px-4 py-3 text-right">${Number(p.deductions).toLocaleString()}</td>
                <td className="px-4 py-3 text-right font-semibold">${Number(p.netPay).toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className="badge bg-green-100 text-green-700">{p.status}</span>
                </td>
              </tr>
            ))}
            {payslips.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No payslips generated yet. Run payroll to get started.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
