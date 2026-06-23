import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { Account, JournalEntry, Invoice } from '../types';

type Tab = 'ledger' | 'trial-balance' | 'invoices';

export default function FinancePage() {
  const [tab, setTab] = useState<Tab>('ledger');

  return (
    <div>
      <h1 className="text-2xl font-bold text-amdox-navy">Finance</h1>
      <p className="text-slate-500 text-sm mt-1">General ledger, journal entries, and AP/AR.</p>

      <div className="flex gap-2 mt-6 border-b border-slate-200">
        {(['ledger', 'trial-balance', 'invoices'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t ? 'border-amdox-blue text-amdox-blue' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t === 'ledger' ? 'Journal Entries' : t === 'trial-balance' ? 'Trial Balance' : 'AP / AR Invoices'}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'ledger' && <JournalEntriesPanel />}
        {tab === 'trial-balance' && <TrialBalancePanel />}
        {tab === 'invoices' && <InvoicesPanel />}
      </div>
    </div>
  );
}

function JournalEntriesPanel() {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  function load() {
    api.get<JournalEntry[]>('/finance/journal-entries').then((r) => setEntries(r.data));
    api.get<Account[]>('/finance/accounts').then((r) => setAccounts(r.data));
  }

  useEffect(load, []);

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="font-semibold text-amdox-navy">Posted Journal Entries</h2>
        <button className="btn-primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? 'Cancel' : '+ New Entry'}
        </button>
      </div>

      {showForm && (
        <NewJournalEntryForm
          accounts={accounts}
          onCreated={() => {
            setShowForm(false);
            load();
          }}
          onError={setError}
        />
      )}
      {error && <p className="text-red-600 text-sm mb-3">{error}</p>}

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">Reference</th>
              <th className="text-left px-4 py-3">Date</th>
              <th className="text-left px-4 py-3">Description</th>
              <th className="text-right px-4 py-3">Total Debit</th>
              <th className="text-right px-4 py-3">Total Credit</th>
              <th className="text-left px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => {
              const totalDebit = e.lines.reduce((s, l) => s + Number(l.debit), 0);
              const totalCredit = e.lines.reduce((s, l) => s + Number(l.credit), 0);
              return (
                <tr key={e.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-medium">{e.reference}</td>
                  <td className="px-4 py-3 text-slate-500">{new Date(e.entryDate).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-slate-600">{e.description}</td>
                  <td className="px-4 py-3 text-right">${totalDebit.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">${totalCredit.toLocaleString()}</td>
                  <td className="px-4 py-3">
                    <span className="badge bg-green-100 text-green-700">{e.status}</span>
                  </td>
                </tr>
              );
            })}
            {entries.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No journal entries yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewJournalEntryForm({
  accounts,
  onCreated,
  onError,
}: {
  accounts: Account[];
  onCreated: () => void;
  onError: (msg: string | null) => void;
}) {
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState([
    { accountId: '', debit: '', credit: '' },
    { accountId: '', debit: '', credit: '' },
  ]);

  const totalDebit = lines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0);
  const balanced = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;

  async function submit() {
    onError(null);
    try {
      await api.post('/finance/journal-entries', {
        reference,
        description,
        entryDate: new Date().toISOString(),
        lines: lines.map((l) => ({
          accountId: l.accountId,
          debit: parseFloat(l.debit) || 0,
          credit: parseFloat(l.credit) || 0,
        })),
      });
      onCreated();
    } catch (err: any) {
      onError(err?.response?.data?.error ?? 'Failed to create journal entry.');
    }
  }

  return (
    <div className="card p-5 mb-5 space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label-text">Reference</label>
          <input className="input-field mt-1" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="JE-0003" />
        </div>
        <div>
          <label className="label-text">Description</label>
          <input className="input-field mt-1" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
      </div>

      <div className="space-y-2">
        <label className="label-text">Lines (debits must equal credits)</label>
        {lines.map((line, idx) => (
          <div key={idx} className="grid grid-cols-[1fr_120px_120px] gap-2">
            <select
              className="input-field"
              value={line.accountId}
              onChange={(e) => {
                const next = [...lines];
                next[idx].accountId = e.target.value;
                setLines(next);
              }}
            >
              <option value="">Select account…</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
            <input
              className="input-field"
              placeholder="Debit"
              type="number"
              value={line.debit}
              onChange={(e) => {
                const next = [...lines];
                next[idx].debit = e.target.value;
                setLines(next);
              }}
            />
            <input
              className="input-field"
              placeholder="Credit"
              type="number"
              value={line.credit}
              onChange={(e) => {
                const next = [...lines];
                next[idx].credit = e.target.value;
                setLines(next);
              }}
            />
          </div>
        ))}
        <button
          className="text-sm text-amdox-blue font-medium"
          onClick={() => setLines([...lines, { accountId: '', debit: '', credit: '' }])}
        >
          + Add line
        </button>
      </div>

      <div className="flex justify-between items-center text-sm">
        <span className={balanced ? 'text-green-600' : 'text-amdox-red'}>
          Debit total: ${totalDebit.toFixed(2)} · Credit total: ${totalCredit.toFixed(2)}{' '}
          {balanced ? '✓ Balanced' : '— must balance to post'}
        </span>
        <button className="btn-primary" disabled={!balanced || !reference} onClick={submit}>
          Post Entry
        </button>
      </div>
    </div>
  );
}

function TrialBalancePanel() {
  const [data, setData] = useState<{ rows: any[]; totalDebit: number; totalCredit: number; balanced: boolean } | null>(null);

  useEffect(() => {
    api.get('/finance/trial-balance').then((r) => setData(r.data));
  }, []);

  if (!data) return <p className="text-slate-400 text-sm">Loading…</p>;

  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
          <tr>
            <th className="text-left px-4 py-3">Code</th>
            <th className="text-left px-4 py-3">Account</th>
            <th className="text-left px-4 py-3">Type</th>
            <th className="text-right px-4 py-3">Debit</th>
            <th className="text-right px-4 py-3">Credit</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, idx) => (
            <tr key={idx} className="border-t border-slate-100">
              <td className="px-4 py-3">{r.code}</td>
              <td className="px-4 py-3 font-medium">{r.name}</td>
              <td className="px-4 py-3 text-slate-500">{r.type}</td>
              <td className="px-4 py-3 text-right">${r.debit.toLocaleString()}</td>
              <td className="px-4 py-3 text-right">${r.credit.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-50 font-semibold">
          <tr className="border-t border-slate-200">
            <td colSpan={3} className="px-4 py-3">
              Total {data.balanced && <span className="text-green-600 ml-2">✓ Balanced</span>}
            </td>
            <td className="px-4 py-3 text-right">${data.totalDebit.toLocaleString()}</td>
            <td className="px-4 py-3 text-right">${data.totalCredit.toLocaleString()}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function InvoicesPanel() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [aging, setAging] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    api.get<Invoice[]>('/finance/invoices').then((r) => setInvoices(r.data));
    api.get('/finance/invoices/aging-report').then((r) => setAging(r.data));
  }, []);

  return (
    <div className="space-y-6">
      {aging && (
        <div className="grid grid-cols-5 gap-3">
          {Object.entries(aging).map(([bucket, amount]) => (
            <div key={bucket} className="stat-card">
              <span className="label-text">{bucket} days</span>
              <span className="text-lg font-bold text-amdox-navy">${amount.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">Invoice #</th>
              <th className="text-left px-4 py-3">Type</th>
              <th className="text-left px-4 py-3">Party</th>
              <th className="text-right px-4 py-3">Amount</th>
              <th className="text-left px-4 py-3">Due Date</th>
              <th className="text-left px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-medium">{inv.invoiceNo}</td>
                <td className="px-4 py-3">{inv.type}</td>
                <td className="px-4 py-3">{inv.vendor?.name ?? inv.customerName ?? '—'}</td>
                <td className="px-4 py-3 text-right">
                  {inv.currency} {Number(inv.amount).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-slate-500">{new Date(inv.dueDate).toLocaleDateString()}</td>
                <td className="px-4 py-3">
                  <span className="badge bg-slate-100 text-slate-700">{inv.status}</span>
                </td>
              </tr>
            ))}
            {invoices.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No invoices yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
