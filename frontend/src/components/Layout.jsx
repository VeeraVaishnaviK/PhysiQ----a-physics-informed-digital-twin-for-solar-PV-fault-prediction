import React, { useState } from 'react';
import {
  Activity,
  Sliders,
  Stethoscope,
  BarChart3,
  TrendingDown,
  BookOpen,
  Menu,
  X,
  Sun,
  Moon,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const NAV_ITEMS = [
  { id: 'live', label: 'Live Monitor', icon: Activity },
  { id: 'whatif', label: 'What-If Lab', icon: Sliders },
  { id: 'diagnose', label: 'Diagnosis Panel', icon: Stethoscope },
  { id: 'benchmark', label: 'Benchmark', icon: BarChart3 },
  { id: 'rul', label: 'Degradation & RUL', icon: TrendingDown },
  { id: 'physics', label: 'Physics Explained', icon: BookOpen },
];

export default function Layout({ activePage, onNavigate, backendStatus, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col lg:flex-row transition-colors duration-200">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-white/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
            <Sun className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <span className="font-bold text-lg tracking-tight text-slate-900 dark:text-white">PhysiQ</span>
            <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">PV Digital Twin</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleTheme}
            data-testid="theme-toggle-mobile"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle Theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? 'block' : 'hidden'
        } lg:block w-full lg:w-64 shrink-0 bg-white dark:bg-slate-900/70 border-r border-slate-200 dark:border-slate-800/80 p-4 flex flex-col justify-between transition-colors duration-200`}
      >
        <div>
          <div className="hidden lg:flex items-center justify-between px-2 py-3 mb-6">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
                <Sun className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h1 className="font-bold text-lg tracking-tight text-slate-900 dark:text-white leading-none">
                  PhysiQ
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Physics-Informed PV Twin</p>
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800/80 px-2 space-y-3">
          <button
            onClick={toggleTheme}
            data-testid="theme-toggle"
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
          >
            <span>{isDark ? 'Dark Theme' : 'Light Theme'}</span>
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
          </button>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">API Engine</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
              <span
                className={`w-2 h-2 rounded-full ${
                  backendStatus === 'ok' ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                }`}
              />
              {backendStatus === 'ok' ? 'Online' : 'Offline'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            60-Cell Si Module · Lambert W + PyTorch PINN
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto overflow-x-hidden">
        {children}
      </main>
    </div>
  );
}
