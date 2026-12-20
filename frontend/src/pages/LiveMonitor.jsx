import React, { useEffect, useRef, useState } from 'react';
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
import { Pause, Play, Radio, Zap, Thermometer, Sun, IndianRupee } from 'lucide-react';
import { createTelemetrySocket } from '../api/client';
import { useTheme } from '../context/ThemeContext';
import HealthGauge from '../components/HealthGauge';
import FaultBadge from '../components/FaultBadge';

export default function LiveMonitor() {
  const { isDark } = useTheme();
  const [telemetry, setTelemetry] = useState(null);
  const [wsStatus, setWsStatus] = useState('connecting');
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const ws = createTelemetrySocket(
      (data) => {
        if (!pausedRef.current) {
          setTelemetry(data);
        }
      },
      (status) => setWsStatus(status)
    );
    return () => ws.close();
  }, []);

  const curve = telemetry?.curve || [];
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
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Live Telemetry Monitor</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Real-time WebSocket stream (1 Hz) with automatic fault injection &amp; ₹ loss tracking
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              wsStatus === 'connected'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            {wsStatus === 'connected' ? 'Stream Live' : `Stream: ${wsStatus}`}
          </span>

          <button
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200 dark:border-slate-700 transition-colors"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      {!telemetry ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-12 text-center shadow-sm">
          <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-600 dark:text-slate-300 text-sm">Connecting to live PV telemetry stream...</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between shadow-sm">
              <HealthGauge score={telemetry.health_score} />
              <div className="text-right space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">Status</p>
                <FaultBadge fault={telemetry.fault_type} />
                <p className="text-xs text-slate-400 dark:text-slate-500">Tick #{telemetry.tick} · {telemetry.timestamp}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider">
                <span>Environment</span>
                <Sun className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-3 space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Irradiance (G)</span>
                  <span className="text-xl font-bold text-slate-900 dark:text-white">{telemetry.irradiance} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">W/m²</span></span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Thermometer className="w-3.5 h-3.5 text-rose-500" /> Cell Temp (T)
                  </span>
                  <span className="text-lg font-semibold text-slate-800 dark:text-slate-200">{telemetry.temperature} °C</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider">
                <span>Power Output</span>
                <Zap className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Measured Pmpp</span>
                  <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{telemetry.pmpp.toFixed(1)} W</span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Healthy Ref</span>
                  <span className="text-slate-700 dark:text-slate-300">{telemetry.healthy_pmpp.toFixed(1)} W</span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Voc / Isc</span>
                  <span className="text-slate-700 dark:text-slate-300">{telemetry.voc.toFixed(1)} V / {telemetry.isc.toFixed(2)} A</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider">
                <span>Economic Loss</span>
                <IndianRupee className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Hourly Loss</span>
                  <span className={`text-2xl font-bold ${telemetry.energy_loss_inr_per_hr > 0.05 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    ₹{telemetry.energy_loss_inr_per_hr.toFixed(2)}/hr
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Est. Daily (5.5h)</span>
                  <span className="text-slate-800 dark:text-slate-200 font-medium">₹{telemetry.energy_loss_inr_per_day.toFixed(2)}/day</span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Tariff</span>
                  <span className="text-slate-500 dark:text-slate-400">₹{telemetry.tariff_inr_per_kwh}/kWh</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">Live I-V Characteristic Curve</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={curve}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="v" stroke={axisColor} tick={{ fontSize: 11 }} label={{ value: 'Voltage (V)', position: 'insideBottom', offset: -2, fill: axisColor, fontSize: 11 }} />
                    <YAxis stroke={axisColor} tick={{ fontSize: 11 }} domain={[0, 12]} label={{ value: 'Current (A)', angle: -90, position: 'insideLeft', fill: axisColor, fontSize: 11 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Line type="monotone" dataKey="i" name="Measured I (A)" stroke="#0284c7" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">Live P-V Curve (Measured vs. Healthy)</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={curve}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    <XAxis dataKey="v" stroke={axisColor} tick={{ fontSize: 11 }} label={{ value: 'Voltage (V)', position: 'insideBottom', offset: -2, fill: axisColor, fontSize: 11 }} />
                    <YAxis stroke={axisColor} tick={{ fontSize: 11 }} domain={[0, 320]} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fill: axisColor, fontSize: 11 }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="p_healthy" name="Healthy Ref (W)" stroke="#64748b" strokeDasharray="5 5" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="p" name="Measured P (W)" stroke="#10b981" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
