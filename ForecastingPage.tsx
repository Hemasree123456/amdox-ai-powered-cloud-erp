import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { api } from '../api/client';
import { ForecastDashboardRow } from '../types';

export default function ForecastingPage() {
  const [rows, setRows] = useState<ForecastDashboardRow[]>([]);
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  const [chartData, setChartData] = useState<any[]>([]);
  const [running, setRunning] = useState(false);
  const [mape, setMape] = useState<number | null>(null);

  function load() {
    api.get<ForecastDashboardRow[]>('/forecasting/dashboard').then((r) => {
      setRows(r.data);
      if (r.data.length > 0 && !selectedItem) setSelectedItem(r.data[0].itemId);
    });
  }
  useEffect(load, []);

  useEffect(() => {
    const row = rows.find((r) => r.itemId === selectedItem);
    if (row?.latestForecast) {
      setChartData(row.latestForecast.predicted.map((p) => ({ date: p.date.slice(5), predicted: p.predictedUnits })));
      setMape(row.latestForecast.mape);
    } else {
      setChartData([]);
      setMape(null);
    }
  }, [selectedItem, rows]);

  async function runForecast() {
    if (!selectedItem) return;
    setRunning(true);
    try {
      await api.post('/forecasting/run', { itemId: selectedItem, horizonDays: 30 });
      load();
    } finally {
      setRunning(false);
    }
  }

  const selectedRow = rows.find((r) => r.itemId === selectedItem);

  return (
    <div>
      <h1 className="text-2xl font-bold text-amdox-navy">AI Demand Forecasting</h1>
      <p className="text-slate-500 text-sm mt-1">
        30-day SKU-level demand prediction using a weighted moving average + linear trend model, computed live
        from real sales history.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 mt-6">
        <div className="card p-4">
          <h2 className="label-text mb-3">Inventory Items</h2>
          <div className="space-y-1">
            {rows.map((row) => (
              <button
                key={row.itemId}
                onClick={() => setSelectedItem(row.itemId)}
                className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                  selectedItem === row.itemId ? 'bg-amdox-blue text-white' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <div className="font-medium">{row.name}</div>
                <div className={`text-xs ${selectedItem === row.itemId ? 'text-blue-100' : 'text-slate-400'}`}>
                  {row.sku} · stock {row.currentStock}
                </div>
              </button>
            ))}
            {rows.length === 0 && <p className="text-slate-400 text-sm">No inventory items yet.</p>}
          </div>
        </div>

        <div>
          <div className="flex justify-between items-center mb-4">
            <div>
              <h2 className="font-semibold text-amdox-navy">{selectedRow?.name ?? 'Select an item'}</h2>
              {mape !== null && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Backtested MAPE: <span className="font-semibold">{mape}%</span>{' '}
                  {mape < 12 ? <span className="text-green-600">— meets target (&lt;12%)</span> : <span className="text-amber-600">— above target</span>}
                </p>
              )}
            </div>
            <button className="btn-primary" disabled={!selectedItem || running} onClick={runForecast}>
              {running ? 'Running model…' : 'Generate / Refresh Forecast'}
            </button>
          </div>

          <div className="card p-5 h-96">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" fontSize={12} stroke="#64748b" />
                  <YAxis fontSize={12} stroke="#64748b" />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="predicted" name="Predicted units/day" stroke="#1E4FD8" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                No forecast generated yet — click "Generate / Refresh Forecast".
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
