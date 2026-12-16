import React, { useState, useEffect } from 'react';
import { Sparkles, CheckCircle2, AlertTriangle, Play, Download, Layers } from 'lucide-react';
import { runDataCleaning } from '../services/api';

export default function DataCleaning({ activeCohort }) {
  const [dropDups, setDropDups] = useState(true);
  const [imputeStrategy, setImputeStrategy] = useState('median');
  const [capOutliers, setCapOutliers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);

  const executeCleaning = async () => {
    setLoading(true);
    try {
      const res = await runDataCleaning({
        drop_duplicates: dropDups,
        impute_numerical_strategy: imputeStrategy,
        cap_outliers: capOutliers
      });
      if (res?.success) setReport(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    executeCleaning();
  }, [activeCohort]);

  const summary = report?.summary;
  const iqrRows = report?.outliers_iqr ? Object.entries(report.outliers_iqr) : [];
  const zRows = report?.outliers_z ? Object.entries(report.outliers_z) : [];

  return (
    <div className="space-y-5">
      {/* Header & Pipeline Controls */}
      <div className="sa-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#8574F7]" />
              Module 2: Data Cleaning & Scikit-Learn Preprocessing Pipeline
            </h2>
            <p className="text-xs text-[#8A94A6] mt-0.5">
              Non-destructive SimpleImputer, StandardScaler, OneHotEncoder & IQR/Z-Score Outlier Audit ({activeCohort})
            </p>
          </div>

          <a
            href="/api/ml/export/cleaned-csv"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] text-xs font-bold transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            Download Cleaned CSV
          </a>
        </div>

        {/* Pipeline Parameter Controls */}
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
            <span className="font-semibold text-[#1D2433]">Deduplicate Exact Rows</span>
          </label>

          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] cursor-pointer">
            <input
              type="checkbox"
              checked={capOutliers}
              onChange={(e) => setCapOutliers(e.target.checked)}
              className="accent-[#5267F2] w-4 h-4"
            />
            <span className="font-semibold text-[#1D2433]">Cap Outliers (Tukey IQR)</span>
          </label>

          <button
            onClick={executeCleaning}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? 'Running...' : 'Apply Cleaning Pipeline'}
          </button>
        </div>
      </div>

      {/* Before vs After Pastel Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="pastel-kpi-lavender rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Original Records</p>
            <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{summary.original_rows}</p>
            <p className="text-[10px] text-[#7E88A0] mt-0.5">Untouched raw copy preserved</p>
          </div>
          <div className="pastel-kpi-mint rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Cleaned Records</p>
            <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{summary.cleaned_rows}</p>
            <p className="text-[10px] text-[#6F8278] mt-0.5">Duplicates removed: {summary.duplicates_removed || 0}</p>
          </div>
          <div className="pastel-kpi-coral rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Missing Cells Fixed</p>
            <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{summary.missing_values_before || 0} → {summary.missing_values_after || 0}</p>
            <p className="text-[10px] text-[#8A716C] mt-0.5">SimpleImputer ({imputeStrategy})</p>
          </div>
          <div className="sa-card p-4">
            <p className="text-[11px] font-semibold text-[#525E75]">Schema Feature Split</p>
            <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
              {summary.numerical_columns_count || 16}N / {summary.categorical_columns_count || 17}C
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
                  <th className="py-2.5 px-3">Feature</th>
                  <th className="py-2.5 px-3 text-center">Outliers</th>
                  <th className="py-2.5 px-3 text-right">Valid Bounds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                {iqrRows.map(([col, info]) => (
                  <tr key={col} className="hover:bg-[#F7F9FC]">
                    <td className="py-2.5 px-3 font-bold text-[#1D2433]">{col}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-[#EE786A] tabular-nums">
                      {info.outlier_count ?? info.count ?? 0} ({info.outlier_pct ?? 0}%)
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px]">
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
                  <th className="py-2.5 px-3">Feature</th>
                  <th className="py-2.5 px-3 text-center">Extreme Count</th>
                  <th className="py-2.5 px-3 text-right">Mean ± Std</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                {zRows.map(([col, info]) => (
                  <tr key={col} className="hover:bg-[#F7F9FC]">
                    <td className="py-2.5 px-3 font-bold text-[#1D2433]">{col}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-[#8574F7] tabular-nums">
                      {info.outlier_count ?? info.count ?? 0}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                      {info.mean ?? '--'} ± {info.std ?? '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-3 rounded-xl bg-[#EAF8F1]/60 border border-[#CAEDDC] text-[11px] text-[#289E68] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>
              Pipeline prevents data leakage: imputation parameters & scalers fit strictly on training folds during ML modeling.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
