import React from 'react';
import { useTheme } from '../context/ThemeContext';

export default function HealthGauge({ score = 100 }) {
  const { isDark } = useTheme();
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 85 ? '#10b981' : clamped >= 65 ? '#f59e0b' : '#f43f5e';

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative w-36 h-36 flex items-center justify-center">
        <svg className="w-36 h-36 -rotate-90" viewBox="0 0 128 128">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke={isDark ? '#1e293b' : '#e2e8f0'}
            strokeWidth="12"
          />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {clamped.toFixed(0)}%
          </span>
          <span className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Health
          </span>
        </div>
      </div>
    </div>
  );
}
