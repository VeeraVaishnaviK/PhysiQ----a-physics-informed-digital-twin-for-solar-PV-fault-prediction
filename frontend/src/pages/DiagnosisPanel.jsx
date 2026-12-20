import React, { useEffect, useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { diagnoseCurve, simulateCurve } from '../api/client';
import FaultBadge from '../components/FaultBadge';
import HealthGauge from '../components/HealthGauge';

const SAMPLE_SCENARIOS = [
  { id: 'hot_spot', label: 'Hot Spot Sample' },
  { id: 'degradation', label: 'High Rs Degradation Sample' },
  { id: 'partial_shading', label: 'Partial Shading Sample' },
  { id: 'soiling', label: 'Soiling Sample' },
  { id: 'bypass_diode_failure', label: 'Bypass Diode Failure Sample' },
  { id: 'healthy', label: 'Healthy Baseline Sample' },
];

export default function DiagnosisPanel({ initialCurve }) {
  const [selectedPreset, setSelectedPreset] = useState('hot_spot');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runDiagnosis = async (curvePayload) => {
    setLoading(true);
    setError('');
    try {
      const diag = await diagnoseCurve(curvePayload);
      setResult(diag);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Diagnosis failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunPreset = async (preset = selectedPreset) => {
    setLoading(true);
    setError('');
    try {
      const sim = await simulateCurve({
        fault_type: preset,
        irradiance: 950,
        temperature: 34,
        shading_ratio: preset === 'partial_shading' ? 0.5 : 0,
        soiling_ratio: preset === 'soiling' ? 0.35 : 0,
        noise_std: 0.025,
      });
      await runDiagnosis({
        voltage: sim.voltage,
        current: sim.current,
        irradiance: 950,
        temperature: 34,
      });
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to generate & diagnose sample.');
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCurve) {
      runDiagnosis(initialCurve);
    } else {
      handleRunPreset('hot_spot');
    }
  }, [initialCurve]);

  const sortedScores = result
    ? Object.entries(result.confidence_scores).sort((a, b) => b[1] - a[1])
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">PINN Fault Diagnosis Panel</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Inverse Physics-Informed Neural Network parameter inference &amp; plain-English root-cause analysis
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedPreset}
            onChange={(e) => setSelectedPreset(e.target.value)}
            className="rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            {SAMPLE_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => handleRunPreset(selectedPreset)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? 'Diagnosing...' : 'Run Diagnosis'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 flex flex-col sm:flex-row items-center gap-6 shadow-sm">
              <HealthGauge score={result.health_score} />
              <div className="flex-1 space-y-3 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
                  <FaultBadge fault={result.fault_class} size="lg" />
                  <span className="text-xs font-mono text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                    Confidence: {(result.confidence * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-700 dark:text-slate-200 leading-relaxed flex gap-2.5">
                  <Sparkles className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <p>{result.explanation}</p>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400 pt-1">
                  <span>Measured Pmpp: <strong className="text-slate-900 dark:text-white">{result.pmpp_measured} W</strong></span>
                  <span>Healthy Ref: <strong className="text-slate-700 dark:text-slate-200">{result.pmpp_healthy} W</strong></span>
                  <span>Loss: <strong className="text-rose-600 dark:text-rose-400">₹{result.energy_loss_inr_per_day}/day</strong> (₹{result.tariff_inr_per_kwh}/kWh)</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">
                Inferred Single-Diode Parameters vs. Healthy Baseline
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {result.inferred_params.map((p) => {
                  const highDelta = Math.abs(p.change_pct) > 25;
                  return (
                    <div key={p.name} className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-4">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{p.name}</p>
                      <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                        {p.value} <span className="text-sm font-normal text-slate-500 dark:text-slate-400">{p.unit}</span>
                      </p>
                      <div className="flex items-center justify-between text-xs mt-2">
                        <span className="text-slate-500">Healthy: {p.healthy_baseline} {p.unit}</span>
                        <span className={highDelta ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-medium'}>
                          {p.change_pct >= 0 ? `+${p.change_pct}%` : `${p.change_pct}%`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">Class Probability Distribution</h3>
            <div className="space-y-4">
              {sortedScores.map(([cls, prob]) => {
                const pct = (prob * 100).toFixed(1);
                const isTop = cls === result.fault_class;
                return (
                  <div key={cls}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className={isTop ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                        {cls.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono text-slate-700 dark:text-slate-300">{pct}%</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isTop ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                        }`}
                        style={{ width: `${Math.max(2, prob * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
