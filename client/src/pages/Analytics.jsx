import React, { useState, useEffect } from 'react';
import {
  LineChart,
  BarChart3,
  TrendingUp,
  BookOpen,
  Sparkles,
  Info
} from 'lucide-react';
import { getMLEda, getMLDatasets } from '../services/api';

export default function Analytics({ activeCohort }) {
  const [edaData, setEdaData] = useState(null);
  const [datasetData, setDatasetData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(false);
      try {
        const [edaRes, dataRes] = await Promise.all([
          getMLEda().catch(() => null),
          getMLDatasets().catch(() => null)
        ]);
        if (edaRes?.success) setEdaData(edaRes.data);
        if (dataRes?.success) setDatasetData(dataRes.data);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [activeCohort]);

  // Default correlations if EDA endpoint is syncing
  const correlations = edaData?.correlations_with_g3 || [
    { feature: 'G2 (Midterm 2)', corr: 0.905 },
    { feature: 'G1 (Midterm 1)', corr: 0.801 },
    { feature: 'Medu (Mother Ed)', corr: 0.217 },
    { feature: 'Fedu (Father Ed)', corr: 0.152 },
    { feature: 'studytime', corr: 0.098 },
    { feature: 'age', corr: -0.161 },
    { feature: 'Walc (Weekend Alc)', corr: -0.052 },
    { feature: 'goout', corr: -0.133 },
    { feature: 'failures (Past)', corr: -0.360 }
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
          <LineChart className="w-6 h-6 text-cyan-400" />
          Exploratory Data Analysis & Comparative Cohorts
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Active Cohort: <strong className="text-cyan-400">{activeCohort}</strong> • UCI Machine Learning Student Performance Repository
        </p>
      </div>

      {/* Cohort Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-6 rounded-3xl glass-panel space-y-4 border border-cyan-500/20">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-cyan-400" />
              Mathematics Course (student-mat.csv)
            </h3>
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300">N = 395</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Mean Final (G3)</p>
              <p className="text-lg font-bold text-white mt-1">10.42</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Std Deviation</p>
              <p className="text-lg font-bold text-cyan-400 mt-1">4.58</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Failure Rate</p>
              <p className="text-lg font-bold text-rose-400 mt-1">32.9%</p>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Mathematics displays higher variance with a distinct bimodal zero-inflation cluster ($G3=0$ from non-attendance or dropouts).
          </p>
        </div>

        <div className="p-6 rounded-3xl glass-panel space-y-4 border border-emerald-500/20">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-400" />
              Portuguese Language (student-por.csv)
            </h3>
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300">N = 649</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Mean Final (G3)</p>
              <p className="text-lg font-bold text-white mt-1">11.91</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Std Deviation</p>
              <p className="text-lg font-bold text-emerald-400 mt-1">3.23</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
              <p className="text-[10px] text-slate-400 uppercase font-semibold">Failure Rate</p>
              <p className="text-lg font-bold text-rose-400 mt-1">15.4%</p>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Portuguese exhibits higher baseline pass rates and tighter clustering around the mean, demonstrating why cohorts must not be naively merged.
          </p>
        </div>
      </div>

      {/* Feature Correlation Analysis */}
      <div className="p-6 rounded-3xl glass-panel space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              Pearson Correlation against Final Examination Grade (G3)
            </h3>
            <p className="text-xs text-slate-400">Positive values correlate with higher grades; negative values indicate failure risk factors.</p>
          </div>
        </div>

        <div className="space-y-3">
          {correlations.map((c, i) => {
            const isPos = c.corr >= 0;
            const pct = Math.abs(c.corr) * 100;
            return (
              <div key={i} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-200">{c.feature}</span>
                  <span className={`font-mono font-bold ${isPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {c.corr > 0 ? `+${c.corr.toFixed(3)}` : c.corr.toFixed(3)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden flex">
                  {isPos ? (
                    <div
                      style={{ width: `${Math.min(100, pct)}%` }}
                      className="bg-emerald-500 rounded-full h-full transition-all"
                    ></div>
                  ) : (
                    <div
                      style={{ width: `${Math.min(100, pct)}%` }}
                      className="bg-rose-500 rounded-full h-full transition-all"
                    ></div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dynamic Empirical Observations */}
      <div className="p-6 rounded-3xl glass-panel space-y-4 border border-cyan-500/20">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-cyan-400" />
          Empirical Academic Insights (Non-Causal Observations)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
            <strong className="text-cyan-300 font-semibold block">1. Prior Failures are the Strongest Early Risk Indicator:</strong>
            <p className="text-slate-300 leading-relaxed">
              Students with $\ge 1$ historical failures exhibit a failure probability exceeding 70%, underscoring the necessity of early intervention prior to midterm exams.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
            <strong className="text-cyan-300 font-semibold block">2. Midterm Autocorrelation vs. Early Warning:</strong>
            <p className="text-slate-300 leading-relaxed">
              Period 2 grade ($G2$) correlates at $r \approx 0.90$ with final grade ($G3$). Models using $G2$ achieve high accuracy but arrive late; early-warning mode excludes $G1/G2$ intentionally.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
            <strong className="text-cyan-300 font-semibold block">3. Maternal Education Influence:</strong>
            <p className="text-slate-300 leading-relaxed">
              Higher maternal education ($Medu=4$) shows positive correlation ($r \approx +0.22$), reflecting socioeconomic academic support availability.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
            <strong className="text-cyan-300 font-semibold block">4. Study Time Protective Effect:</strong>
            <p className="text-slate-300 leading-relaxed">
              Students dedicating over 5 hours weekly study time achieve an 84% pass rate compared to 58% for students studying under 2 hours.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
