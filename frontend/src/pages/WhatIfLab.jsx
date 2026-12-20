import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { simulateCurve } from '../api/client';
import { useTheme } from '../context/ThemeContext';

const FAULT_OPTIONS = [
  { value: 'healthy', label: 'Healthy (Nominal)' },
  { value: 'partial_shading', label: 'Partial Shading' },
  { value: 'soiling', label: 'Surface Soiling' },
  { value: 'hot_spot', label: 'Hot Spot (Low Rsh)' },
  { value: 'degradation', label: 'Degradation (High Rs)' },
  { value: 'bypass_diode_failure', label: 'Bypass Diode Failure' },
];

const DEFAULT_PARAMS = {
  irradiance: 1000,
  temperature: 25,
  shading_ratio: 0,
  soiling_ratio: 0,
  rs: 0.25,
  rsh: 350,
  fault_type: 'healthy',
};

export default function WhatIfLab({ onSendToDiagnose }) {
  const { isDark } = useTheme();
  const [params, setParams] = useState(DEFAULT_PARAMS);
  const [faultySim, setFaultySim] = useState(null);
  const [healthySim, setHealthySim] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const [fRes, hRes] = await Promise.all([
          simulateCurve({ ...params, noise_std: 0.015 }),
          simulateCurve({
            irradiance: params.irradiance,
            temperature: params.temperature,
            fault_type: 'healthy',
            noise_std: 0.0,
          }),
        ]);
        setFaultySim(fRes);
        setHealthySim(hRes);
      } catch (err) {
        setError(err?.response?.data?.detail || 'Failed to simulate curve. Check backend.');
      } finally {
        setLoading(false);
      }
    }, 120);

    return () => clearTimeout(timer);
  }, [params]);

  const chartData =
    faultySim?.voltage.map((v, idx) => ({
      v,
      i_faulty: faultySim.current[idx],
      i_healthy: healthySim?.current[idx] ?? null,
      p_faulty: faultySim.power[idx],
      p_healthy: healthySim?.power[idx] ?? null,
    })) || [];

  const updateParam = (key, value) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#334155' : '#cbd5e1',
    color: isDark ? '#f1f5f9' : '#0f172a',
    fontSize: 12,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">What-If Physics Lab</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Adjust environmental &amp; single-diode parameters to compare faulty vs. healthy PV behavior
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setParams(DEFAULT_PARAMS)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200 dark:border-slate-700"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset STC
          </button>
          {faultySim && onSendToDiagnose && (
            <button
              onClick={() =>
                onSendToDiagnose({
                  voltage: faultySim.voltage,
                  current: faultySim.current,
                  irradiance: params.irradiance,
                  temperature: params.temperature,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Diagnose This Curve <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Fault Preset</label>
            <select
              value={params.fault_type}
              onChange={(e) => updateParam('fault_type', e.target.value)}
              className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              {FAULT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {[
            { key: 'irradiance', label: 'Irradiance (G)', min: 200, max: 1200, step: 25, unit: 'W/m²' },
            { key: 'temperature', label: 'Cell Temp (T)', min: 10, max: 75, step: 1, unit: '°C' },
            { key: 'shading_ratio', label: 'Partial Shading', min: 0, max: 0.9, step: 0.05, unit: '%', pct: true },
            { key: 'soiling_ratio', label: 'Surface Soiling', min: 0, max: 0.75, step: 0.05, unit: '%', pct: true },
            { key: 'rs', label: 'Series Resistance (Rs)', min: 0.1, max: 3.0, step: 0.05, unit: 'Ω' },
            { key: 'rsh', label: 'Shunt Resistance (Rsh)', min: 15, max: 500, step: 5, unit: 'Ω' },
          ].map((s) => (
            <div key={s.key}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 dark:text-slate-300">{s.label}</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-300">
                  {s.pct ? `${(params[s.key] * 100).toFixed(0)}%` : `${params[s.key]} ${s.unit}`}
                </span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={params[s.key]}
                onChange={(e) => updateParam(s.key, parseFloat(e.target.value))}
                className="w-full accent-emerald-600 dark:accent-emerald-500 cursor-pointer"
              />
            </div>
          ))}
        </div>

        <div className="lg:col-span-2 space-y-4">
          {faultySim && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase">Pmpp</p>
                <p className="text-lg font-bold text-slate-900 dark:text-white">{faultySim.pmpp.toFixed(1)} W</p>
                <p className="text-[11px] text-slate-500">Ref: {faultySim.healthy_pmpp.toFixed(1)} W</p>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase">Voc / Isc</p>
                <p className="text-lg font-bold text-slate-900 dark:text-white">{faultySim.voc.toFixed(1)} V</p>
                <p className="text-[11px] text-slate-500">Isc: {faultySim.isc.toFixed(2)} A</p>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase">Fill Factor</p>
                <p className="text-lg font-bold text-slate-900 dark:text-white">{(faultySim.fill_factor * 100).toFixed(1)}%</p>
                <p className="text-[11px] text-slate-500">Eff: {faultySim.efficiency_pct}%</p>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase">Est. Loss</p>
                <p className="text-lg font-bold text-rose-600 dark:text-rose-400">₹{faultySim.energy_loss_inr_per_day.toFixed(2)}/d</p>
                <p className="text-[11px] text-slate-500">-{faultySim.efficiency_drop_pct}% eff</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">I-V Overlay</h3>
                {loading && <span className="text-[11px] text-emerald-600 dark:text-emerald-400">Updating...</span>}
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="v" stroke={axisColor} tick={{ fontSize: 11 }} />
                    <YAxis stroke={axisColor} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="i_healthy" name="Healthy" stroke="#64748b" strokeDasharray="5 5" dot={false} />
                    <Line type="monotone" dataKey="i_faulty" name="Simulated" stroke="#0284c7" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">P-V Overlay</h3>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="v" stroke={axisColor} tick={{ fontSize: 11 }} />
                    <YAxis stroke={axisColor} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="p_healthy" name="Healthy" stroke="#64748b" strokeDasharray="5 5" dot={false} />
                    <Line type="monotone" dataKey="p_faulty" name="Simulated" stroke="#10b981" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
