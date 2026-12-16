import React, { useState, useEffect } from 'react';
import { LineChart, TrendingUp, Sparkles, Grid } from 'lucide-react';
import { getMLEda, getMLDatasets } from '../services/api';

export default function Analytics({ activeCohort }) {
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
  }, [activeCohort]);

  const targetCorrs = edaData?.target_correlations || [
    { Feature: 'G2', 'Pearson r': 0.9049, Significance: 'p < 0.001 (Highly Sig.)' },
    { Feature: 'G1', 'Pearson r': 0.8015, Significance: 'p < 0.001 (Highly Sig.)' },
    { Feature: 'Medu', 'Pearson r': 0.2171, Significance: 'p < 0.001 (Highly Sig.)' },
    { Feature: 'Fedu', 'Pearson r': 0.1525, Significance: 'p < 0.05 (Sig.)' },
    { Feature: 'studytime', 'Pearson r': 0.0978, Significance: 'Not Significant' },
    { Feature: 'goout', 'Pearson r': -0.1328, Significance: 'p < 0.05 (Sig.)' },
    { Feature: 'age', 'Pearson r': -0.1616, Significance: 'p < 0.05 (Sig.)' },
    { Feature: 'failures', 'Pearson r': -0.3604, Significance: 'p < 0.001 (Highly Sig.)' }
  ];

  const gradeHist = edaData?.grade_hist || [];
  const maxHistCount = Math.max(1, ...gradeHist.map(h => h.count || 0));

  const heatmapCols = edaData?.heatmap_cols || ['G3', 'G2', 'G1', 'failures', 'absences', 'studytime', 'Medu'];
  const corrMatrix = edaData?.corr_matrix || {};
  const observations = edaData?.automated_observations || [];
  const compTable = datasetsInfo?.comparison_table || [];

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
      {/* Header */}
      <div className="sa-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <LineChart className="w-5 h-5 text-[#5267F2]" />
            Module 3: Exploratory Data Analysis & Cohort Comparison
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Live statistical distribution, correlation structure & empirical observations for <strong className="text-[#5267F2]">{activeCohort}</strong>
          </p>
        </div>
        {loading && <span className="text-xs font-semibold text-[#5267F2]">Updating charts...</span>}
      </div>

      {/* Top Row: Final Grade Histogram (G3 = 0..20) + Pearson Target Correlations */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Grade Distribution Bars (0..20) */}
        <div className="xl:col-span-7 sa-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#1D2433]">Final Examination Grade Distribution (G3)</h3>
              <p className="text-[11px] text-[#8A94A6]">Pass cutoff: G3 ≥ 10 (Mint Green) vs Fail: G3 &lt; 10 (Coral Red)</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[#525E75]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#49C98E]"></span>Pass (≥10)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#EE786A]"></span>Fail (&lt;10)
              </span>
            </div>
          </div>

          <div className="h-48 flex items-end gap-1.5 pt-4 pb-1 px-1">
            {gradeHist.length > 0 ? (
              gradeHist.map((b) => {
                const hPct = Math.max(4, Math.round((b.count / maxHistCount) * 100));
                const isPass = b.grade >= 10;
                return (
                  <div key={b.grade} className="flex-1 flex flex-col items-center h-full justify-end group">
                    <span className="text-[9px] font-bold text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity mb-1 tabular-nums">
                      {b.count}
                    </span>
                    <div
                      style={{ height: `${b.count === 0 ? 3 : hPct}%` }}
                      className={`w-full rounded-t-md transition-all ${
                        b.count === 0
                          ? 'bg-[#EFF2F8]'
                          : isPass
                          ? 'bg-[#49C98E] group-hover:bg-[#38B87D]'
                          : 'bg-[#EE786A] group-hover:bg-[#DE6456]'
                      }`}
                      title={`Grade ${b.grade}/20: ${b.count} students`}
                    ></div>
                    <span className="text-[10px] font-semibold text-[#8A94A6] mt-1.5 tabular-nums">{b.grade}</span>
                  </div>
                );
              })
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs text-[#8A94A6]">
                Fetching histogram bins...
              </div>
            )}
          </div>
        </div>

        {/* Pearson Correlation Bars */}
        <div className="xl:col-span-5 sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#8574F7]" />
            Pearson Correlation With Final Grade (G3)
          </h3>

          <div className="space-y-2.5 max-h-[245px] overflow-y-auto pr-1">
            {targetCorrs.map((c, idx) => {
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
                    <div
                      style={{ width: `${Math.min(100, Math.abs(rVal) * 100)}%` }}
                      className={`h-full rounded-full ${isPos ? 'bg-[#49C98E]' : 'bg-[#EE786A]'}`}
                    ></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Middle Row: Correlation Matrix Heatmap + Math vs Portuguese Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Matrix Heatmap */}
        <div className="xl:col-span-6 sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <Grid className="w-4 h-4 text-[#5267F2]" />
            Numerical Feature Correlation Matrix
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-center text-[10px] border-separate border-spacing-1">
              <thead>
                <tr>
                  <th className="text-left text-[#8A94A6] font-semibold"></th>
                  {heatmapCols.slice(0, 8).map(c => (
                    <th key={c} className="font-bold text-[#525E75] pb-1">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmapCols.slice(0, 8).map(rowCol => (
                  <tr key={rowCol}>
                    <td className="text-left font-bold text-[#525E75] pr-2">{rowCol}</td>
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
                          {val !== undefined ? val.toFixed(2) : '--'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* UCI Math vs Portuguese Comparison Table */}
        <div className="xl:col-span-6 sa-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1D2433]">
            Mathematics Vs Portuguese Dataset Comparison
          </h3>
          <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-2.5 px-3">Metric</th>
                  <th className="py-2.5 px-3 text-center">Mathematics</th>
                  <th className="py-2.5 px-3 text-right">Portuguese</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                {(compTable.length > 0 ? compTable : [
                  { Metric: 'Total Records', Mathematics: '395', Portuguese: '649' },
                  { Metric: 'Average Final Grade (G3)', Mathematics: '10.42', Portuguese: '11.91' },
                  { Metric: 'Pass Rate (G3 >= 10)', Mathematics: '67.1%', Portuguese: '84.6%' },
                  { Metric: 'Fail Rate (G3 < 10)', Mathematics: '32.9%', Portuguese: '15.4%' }
                ]).slice(0, 7).map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F7F9FC]">
                    <td className="py-2 px-3 font-semibold text-[#1D2433]">{row.Metric}</td>
                    <td className="py-2 px-3 text-center font-bold tabular-nums">{row['Mathematics (student-mat)'] ?? row.Mathematics}</td>
                    <td className="py-2 px-3 text-right font-bold tabular-nums">{row['Portuguese (student-por)'] ?? row.Portuguese}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Empirical Observations */}
      <div className="sa-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#8574F7]" />
          Automated Empirical Insights (Correlation Only — Non-Causal)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {(observations.length > 0 ? observations : [
            'Grade distribution highlights strong dependence on prior course failures and midterm scores.',
            'Correlations do not establish causation; interventions should pair quantitative risk flags with advisor dialogue.'
          ]).map((obs, idx) => (
            <div key={idx} className="p-3.5 rounded-xl bg-[#F7F9FC] border border-[#EDF1F7] text-[#525E75] leading-relaxed">
              {obs.replace(/\*\*/g, '')}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
