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
} from 'lucide-react';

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-slate-900/90 border-b border-slate-800 sticky top-0 z-30 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
            <Sun className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <span className="font-bold text-lg tracking-tight text-white">PhysiQ</span>
            <span className="ml-2 text-xs text-slate-400">PV Digital Twin</span>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-lg text-slate-300 hover:bg-slate-800"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? 'block' : 'hidden'
        } lg:block w-full lg:w-64 shrink-0 bg-slate-900/70 border-r border-slate-800/80 p-4 flex flex-col justify-between`}
      >
        <div>
          <div className="hidden lg:flex items-center gap-3 px-2 py-3 mb-6">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
              <Sun className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="font-bold text-lg tracking-tight text-white leading-none">
                PhysiQ
              </h1>
              <p className="text-xs text-slate-400 mt-1">Physics-Informed PV Twin</p>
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
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-8 pt-4 border-t border-slate-800/80 px-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">API Engine</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
              <span
                className={`w-2 h-2 rounded-full ${
                  backendStatus === 'ok' ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                }`}
              />
              {backendStatus === 'ok' ? 'Online' : 'Offline'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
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
