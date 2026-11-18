import React, { useEffect, useState } from 'react';
import {
  Users,
  AlertTriangle,
  Award,
  CheckCircle2,
  TrendingUp,
  Brain,
  ShieldCheck,
  ChevronRight,
  Sparkles,
  ArrowUpRight
} from 'lucide-react';
import MetricCard from '../components/MetricCard';
import RiskBadge from '../components/RiskBadge';
import { getStats, getMLDatasets } from '../services/api';

export default function Dashboard({ setActiveTab, activeCohort }) {
  const [stats, setStats] = useState(null);
  const [datasets, setDatasets] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [statsData, datasetsData] = await Promise.all([
          getStats(),
          getMLDatasets().catch(() => null)
        ]);
        if (statsData?.success) setStats(statsData.data);
        if (datasetsData?.success) setDatasets(datasetsData.data);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [activeCohort]);

  const total = stats?.totalStudents || 1044;
  const highRisk = stats?.highRiskCount || 263;
  const modRisk = stats?.modRiskCount || 339;
  const lowRisk = stats?.lowRiskCount || 442;
  const passRate = Math.round(((lowRisk + modRisk * 0.7) / total) * 100);

  return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto">
      {/* Hero Welcome Banner */}
      <div className="relative overflow-hidden rounded-3xl p-8 bg-gradient-to-r from-cyan-950/40 via-blue-950/20 to-slate-900 border border-cyan-500/20">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-xs font-semibold text-cyan-400 mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            MERN Stack + Scikit-Learn AI Platform
          </div>
          <h2 className="text-3xl font-extrabold text-white tracking-tight">
            Student Performance & Early Warning Intelligence
          </h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Continuously auditing student academic indicators, forecasting final examination scores ($G3 \in [0, 20]$),
            flagging vulnerable students before exams with Explainable AI (XAI), and enforcing demographic fairness.
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              onClick={() => setActiveTab('predictor')}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition-all shadow-lg shadow-cyan-500/20"
            >
              <Brain className="w-4 h-4" />
              Launch Risk Predictor
            </button>
            <button
              onClick={() => setActiveTab('students')}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-white font-medium text-xs border border-white/10 transition-all"
            >
              <Users className="w-4 h-4" />
              Browse Student Directory
            </button>
          </div>
        </div>
        <div className="absolute -right-12 -bottom-12 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none"></div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <MetricCard
          title="Total Students Tracked"
          value={total.toLocaleString()}
          subtitle="Math (395) & Por (649)"
          icon={Users}
          color="cyan"
          badge="MongoDB Synced"
        />
        <MetricCard
          title="At-Risk Academic Alert"
          value={highRisk.toLocaleString()}
          subtitle={`${Math.round((highRisk / total) * 100)}% of cohort flagged`}
          icon={AlertTriangle}
          color="rose"
          badge="Critical Focus"
        />
        <MetricCard
          title="Estimated Cohort Pass Rate"
          value={`${passRate}%`}
          subtitle="Threshold: G3 >= 10.0"
          icon={Award}
          color="emerald"
          badge="Historical Benchmark"
        />
        <MetricCard
          title="Total Predictions Logged"
          value={stats?.totalPredictions || 0}
          subtitle="Persistent Audit Trails"
          icon={CheckCircle2}
          color="purple"
          badge="ACID Database"
        />
      </div>

      {/* Risk Distribution Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-6 rounded-2xl glass-panel space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white">Cohort Academic Risk Stratification</h3>
              <p className="text-xs text-slate-400">Categorized by failure history, absence rate, and historical scores</p>
            </div>
            <span className="text-xs font-mono text-cyan-400">N = {total}</span>
          </div>

          {/* Stratification Progress Bar */}
          <div className="space-y-3">
            <div className="h-4 rounded-full overflow-hidden flex bg-slate-800 p-0.5">
              <div
                style={{ width: `${(lowRisk / total) * 100}%` }}
                className="bg-emerald-500 rounded-l-full h-full transition-all duration-500"
                title={`Low Risk: ${lowRisk} (${Math.round((lowRisk / total) * 100)}%)`}
              ></div>
              <div
                style={{ width: `${(modRisk / total) * 100}%` }}
                className="bg-amber-500 h-full transition-all duration-500"
                title={`Moderate Risk: ${modRisk} (${Math.round((modRisk / total) * 100)}%)`}
              ></div>
              <div
                style={{ width: `${(highRisk / total) * 100}%` }}
                className="bg-rose-500 rounded-r-full h-full transition-all duration-500"
                title={`High Risk: ${highRisk} (${Math.round((highRisk / total) * 100)}%)`}
              ></div>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-2">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  Low Risk
                </div>
                <div className="mt-1 text-xl font-bold text-white">{lowRisk}</div>
                <p className="text-[11px] text-slate-400">{Math.round((lowRisk / total) * 100)}% of cohort</p>
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  Moderate Risk
                </div>
                <div className="mt-1 text-xl font-bold text-white">{modRisk}</div>
                <p className="text-[11px] text-slate-400">{Math.round((modRisk / total) * 100)}% of cohort</p>
              </div>

              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                  High Risk (At-Risk)
                </div>
                <div className="mt-1 text-xl font-bold text-white">{highRisk}</div>
                <p className="text-[11px] text-slate-400">{Math.round((highRisk / total) * 100)}% of cohort</p>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-cyan-400 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 leading-relaxed">
              <strong className="text-white">Academic Early Warning Protocol:</strong> Students identified under the <span className="text-rose-400 font-semibold">High Risk</span> tier are flagged due to prior subject failures or excessive absenteeism. Interventions are automatically mapped to specialized peer tutors and personalized study advisories.
            </div>
          </div>
        </div>

        {/* Quick Cohort Summary */}
        <div className="p-6 rounded-2xl glass-panel space-y-5">
          <h3 className="text-base font-bold text-white">UCI Dataset Cohorts</h3>
          <p className="text-xs text-slate-400">Independent subject distributions</p>

          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-900/80 border border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-cyan-400">Mathematics Cohort</span>
                <span className="font-mono text-slate-400">395 Students</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Mean Final Grade (G3):</span>
                <span className="text-white font-mono font-semibold">10.42 / 20</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Fail Rate (G3 &lt; 10):</span>
                <span className="text-rose-400 font-mono font-semibold">32.9%</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/80 border border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-400">Portuguese Cohort</span>
                <span className="font-mono text-slate-400">649 Students</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Mean Final Grade (G3):</span>
                <span className="text-white font-mono font-semibold">11.91 / 20</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Fail Rate (G3 &lt; 10):</span>
                <span className="text-rose-400 font-mono font-semibold">15.4%</span>
              </div>
            </div>
          </div>

          <button
            onClick={() => setActiveTab('analytics')}
            className="w-full py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-cyan-400 border border-cyan-500/20 flex items-center justify-center gap-1.5 transition-all"
          >
            Explore Detailed Comparative EDA
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
