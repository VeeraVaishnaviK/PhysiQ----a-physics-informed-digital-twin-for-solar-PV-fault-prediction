import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from 'recharts';
import { Clock, ShieldCheck, TrendingDown } from 'lucide-react';
import { fetchRul } from '../api/client';
import { useTheme } from '../context/ThemeContext';

export default function RulPage() {
  const { isDark } = useTheme();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchRul()
      .then(setData)
      .catch((err) => setError(err?.response?.data?.detail || 'Failed to load RUL forecast.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-12 text-center shadow-sm">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-slate-600 dark:text-slate-300 text-sm">Loading degradation &amp; RUL forecast...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
        {error}
      </div>
    );
  }

  const chartData = data.timeline.map((pt) => ({
    year: `Yr ${pt.year}`,
    observed: pt.type === 'observed' ? pt.power_retention_pct : null,
    forecast: pt.type === 'forecast' ? pt.power_retention_pct : pt.year === data.current_age_years ? pt.power_retention_pct : null,
    rs_ohm: pt.rs_ohm,
  }));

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
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Degradation &amp; Remaining Useful Life (RUL)</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Physics-informed Rs-driven degradation trajectory against IEC 61215 80% warranty threshold
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 uppercase">
            <span>Estimated RUL</span>
            <Clock className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">{data.estimated_rul_years} yrs</p>
          <p className="text-xs text-slate-500 mt-1">~{data.estimated_rul_months} months remaining</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 uppercase">
            <span>Current Retention</span>
            <ShieldCheck className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-3xl font-bold text-slate-900 dark:text-white mt-2">{data.current_health_pct}%</p>
          <p className="text-xs text-slate-500 mt-1">Module Age: {data.current_age_years} years</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 uppercase">
            <span>Degradation Rate</span>
            <TrendingDown className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-3xl font-bold text-amber-600 dark:text-amber-300 mt-2">{data.annual_degradation_rate_pct}%/yr</p>
          <p className="text-xs text-slate-500 mt-1">Threshold: {data.warranty_threshold_pct}%</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <p className="text-xs text-slate-500 dark:text-slate-400 uppercase">Dominant Driver</p>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-2 leading-relaxed">{data.dominant_driver}</p>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">
          Power Retention (%) &amp; Series Resistance (Rs) Trajectory
        </h3>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="year" stroke={axisColor} tick={{ fontSize: 11 }} />
              <YAxis yAxisId="left" stroke={axisColor} domain={[70, 102]} tick={{ fontSize: 11 }} unit="%" />
              <YAxis yAxisId="right" orientation="right" stroke="#f59e0b" domain={[0, 1.8]} tick={{ fontSize: 11 }} unit="Ω" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine yAxisId="left" y={80} stroke="#f43f5e" strokeDasharray="4 4" label={{ value: '80% Warranty Limit', fill: '#f43f5e', fontSize: 11, position: 'insideTopRight' }} />
              <Line yAxisId="left" type="monotone" dataKey="observed" name="Observed Retention (%)" stroke="#10b981" strokeWidth={3} dot={{ r: 3 }} />
              <Line yAxisId="left" type="monotone" dataKey="forecast" name="PINN Forecast (%)" stroke="#0284c7" strokeDasharray="6 4" strokeWidth={2.5} dot={false} />
              <Line yAxisId="right" type="monotone" dataKey="rs_ohm" name="Series Resistance Rs (Ω)" stroke="#f59e0b" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
