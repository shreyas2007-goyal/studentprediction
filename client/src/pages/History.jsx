import React, { useState, useEffect } from 'react';
import {
  History as HistoryIcon,
  Search,
  FileDown,
  Table,
  Trash2,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import { getPredictions, deletePrediction, downloadFileWithWorkspace } from '../services/api';

export default function History() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  const handleExportHistoryCsv = async () => {
    setFeedback(null);
    if (total === 0 && !search && !riskFilter) {
      setFeedback({
        type: 'error',
        text: 'No prediction logs recorded yet. Run a prediction in Outcome Predictor first, then click CSV Export.'
      });
      return;
    }
    try {
      await downloadFileWithWorkspace('/api/ml/export/history-csv', 'prediction_history.csv');
      setFeedback({ type: 'success', text: `Exported ${total} prediction log(s) to prediction_history.csv.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || err.message || 'CSV export failed.' });
    }
  };

  const handleExportExcel = async () => {
    setFeedback(null);
    try {
      await downloadFileWithWorkspace('/api/ml/export/excel', 'analytics_report.xlsx');
      setFeedback({ type: 'success', text: 'Exported analytics_report.xlsx.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || err.message || 'Excel export failed.' });
    }
  };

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
    if (!window.confirm('Delete this prediction record?')) return;
    try {
      await deletePrediction(id);
      loadData();
    } catch (e) {
      console.error(e);
    }
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="space-y-5">
      <div className="sa-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <HistoryIcon className="w-5 h-5 text-[#5267F2]" />
            Prediction Audit Log
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Total Records: <strong className="text-[#5267F2] tabular-nums">{total}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handleExportHistoryCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F6FA] hover:bg-[#E5EAF3] text-[#525E75] font-bold"
          >
            <FileDown className="w-3.5 h-3.5 text-[#5267F2]" />
            CSV Export
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] font-bold"
          >
            <Table className="w-3.5 h-3.5" />
            Excel Export
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#EAF8F1] border-[#B6E8CF] text-[#1E7C50]'
              : 'bg-[#FCEFEB] border-[#F8D4CD] text-[#C84333]'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#8A94A6] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by record name or prediction ID..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-xs text-[#1D2433] placeholder-[#8A94A6]"
          />
        </div>

        <select value={riskFilter} onChange={(e) => { setRiskFilter(e.target.value); setPage(1); }} className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-xs font-semibold text-[#525E75]">
          <option value="">All Risk Tiers</option>
          <option value="High Risk (At-Risk)">High Risk</option>
          <option value="Moderate Risk">Moderate Risk</option>
          <option value="Low Risk">Low Risk</option>
        </select>
      </div>

      <div className="sa-card p-5">
        <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-3 px-4">Prediction ID</th>
                  <th className="py-3 px-4">Record</th>
                  <th className="py-3 px-4">Dataset</th>
                  <th className="py-3 px-4">Predicted Val</th>
                  <th className="py-3 px-4">Outcome</th>
                  <th className="py-3 px-4">Risk Tier</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                {loading ? (
                  <tr><td colSpan={8} className="py-12 text-center text-[#8A94A6]">Loading prediction logs...</td></tr>
                ) : items.length === 0 ? (
                  <tr><td colSpan={8} className="py-12 text-center text-[#8A94A6]">No predictions recorded yet.</td></tr>
                ) : (
                  items.map((pred) => (
                    <tr key={pred._id || pred.prediction_id} className="hover:bg-[#F7F9FC]">
                      <td className="py-3 px-4 font-bold text-[#5267F2] tabular-nums">{pred.prediction_id}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#1D2433]">{pred.student_name}</div>
                        <div className="text-[10px] text-[#8A94A6] font-mono">{pred.student_id}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold">{pred.cohort}</td>
                      <td className="py-3 px-4 font-extrabold text-[#1D2433] tabular-nums">{pred.predicted_g3}</td>
                      <td className="py-3 px-4">
                        <span className={`font-bold ${pred.classification === 'Pass' ? 'text-[#289E68]' : 'text-[#D95344]'}`}>
                          {pred.classification}
                        </span>
                      </td>
                      <td className="py-3 px-4"><RiskBadge level={pred.risk_tier} /></td>
                      <td className="py-3 px-4 text-[#8A94A6] text-[11px] tabular-nums">
                        {new Date(pred.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button onClick={() => handleDelete(pred._id || pred.prediction_id)} className="p-1.5 rounded-lg text-[#8A94A6] hover:text-[#EE786A]" title="Delete Record">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="pt-4 flex items-center justify-between text-xs text-[#64748B]">
          <span>Page <strong className="text-[#1D2433]">{page}</strong> of <strong className="text-[#1D2433]">{totalPages}</strong></span>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="p-1.5 rounded-lg border border-[#E5EAF3] bg-white disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="p-1.5 rounded-lg border border-[#E5EAF3] bg-white disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
