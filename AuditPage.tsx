import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { AuditLog } from '../types';

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [verification, setVerification] = useState<{ valid: boolean; brokenAt?: string } | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    api.get<AuditLog[]>('/audit').then((r) => setLogs(r.data));
  }, []);

  async function verify() {
    setVerifying(true);
    try {
      const { data } = await api.get('/audit/verify');
      setVerification(data);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div>
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-2xl font-bold text-amdox-navy">Audit Log</h1>
          <p className="text-slate-500 text-sm mt-1">
            Immutable, hash-chained record of every mutation across the platform.
          </p>
        </div>
        <button className="btn-secondary" disabled={verifying} onClick={verify}>
          {verifying ? 'Verifying…' : 'Verify chain integrity'}
        </button>
      </div>

      {verification && (
        <div
          className={`mt-4 rounded-md px-4 py-3 text-sm border ${
            verification.valid ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {verification.valid
            ? '✓ Hash chain is intact — no tampering or deletion detected.'
            : `✗ Chain integrity broken at log entry ${verification.brokenAt}.`}
        </div>
      )}

      <div className="card overflow-hidden mt-6">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">Timestamp</th>
              <th className="text-left px-4 py-3">Actor</th>
              <th className="text-left px-4 py-3">Action</th>
              <th className="text-left px-4 py-3">Entity</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-t border-slate-100">
                <td className="px-4 py-3 text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3">{log.user ? `${log.user.firstName} ${log.user.lastName}` : 'System'}</td>
                <td className="px-4 py-3 font-medium">{log.action}</td>
                <td className="px-4 py-3 text-slate-500">
                  {log.entityType} · {log.entityId.slice(0, 8)}…
                </td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                  No audit events yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
