import React, { useState, useEffect } from 'react';
import {
  History as HistoryIcon,
  Search,
  Filter,
  FileDown,
  Table,
  Trash2,
  Calendar,
  Sparkles,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import { getPredictions, deletePrediction } from '../services/api';

export default function History() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getPredictions({
        page,
        limit,
        search,
        risk_tier: riskFilter || undefined
      });
      if (res?.success) {
        setItems(res.data);
        setTotal(res.total);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [page, search, riskFilter]);

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this prediction audit record?')) return;
    try {
      await deletePrediction(id);
      loadData();
    } catch (e) {
      console.error(e);
    }
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <HistoryIcon className="w-6 h-6 text-cyan-400" />
            Prediction Audit Trail & Historical Inferences
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Persisted in MongoDB with ACID compliance • Logged Inferences: <span className="text-cyan-400 font-mono font-bold">{total}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="/api/ml/export/pdf"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 transition-all"
          >
            <FileDown className="w-4 h-4 text-rose-400" />
            Institutional PDF
          </a>
          <a
            href="/api/ml/export/excel"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 transition-all"
          >
            <Table className="w-4 h-4 text-emerald-400" />
            Multi-Sheet Excel
          </a>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-2xl glass-card flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by student name or prediction ID (e.g. PRED-173...)"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <select
          value={riskFilter}
          onChange={(e) => { setRiskFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-300 focus:outline-none"
        >
          <option value="">All Risk Tiers</option>
          <option value="High Risk (At-Risk)">High Risk</option>
          <option value="Moderate Risk">Moderate Risk</option>
          <option value="Low Risk">Low Risk</option>
        </select>
      </div>

      {/* Audit Log Table */}
      <div className="rounded-2xl glass-panel overflow-hidden border border-white/5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/80 text-slate-400 uppercase font-semibold border-b border-white/5 tracking-wider">
              <tr>
                <th className="py-3 px-4">Prediction ID</th>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4">Predicted G3</th>
                <th className="py-3 px-4">Outcome</th>
                <th className="py-3 px-4">Risk Tier</th>
                <th className="py-3 px-4">Recorded At</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <span className="w-6 h-6 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin inline-block mb-2"></span>
                    <p>Loading historical predictions...</p>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No predictions recorded yet. Run a prediction from the Early Warning Predictor!
                  </td>
                </tr>
              ) : (
                items.map((pred) => (
                  <tr key={pred._id || pred.prediction_id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-4 font-mono text-cyan-400 font-semibold">{pred.prediction_id}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-white">{pred.student_name}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{pred.student_id}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {pred.mode === 'early_warning' ? 'Early Warning' : 'Academic Stage'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-white">{pred.predicted_g3} / 20</td>
                    <td className="py-3 px-4">
                      <span className={`font-semibold ${pred.classification === 'Pass' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {pred.classification}
                      </span>
                      <span className="text-[10px] text-slate-500 block font-mono">
                        P(Fail) = {Math.round(pred.fail_probability * 100)}%
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <RiskBadge level={pred.risk_tier} />
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                      {new Date(pred.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleDelete(pred._id || pred.prediction_id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 transition-colors"
                        title="Delete record"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-4 bg-slate-900/60 border-t border-white/5 flex items-center justify-between text-xs text-slate-400">
          <div>
            Showing Page <span className="text-white font-bold">{page}</span> of <span className="text-white font-bold">{totalPages}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed text-slate-300"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed text-slate-300"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
