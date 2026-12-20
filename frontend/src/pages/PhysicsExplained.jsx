import React from 'react';
import { Cpu, Zap, ShieldCheck, Layers } from 'lucide-react';

const TERMS = [
  {
    symbol: 'Iph',
    name: 'Photocurrent (Light-Generated Current)',
    unit: 'A',
    desc: 'Proportional to incident solar irradiance G and slightly increases with temperature. Directly reduced by surface soiling or partial shading.',
    fault: 'Soiling & Partial Shading',
  },
  {
    symbol: 'I0',
    name: 'Diode Reverse Saturation Current',
    unit: 'A (~10⁻⁹)',
    desc: 'Models minority-carrier recombination across the p-n junction. Grows exponentially with cell temperature T, causing Voc to drop at higher temperatures.',
    fault: 'Hot Spot & Thermal Stress',
  },
  {
    symbol: 'n · Ns · Vt',
    name: 'Modified Thermal Voltage',
    unit: 'V',
    desc: 'Where Vt = kB·T/q (~25.7 mV at 25°C), Ns = 60 series cells, and n (1.0–1.6) is the diode ideality factor reflecting junction recombination quality.',
    fault: 'Cell Aging & Degradation',
  },
  {
    symbol: 'Rs',
    name: 'Series Resistance',
    unit: 'Ω (~0.25 Ω)',
    desc: 'Lumped resistance of solder bonds, metallic busbars, and cell bulk. High Rs flattens the I-V knee near Voc and severely reduces Fill Factor.',
    fault: 'Interconnect Degradation',
  },
  {
    symbol: 'Rsh',
    name: 'Shunt (Parallel) Resistance',
    unit: 'Ω (~350 Ω)',
    desc: 'Represents leakage current paths around cell edges or crystal defects. A sharp drop in Rsh causes a steep downward slope near Isc and localized heating.',
    fault: 'Hot Spot Fault',
  },
];

export default function PhysicsExplained() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Physics Explained</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          The implicit single-diode PV model and how PhysiQ embeds it into a Physics-Informed Neural Network
        </p>
      </div>

      <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-slate-100 dark:from-slate-900 dark:to-slate-950 border border-emerald-500/30 p-6 sm:p-8 text-center shadow-sm">
        <p className="text-xs uppercase tracking-widest text-emerald-700 dark:text-emerald-400 font-semibold mb-3">
          Implicit Single-Diode Governing Equation
        </p>
        <div className="font-mono text-lg sm:text-2xl text-slate-900 dark:text-white bg-white/90 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl py-4 px-5 inline-block overflow-x-auto max-w-full">
          I = I<sub>ph</sub> − I<sub>0</sub> · ( exp( (V + I·R<sub>s</sub>) / (n·N<sub>s</sub>·V<sub>t</sub>) ) − 1 ) − (V + I·R<sub>s</sub>) / R<sub>sh</sub>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-4 max-w-2xl mx-auto">
          Because current <strong>I</strong> appears on both sides of the equation, PhysiQ solves it analytically
          using the <strong>Lambert W</strong> function with Newton-Raphson refinement to machine precision (&lt;10⁻⁹ A).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {TERMS.map((t) => (
          <div key={t.symbol} className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">{t.symbol}</span>
                <span className="text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded">
                  {t.unit}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">{t.name}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{t.desc}</p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
              Primary Fault Signature: <span className="text-amber-600 dark:text-amber-300 font-medium">{t.fault}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Cpu className="w-5 h-5 text-sky-500" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">How PhysiQ&apos;s PINN Enforces Physics</h3>
        </div>
        <div className="font-mono text-xs sm:text-sm bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-sky-700 dark:text-sky-300">
          L<sub>total</sub> = L<sub>data</sub> (MSE) + λ<sub>pde</sub>·L<sub>diode</sub> + λ<sub>mono</sub>·ReLU(∂I/∂V)² + λ<sub>bc</sub>·L<sub>boundary</sub>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
              <Zap className="w-4 h-4" /> Diode Residual (L<sub>diode</sub>)
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              Penalizes any predicted (V, I) point that violates the single-diode KCL balance, giving strong accuracy even with 10% training data.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
              <ShieldCheck className="w-4 h-4" /> Monotonicity (∂I/∂V ≤ 0)
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              Uses PyTorch automatic differentiation to ensure current never rises unphysically with voltage, cutting physics violations near zero.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
              <Layers className="w-4 h-4" /> Boundary Conditions
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              Anchors I(0, G, T) ≈ I<sub>ph</sub>(G, T) and enforces I ≥ 0, preventing negative-current artifacts common in pure black-box MLPs.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
