import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { fetchBenchmark } from '../api/client';

export default function BenchmarkPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchBenchmark()
      .then(setData)
      .catch((err) => setError(err?.response?.data?.detail || 'Benchmark data not available yet.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-12 text-center">
        <div className="w-8 h-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-slate-300 text-sm">Loading benchmark results...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-sm text-rose-300">
        {error}
      </div>
    );
  }

  const fractions = data.fractions_pct || [];
  const chartData = fractions.map((pct) => {
    const r = data.runs[String(pct)];
    return {
      pct: `${pct}%`,
      phys_rmse: r.physics_only.rmse,
      ml_rmse: r.ml_baseline.rmse,
      pinn_rmse: r.pinn.rmse,
      phys_acc: +(r.physics_only.fault_accuracy * 100).toFixed(2),
      ml_acc: +(r.ml_baseline.fault_accuracy * 100).toFixed(2),
      pinn_acc: +(r.pinn.fault_accuracy * 100).toFixed(2),
    };
  });

  const run100 = data.runs['100'];
  const violationData = [
    { model: 'Physics-Only', rate: run100.physics_only.physical_violation_rate_pct },
    { model: 'ML Baseline', rate: run100.ml_baseline.physical_violation_rate_pct },
    { model: 'PhysiQ PINN', rate: run100.pinn.physical_violation_rate_pct },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white tracking-tight">Model Benchmark: Physics vs. ML vs. PINN</h2>
        <p className="text-sm text-slate-400 mt-1">
          Evaluated across 10%, 25%, 50%, and 100% training splits ({data.dataset_size?.toLocaleString()} curves total, {data.test_size?.toLocaleString()} held-out test)
        </p>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">I-V RMSE vs. Training Data %</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="pct" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="phys_rmse" name="Physics-Only" stroke="#94a3b8" strokeWidth={2} />
                <Line type="monotone" dataKey="ml_rmse" name="ML Baseline" stroke="#f59e0b" strokeWidth={2} />
                <Line type="monotone" dataKey="pinn_rmse" name="PhysiQ PINN" stroke="#10b981" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">Fault Accuracy (%) vs. Data %</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="pct" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} domain={[50, 100]} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="phys_acc" name="Physics-Only" stroke="#94a3b8" strokeWidth={2} />
                <Line type="monotone" dataKey="ml_acc" name="ML Baseline" stroke="#f59e0b" strokeWidth={2} />
                <Line type="monotone" dataKey="pinn_acc" name="PhysiQ PINN" stroke="#10b981" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">Physics-Violation Rate (100% Data)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={violationData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="model" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} unit="%" />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                <Bar dataKey="rate" name="Violation %" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="bg-slate-950/80 text-slate-400 uppercase text-[11px]">
            <tr>
              <th className="px-4 py-3">Data %</th>
              <th className="px-4 py-3">Model</th>
              <th className="px-4 py-3">I-V RMSE (A)</th>
              <th className="px-4 py-3">Fault Acc (%)</th>
              <th className="px-4 py-3">Macro F1</th>
              <th className="px-4 py-3">Physics Violations (%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {fractions.flatMap((pct) => {
              const r = data.runs[String(pct)];
              return [
                ['Physics-Only', r.physics_only],
                ['ML Baseline (RF+MLP)', r.ml_baseline],
                ['PhysiQ PINN', r.pinn],
              ].map(([name, m]) => (
                <tr key={`${pct}-${name}`} className={name === 'PhysiQ PINN' ? 'bg-emerald-500/5' : ''}>
                  <td className="px-4 py-2.5 font-mono text-slate-300">{pct}%</td>
                  <td className={`px-4 py-2.5 font-medium ${name === 'PhysiQ PINN' ? 'text-emerald-300' : 'text-slate-200'}`}>
                    {name}
                  </td>
                  <td className="px-4 py-2.5 font-mono">{m.rmse.toFixed(4)}</td>
                  <td className="px-4 py-2.5 font-mono">{(m.fault_accuracy * 100).toFixed(2)}%</td>
                  <td className="px-4 py-2.5 font-mono">{m.fault_f1.toFixed(4)}</td>
                  <td className="px-4 py-2.5 font-mono">{m.physical_violation_rate_pct.toFixed(2)}%</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
