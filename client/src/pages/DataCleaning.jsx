import React, { useState, useEffect } from 'react';
import { Sparkles, CheckCircle2, AlertTriangle, Play, Download, RotateCcw, Layers } from 'lucide-react';
import { runDataCleaning, resetDataCleaning, downloadFileWithWorkspace } from '../services/api';

export default function DataCleaning({ mlState, onDatasetChanged }) {
  const activeName = mlState?.active_dataset_name || 'Mathematics';
  const [dropDups, setDropDups] = useState(true);
  const [imputeStrategy, setImputeStrategy] = useState('median');
  const [capOutliers, setCapOutliers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);

  const executeCleaning = async (saveActive = true) => {
    setLoading(true);
    try {
      const res = await runDataCleaning({
        drop_duplicates: dropDups,
        impute_numerical_strategy: imputeStrategy,
        cap_outliers: capOutliers,
        save_as_active: saveActive
      });
      if (res?.success) {
        setReport(res.data);
        if (saveActive && onDatasetChanged) await onDatasetChanged();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    setLoading(true);
    try {
      await resetDataCleaning();
      if (onDatasetChanged) await onDatasetChanged();
      await executeCleaning(false);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    executeCleaning(false);
  }, [mlState?.active_dataset_id]);

  const summary = report?.summary;
  const iqrRows = report?.outliers_iqr ? Object.entries(report.outliers_iqr) : [];
  const zRows = report?.outliers_z ? Object.entries(report.outliers_z) : [];

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="sa-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#8574F7]" />
              Data Cleaning & Preprocessing ({activeName})
            </h2>
            <p className="text-xs text-[#8A94A6] mt-0.5">
              Deduplication, SimpleImputer, IQR Outlier Capping & Gaussian Z-Score Audit
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleReset}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F6FA] hover:bg-[#E5EAF3] text-[#525E75] text-xs font-bold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Raw
            </button>
            <button
              type="button"
              onClick={() => downloadFileWithWorkspace('/api/ml/export/cleaned-csv', `${activeName}_cleaned.csv`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              Download Cleaned CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-[#EDF1F7] text-xs items-end">
          <div>
            <label className="block font-semibold text-[#525E75] mb-1">Numerical Imputation</label>
            <select
              value={imputeStrategy}
              onChange={(e) => setImputeStrategy(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
            >
              <option value="median">Median Imputation</option>
              <option value="mean">Mean Imputation</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] cursor-pointer">
            <input
              type="checkbox"
              checked={dropDups}
              onChange={(e) => setDropDups(e.target.checked)}
              className="accent-[#5267F2] w-4 h-4"
            />
            <span className="font-semibold text-[#1D2433]">Drop Exact Duplicates</span>
          </label>

          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] cursor-pointer">
            <input
              type="checkbox"
              checked={capOutliers}
              onChange={(e) => setCapOutliers(e.target.checked)}
              className="accent-[#5267F2] w-4 h-4"
            />
            <span className="font-semibold text-[#1D2433]">Cap IQR Outliers</span>
          </label>

          <button
            onClick={() => executeCleaning(true)}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? 'Processing...' : 'Clean & Apply Dataset'}
          </button>
        </div>
      </div>

      {/* Before / After Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="pastel-kpi-lavender rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Initial Records</p>
            <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{summary.initial_rows}</p>
            <p className="text-[10px] text-[#7E88A0] mt-0.5">Duplicates found: {summary.duplicates_removed}</p>
          </div>
          <div className="pastel-kpi-mint rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Cleaned Records</p>
            <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{summary.final_rows}</p>
            <p className="text-[10px] text-[#6F8278] mt-0.5">Remaining dups: {summary.remaining_duplicates}</p>
          </div>
          <div className="pastel-kpi-coral rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Missing Values Fixed</p>
            <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
              {summary.initial_nulls} → {summary.final_nulls}
            </p>
            <p className="text-[10px] text-[#8A716C] mt-0.5">Strategy: {imputeStrategy} + mode</p>
          </div>
          <div className="sa-card p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Feature Schema Split</p>
            <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
              {summary.numerical_columns} Num / {summary.categorical_columns} Cat
            </p>
            <p className="text-[10px] text-[#8A94A6] mt-0.5">StandardScaler + OneHotEncoder</p>
          </div>
        </div>
      )}

      {/* Outlier Audit Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F5A479]" />
            Tukey IQR Outlier Audit (1.5 × IQR)
          </h3>
          <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-2.5 px-3">Column</th>
                  <th className="py-2.5 px-3 text-center">Outliers (%)</th>
                  <th className="py-2.5 px-3 text-right">Valid Bounds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                {iqrRows.map(([col, info]) => (
                  <tr key={col} className="hover:bg-[#F7F9FC]">
                    <td className="py-2 px-3 font-bold text-[#1D2433]">{col}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#EE786A] tabular-nums">
                      {info.count ?? 0} ({info.percentage ?? 0}%)
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-[11px]">
                      [{info.lower_bound ?? 0}, {info.upper_bound ?? 0}]
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#5267F2]" />
            Gaussian Z-Score Audit (|Z| &gt; 3.0)
          </h3>
          <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-2.5 px-3">Column</th>
                  <th className="py-2.5 px-3 text-center">Extreme Count</th>
                  <th className="py-2.5 px-3 text-right">Mean ± Std</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                {zRows.map(([col, info]) => (
                  <tr key={col} className="hover:bg-[#F7F9FC]">
                    <td className="py-2 px-3 font-bold text-[#1D2433]">{col}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#8574F7] tabular-nums">
                      {info.count ?? 0} ({info.percentage ?? 0}%)
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-[11px]">
                      {info.mean ?? '--'} ± {info.std ?? '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {mlState?.is_cleaned && (
            <div className="p-2.5 rounded-xl bg-[#EAF8F1] border border-[#CAEDDC] text-[11px] font-bold text-[#289E68] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Active dataset reflects cleaned state. Ready for model training.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
