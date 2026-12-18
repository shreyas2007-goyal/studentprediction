import React, { useState, useEffect, useRef } from 'react';
import { LineChart, TrendingUp, Grid, ScatterChart, BarChart3 } from 'lucide-react';
import { getMLEda } from '../services/api';
import ChartExportButtons from '../components/ChartExportButtons';
import SeabornGalleryCard from '../components/SeabornGalleryCard';

export default function Analytics({ mlState }) {
  const activeDataset = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';
  const [edaData, setEdaData] = useState(null);
  const [xCol, setXCol] = useState('');
  const [catCol, setCatCol] = useState('');
  const [loading, setLoading] = useState(true);

  const histRef = useRef(null);
  const corrRef = useRef(null);
  const scatterRef = useRef(null);
  const catRef = useRef(null);
  const heatRef = useRef(null);

  const loadEda = async (nextX = xCol, nextCat = catCol) => {
    setLoading(true);
    try {
      const params = {};
      if (nextX) params.x_col = nextX;
      if (nextCat) params.cat_col = nextCat;
      const res = await getMLEda(params);
      if (res?.success) {
        setEdaData(res.data);
        if (!nextX && res.data.scatter_plot?.x_col) setXCol(res.data.scatter_plot.x_col);
        if (!nextCat && res.data.categorical_breakdown?.cat_col) setCatCol(res.data.categorical_breakdown.cat_col);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setXCol('');
    setCatCol('');
    loadEda('', '');
  }, [mlState?.active_dataset_id, mlState?.target_col, mlState?.is_cleaned]);

  const targetCorrs = edaData?.target_correlations || [];
  const gradeHist = edaData?.grade_hist || [];
  const maxHistCount = Math.max(1, ...gradeHist.map(h => h.count || 0));

  const heatmapCols = edaData?.heatmap_cols || [];
  const corrMatrix = edaData?.corr_matrix || {};
  const statsSummary = edaData?.stats_summary || [];

  const scatter = edaData?.scatter_plot || { points: [], available_x: [], r: 0, slope: 0, intercept: 0 };
  const scatterPts = scatter.points || [];
  const minX = scatterPts.length ? Math.min(...scatterPts.map(p => p.x)) : 0;
  const maxX = scatterPts.length ? Math.max(...scatterPts.map(p => p.x), minX + 1) : 10;
  const minY = scatterPts.length ? Math.min(...scatterPts.map(p => p.y)) : 0;
  const maxY = scatterPts.length ? Math.max(...scatterPts.map(p => p.y), minY + 1) : 100;

  const catBreak = edaData?.categorical_breakdown || { groups: [], available_cats: [] };
  const catGroups = catBreak.groups || [];
  const maxCatMean = Math.max(1, ...catGroups.map(g => g.mean_target || 0));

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
            Interactive charts with instant PNG / JPEG download per visualization
          </p>
        </div>
        {loading && <span className="text-xs font-semibold text-[#5267F2]">Updating visualizations...</span>}
      </div>

      {/* ROW 1: Distribution Histogram + Target Correlation Bars */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div ref={histRef} className="xl:col-span-7 sa-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#1D2433]">Target Variable Distribution ({targetCol})</h3>
              <div className="flex items-center gap-3 text-[11px] font-medium text-[#525E75] mt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#49C98E]"></span>Positive / Pass
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#EE786A]"></span>At-Risk / Below Cutoff
                </span>
              </div>
            </div>
            <ChartExportButtons targetRef={histRef} filenameBase={`distribution_${targetCol}`} />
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
                    <span className="text-[9px] font-semibold text-[#8A94A6] mt-1.5 truncate max-w-[44px] tabular-nums">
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

        <div ref={corrRef} className="xl:col-span-5 sa-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#8574F7]" />
              Pearson Correlation With {targetCol}
            </h3>
            <ChartExportButtons targetRef={corrRef} filenameBase={`correlations_${targetCol}`} />
          </div>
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

      {/* ROW 2: Interactive Feature Scatter + OLS Trendline AND Categorical Group Mean Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div ref={scatterRef} className="xl:col-span-6 sa-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
                <ScatterChart className="w-4 h-4 text-[#5267F2]" />
                {scatter.x_col || 'Feature'} vs {targetCol} (OLS Fit · r = {scatter.r})
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {scatter.available_x?.length > 0 && (
                <select
                  data-no-export="true"
                  value={scatter.x_col || ''}
                  onChange={(e) => {
                    setXCol(e.target.value);
                    loadEda(e.target.value, catCol);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#F7F9FC] border border-[#E5EAF3] text-xs font-bold text-[#1D2433]"
                >
                  {scatter.available_x.map(col => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              )}
              <ChartExportButtons targetRef={scatterRef} filenameBase={`scatter_${scatter.x_col || 'x'}_vs_${targetCol}`} />
            </div>
          </div>

          {scatterPts.length > 0 ? (
            <svg viewBox="0 0 360 220" className="w-full h-56 overflow-visible">
              <rect x="40" y="10" width="305" height="175" fill="#FAFBFD" stroke="#E5EAF3" />
              {scatterPts.map((pt, i) => {
                const spanX = Math.max(1e-5, maxX - minX);
                const spanY = Math.max(1e-5, maxY - minY);
                const cx = 40 + ((pt.x - minX) / spanX) * 305;
                const cy = 185 - ((pt.y - minY) / spanY) * 175;
                return <circle key={i} cx={cx} cy={cy} r="2.8" fill="#5267F2" fillOpacity="0.52" />;
              })}
              {maxX > minX && (() => {
                const y1 = scatter.slope * minX + scatter.intercept;
                const y2 = scatter.slope * maxX + scatter.intercept;
                const spanY = Math.max(1e-5, maxY - minY);
                const py1 = Math.max(10, Math.min(185, 185 - ((y1 - minY) / spanY) * 175));
                const py2 = Math.max(10, Math.min(185, 185 - ((y2 - minY) / spanY) * 175));
                return <line x1="40" y1={py1} x2="345" y2={py2} stroke="#EE786A" strokeWidth="2.2" />;
              })()}
              <text x="192" y="206" textAnchor="middle" className="fill-[#64748B] text-[10px] font-semibold">
                {scatter.x_col} ({minX.toFixed(1)} – {maxX.toFixed(1)})
              </text>
              <text x="16" y="100" textAnchor="middle" transform="rotate(-90 16 100)" className="fill-[#64748B] text-[10px] font-semibold">
                {targetCol}
              </text>
            </svg>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-[#8A94A6]">
              Requires numeric predictor and numeric target.
            </div>
          )}
        </div>

        <div ref={catRef} className="xl:col-span-6 sa-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#49C98E]" />
              Category Performance ({catBreak.cat_col || 'Group'})
            </h3>
            <div className="flex items-center gap-2">
              {catBreak.available_cats?.length > 0 && (
                <select
                  data-no-export="true"
                  value={catBreak.cat_col || ''}
                  onChange={(e) => {
                    setCatCol(e.target.value);
                    loadEda(xCol, e.target.value);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#F7F9FC] border border-[#E5EAF3] text-xs font-bold text-[#1D2433]"
                >
                  {catBreak.available_cats.map(col => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              )}
              <ChartExportButtons targetRef={catRef} filenameBase={`category_${catBreak.cat_col || 'group'}`} />
            </div>
          </div>

          <div className="space-y-3 max-h-56 overflow-y-auto pr-1 pt-1">
            {catGroups.length > 0 ? catGroups.map((g, idx) => {
              const barPct = Math.max(8, Math.round((g.mean_target / maxCatMean) * 100));
              const colors = ['#5267F2', '#49C98E', '#8574F7', '#F5A479', '#EE786A'];
              return (
                <div key={idx} className="space-y-1 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-[#1D2433]">
                      {g.label} <span className="font-medium text-[#8A94A6]">(n={g.count})</span>
                    </span>
                    <span className="font-bold text-[#1D2433] tabular-nums">
                      Mean: {g.mean_target} · <span className="text-[#289E68]">{g.pass_rate}% Pass</span>
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-[#EFF2F8] overflow-hidden">
                    <div
                      style={{ width: `${barPct}%`, backgroundColor: colors[idx % colors.length] }}
                      className="h-full rounded-full transition-all duration-300"
                    ></div>
                  </div>
                </div>
              );
            }) : (
              <div className="h-44 flex items-center justify-center text-xs text-[#8A94A6]">
                No categorical attributes available for grouping.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ROW 3: Heatmap Matrix + Feature Statistical Summary Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div ref={heatRef} className="xl:col-span-6 sa-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
              <Grid className="w-4 h-4 text-[#5267F2]" />
              Correlation Matrix Heatmap
            </h3>
            <ChartExportButtons targetRef={heatRef} filenameBase={`heatmap_${activeDataset}`} />
          </div>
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

      {/* ROW 4: Python Seaborn Statistical Visualizations */}
      <SeabornGalleryCard
        mlState={mlState}
        title="Seaborn Statistical Gallery"
        defaultChart="seaborn_violin_swarm"
      />
    </div>
  );
}
