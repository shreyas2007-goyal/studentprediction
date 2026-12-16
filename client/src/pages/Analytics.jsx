import React, { useState, useEffect } from 'react';
import { LineChart, TrendingUp, Grid } from 'lucide-react';
import { getMLEda, getMLDatasets } from '../services/api';

export default function Analytics({ mlState }) {
  const activeDataset = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';
  const [edaData, setEdaData] = useState(null);
  const [datasetsInfo, setDatasetsInfo] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [edaRes, dataRes] = await Promise.all([
          getMLEda().catch(() => null),
          getMLDatasets().catch(() => null)
        ]);
        if (active && edaRes?.success) setEdaData(edaRes.data);
        if (active && dataRes?.success) setDatasetsInfo(dataRes.data);
      } catch (e) {
        console.error(e);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [mlState?.active_dataset_id, mlState?.target_col, mlState?.is_cleaned]);

  const targetCorrs = edaData?.target_correlations || [];
  const gradeHist = edaData?.grade_hist || [];
  const maxHistCount = Math.max(1, ...gradeHist.map(h => h.count || 0));

  const heatmapCols = edaData?.heatmap_cols || [];
  const corrMatrix = edaData?.corr_matrix || {};
  const statsSummary = edaData?.stats_summary || [];

  const getHeatmapColor = (val) => {
    if (val === undefined || isNaN(val)) return '#F7F9FC';
    if (val >= 0.6) return '#5267F2';
    if (val >= 0.25) return '#A3B0FB';
    if (val > 0) return '#E8ECFE';
    if (val <= -0.3) return '#EE786A';
    if (val < 0) return '#FCEFEB';
    return '#F7F9FC';
  };

  return (
    <div className="space-y-5">
      <div className="sa-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <LineChart className="w-5 h-5 text-[#5267F2]" />
            Exploratory Data Analysis ({activeDataset} · Target: {targetCol})
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Target distribution, feature correlation ranking & numerical correlation matrix
          </p>
        </div>
        {loading && <span className="text-xs font-semibold text-[#5267F2]">Computing distributions...</span>}
      </div>

      {/* Distribution Histogram + Target Correlation Bars */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 sa-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-bold text-[#1D2433]">Target Variable Distribution ({targetCol})</h3>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[#525E75]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#49C98E]"></span>Positive / Pass
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#EE786A]"></span>At-Risk / Fail
              </span>
            </div>
          </div>

          <div className="h-48 flex items-end gap-1.5 pt-4 pb-1 px-1">
            {gradeHist.length > 0 ? (
              gradeHist.map((b, idx) => {
                const hPct = Math.max(5, Math.round((b.count / maxHistCount) * 100));
                const isPass = b.status === 'Pass';
                return (
                  <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group">
                    <span className="text-[9px] font-bold text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity mb-1 tabular-nums">
                      {b.count}
                    </span>
                    <div
                      style={{ height: `${b.count === 0 ? 3 : hPct}%` }}
                      className={`w-full rounded-t-md transition-all ${
                        b.count === 0 ? 'bg-[#EFF2F8]' : isPass ? 'bg-[#49C98E]' : 'bg-[#EE786A]'
                      }`}
                      title={`${b.label}: ${b.count} records`}
                    ></div>
                    <span className="text-[9px] font-semibold text-[#8A94A6] mt-1.5 truncate max-w-[36px] tabular-nums">
                      {b.label}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs text-[#8A94A6]">No histogram data available.</div>
            )}
          </div>
        </div>

        <div className="xl:col-span-5 sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#8574F7]" />
            Pearson Correlation With {targetCol}
          </h3>
          <div className="space-y-2.5 max-h-[245px] overflow-y-auto pr-1">
            {targetCorrs.length > 0 ? targetCorrs.map((c, idx) => {
              const rVal = Number(c['Pearson r'] ?? c.corr ?? 0);
              const isPos = rVal >= 0;
              return (
                <div key={idx} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-bold text-[#1D2433]">{c.Feature || c.feature}</span>
                    <span className={`font-bold tabular-nums ${isPos ? 'text-[#289E68]' : 'text-[#D95344]'}`}>
                      {rVal > 0 ? `+${rVal.toFixed(3)}` : rVal.toFixed(3)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EFF2F8] overflow-hidden">
                    <div style={{ width: `${Math.min(100, Math.abs(rVal) * 100)}%` }} className={`h-full rounded-full ${isPos ? 'bg-[#49C98E]' : 'bg-[#EE786A]'}`}></div>
                  </div>
                </div>
              );
            }) : (
              <p className="text-xs text-[#8A94A6]">Select a numeric target with numeric features to inspect Pearson correlation coefficients.</p>
            )}
          </div>
        </div>
      </div>

      {/* Heatmap Matrix + Feature Statistical Summary Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <Grid className="w-4 h-4 text-[#5267F2]" />
            Correlation Matrix Heatmap
          </h3>
          {heatmapCols.length >= 2 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-center text-[10px] border-separate border-spacing-1">
                <thead>
                  <tr>
                    <th></th>
                    {heatmapCols.slice(0, 8).map(c => (
                      <th key={c} className="font-bold text-[#525E75] pb-1 truncate max-w-[48px]">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmapCols.slice(0, 8).map(rowCol => (
                    <tr key={rowCol}>
                      <td className="text-left font-bold text-[#525E75] pr-2 truncate max-w-[64px]">{rowCol}</td>
                      {heatmapCols.slice(0, 8).map(colKey => {
                        const val = corrMatrix?.[rowCol]?.[colKey];
                        const bg = getHeatmapColor(val);
                        const isDarkText = Math.abs(val || 0) < 0.55;
                        return (
                          <td
                            key={colKey}
                            style={{ backgroundColor: bg }}
                            className={`py-2 px-1 rounded-md font-bold tabular-nums ${isDarkText ? 'text-[#1D2433]' : 'text-white'}`}
                            title={`${rowCol} vs ${colKey}: r = ${val}`}
                          >
                            {val !== undefined ? Number(val).toFixed(2) : '--'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#8A94A6]">Requires at least 2 numeric columns.</p>
          )}
        </div>

        <div className="xl:col-span-6 sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433]">Descriptive Feature Statistics</h3>
          <div className="rounded-xl overflow-hidden border border-[#F5E1DC] max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold sticky top-0">
                <tr>
                  <th className="py-2 px-3">Feature</th>
                  <th className="py-2 px-3 text-center">Mean ± Std</th>
                  <th className="py-2 px-3 text-right">Min / Max</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                {statsSummary.slice(0, 12).map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F7F9FC]">
                    <td className="py-2 px-3 font-bold text-[#1D2433]">{row.Feature}</td>
                    <td className="py-2 px-3 text-center tabular-nums">{row.Mean} ± {row['Std Dev']}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{row.Min} / {row.Max}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
