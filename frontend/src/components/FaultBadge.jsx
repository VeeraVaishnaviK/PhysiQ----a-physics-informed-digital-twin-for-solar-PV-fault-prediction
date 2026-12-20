import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';

const FAULT_META = {
  healthy: {
    label: 'Healthy Nominal',
    classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
    icon: CheckCircle2,
  },
  partial_shading: {
    label: 'Partial Shading',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
    icon: AlertTriangle,
  },
  soiling: {
    label: 'Surface Soiling',
    classes: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-300 border-yellow-500/40',
    icon: AlertTriangle,
  },
  hot_spot: {
    label: 'Hot Spot (Low Rsh)',
    classes: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40',
    icon: ShieldAlert,
  },
  degradation: {
    label: 'Series Degradation (High Rs)',
    classes: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40',
    icon: AlertTriangle,
  },
  bypass_diode_failure: {
    label: 'Bypass Diode Failure',
    classes: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40',
    icon: ShieldAlert,
  },
};

export default function FaultBadge({ fault = 'healthy', size = 'md' }) {
  const meta = FAULT_META[fault] || {
    label: fault,
    classes: 'bg-slate-200 dark:bg-slate-700/40 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600',
    icon: AlertTriangle,
  };
  const Icon = meta.icon;
  const pad = size === 'lg' ? 'px-3.5 py-1.5 text-sm' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${pad} ${meta.classes}`}
    >
      <Icon className="w-3.5 h-3.5" />
      {meta.label}
    </span>
  );
}
