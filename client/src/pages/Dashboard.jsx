import React, { useEffect, useState } from 'react';
import {
  DonutRingChart,
  SegmentedHorizontalBars,
  VerticalStackedColumnGroups,
  RadarBenchmarkChart
} from '../components/Charts';
import { getDashboardSummary } from '../services/api';

export default function Dashboard({
  activeDatasetId,
  onDatasetSwitch,
  selectedRecord,
  mlState,
  setActiveTab
}) {
  const [summary, setSummary] = useState(null);
  const [showPercent, setShowPercent] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await getDashboardSummary();
        if (active && res?.success) {
          setSummary(res.data);
        }
      } catch (e) {
        console.error('Failed to load dashboard summary:', e);
      }
    }
    load();
    return () => { active = false; };
  }, [activeDatasetId, mlState?.target_col, mlState?.is_cleaned]);

  const isBuiltin = summary?.is_builtin !== false;
  const activeName = summary?.active_cohort || mlState?.active_dataset_name || 'Mathematics';
  const targetCol = summary?.target_col || mlState?.target_col || 'G3';

  const cohorts = summary?.cohorts || {
    Mathematics: { total: 395, low_risk: 162, moderate_risk: 103, high_risk: 130, mean_g3: 10.42, pass_rate: 67.1, fail_rate: 32.9 },
    Portuguese: { total: 649, low_risk: 348, moderate_risk: 201, high_risk: 100, mean_g3: 11.91, pass_rate: 84.6, fail_rate: 15.4 },
    Combined: { total: 1044, low_risk: 510, moderate_risk: 304, high_risk: 230, mean_g3: 11.34, pass_rate: 78.0, fail_rate: 22.0 }
  };

  const activeStats = summary?.active_stats || cohorts[activeName] || cohorts.Mathematics;

  const horizontalRows = (summary?.cohort_completion_bars || []).map(item => ({
    label: item.label,
    color: item.color,
    total: item.total,
    pass: item.low_risk,
    borderline: item.moderate_risk,
    fail: item.high_risk
  }));

  const effortRows = (summary?.studytime_bars || []).map((s, idx) => ({
    label: s.label,
    color: ['#EE786A', '#5267F2', '#49C98E'][idx % 3],
    total: s.total,
    pass: s.pass_strong,
    borderline: s.borderline,
    fail: s.at_risk
  }));

  const donutSegments = isBuiltin
    ? [
        { label: 'Strong Pass (≥12)', value: activeStats.low_risk, color: '#8574F7' },
        { label: 'Borderline (10–11)', value: activeStats.moderate_risk, color: '#F5A479' },
        { label: 'At-Risk Fail (<10)', value: activeStats.high_risk, color: '#4B56C0' }
      ]
    : [
        { label: `Positive (${summary?.positive_label || 'Pass'})`, value: activeStats.low_risk, color: '#8574F7' },
        { label: 'At-Risk / Negative', value: activeStats.high_risk, color: '#4B56C0' }
      ];

  // Dynamic Radar Axes adapting seamlessly to ANY active dataset & selected record
  const rec = selectedRecord || {};
  const clampPct = (v) => Math.max(5, Math.min(100, Math.round(v)));

  const b5 = summary?.benchmark_5axis || {};
  const b8 = summary?.benchmark_8axis || {};

  const normalizeRecordVal = (col, fallbackMean) => {
    if (isBuiltin) {
      if (col === 'G1 Midterm') return clampPct(((rec.G1 ?? 11) / 20) * 100);
      if (col === 'G2 Midterm') return clampPct(((rec.G2 ?? 11) / 20) * 100);
      if (col === 'Final G3') return clampPct(((rec.G3 ?? 11) / 20) * 100);
      if (col === 'Study Focus' || col === 'Study Time') return clampPct(((rec.studytime ?? 2) / 4) * 100);
      if (col === 'Attendance') return clampPct(100 - ((rec.absences ?? 4) / 30) * 100);
      if (col === 'Pass History') return clampPct(100 - ((rec.failures ?? 0) / 3) * 100);
      if (col === 'Mother Ed') return clampPct(((rec.Medu ?? 2) / 4) * 100);
      if (col === 'Father Ed') return clampPct(((rec.Fedu ?? 2) / 4) * 100);
      if (col === 'Family Rel') return clampPct(((rec.famrel ?? 4) / 5) * 100);
      if (col === 'Health') return clampPct(((rec.health ?? 4) / 5) * 100);
      if (col === 'Low Alcohol') return clampPct(100 - ((rec.Walc ?? 1) / 5) * 100);
    }
    const val = Number(rec[col]);
    const schemaItem = (mlState?.input_schema || []).find(i => i.name === col);
    if (!isNaN(val) && schemaItem && schemaItem.max > schemaItem.min) {
      return clampPct(((val - schemaItem.min) / (schemaItem.max - schemaItem.min)) * 100);
    }
    return clampPct(fallbackMean || 50);
  };

  const radarAcademicAxes = Object.entries(b5).map(([label, benchVal]) => ({
    label: label.slice(0, 14),
    benchmark: benchVal,
    student: normalizeRecordVal(label, benchVal)
  }));

  const radarCompetencyAxes = Object.entries(b8).map(([label, benchVal]) => ({
    label: label.slice(0, 14),
    benchmark: benchVal,
    student: normalizeRecordVal(label, benchVal)
  }));

  const periodCols = summary?.period_difficulty_columns || [];

  return (
    <div className="space-y-5">
      {/* Section Header + "View in Percentage (%)" Pill Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433]">
            Dataset Performance & Distribution Analysis
          </h2>
          <p className="text-xs text-[#8A94A6]">
            Active Dataset: <strong className="text-[#5267F2]">{activeName}</strong> · Target: <strong>{targetCol}</strong>
          </p>
        </div>

        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none bg-white px-3 py-1.5 rounded-xl border border-[#EAEFF6] shadow-soft">
          <button
            type="button"
            role="switch"
            aria-checked={showPercent}
            onClick={() => setShowPercent(p => !p)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
              showPercent ? 'bg-[#5267F2]' : 'bg-[#CBD5E1]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                showPercent ? 'translate-x-[18px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
          <span className="text-xs font-semibold text-[#525E75]">View in Percentage (%)</span>
        </label>
      </div>

      {/* ROW 1: Peach-Header Table + Horizontal Stacked Progress Bars */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 sa-card p-5 flex flex-col justify-between">
          <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-2.5 px-3.5">{isBuiltin ? 'Cohort / Group' : 'Category / Segment'}</th>
                  <th className="py-2.5 px-3 text-center">Mean {targetCol}</th>
                  <th className="py-2.5 px-3.5 text-right">{showPercent ? 'Positive %' : 'Records'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                {horizontalRows.map((row, idx) => {
                  const fullItem = (summary?.cohort_completion_bars || [])[idx] || {};
                  const isActiveRow = fullItem.label === activeName;
                  return (
                    <tr
                      key={idx}
                      onClick={() => isBuiltin && ['Mathematics', 'Portuguese'].includes(row.label) && onDatasetSwitch(row.label)}
                      className={`${isBuiltin && ['Mathematics', 'Portuguese'].includes(row.label) ? 'cursor-pointer hover:bg-[#F7F9FC]' : ''} ${isActiveRow ? 'bg-[#EEF0FE]/60' : ''}`}
                    >
                      <td className="py-3 px-3.5 font-bold text-[#1D2433] flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: row.color || '#8574F7' }}></span>
                        {row.label}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-[#1D2433] tabular-nums">
                        {fullItem.mean_g3 ?? '--'}
                      </td>
                      <td className="py-3 px-3.5 text-right font-semibold text-[#64748B] tabular-nums">
                        {showPercent ? `${fullItem.pass_rate ?? 0}%` : row.total}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 pt-3 border-t border-[#F1F4F9] flex items-center justify-between text-[11px] text-[#8A94A6]">
            <button
              onClick={() => setActiveTab('datasets')}
              className="font-bold text-[#5267F2] hover:underline"
            >
              + Add or Switch Database
            </button>
            <button
              onClick={() => setActiveTab('predictor')}
              className="font-bold text-[#5267F2] hover:underline"
            >
              Predict Record →
            </button>
          </div>
        </div>

        <div className="xl:col-span-7">
          <SegmentedHorizontalBars
            title="Outcome Distribution Bars"
            rows={horizontalRows}
            showPercent={showPercent}
            legendSeries={horizontalRows.map(r => ({ label: r.label, color: r.color || '#8273F6' }))}
          />
        </div>
      </div>

      {/* ROW 2: Donut Breakdown + Vertical Stacked Columns */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5">
          <DonutRingChart
            title={`Target Breakdown (${activeName})`}
            centerValue={showPercent ? `${activeStats.pass_rate}%` : activeStats.total}
            centerSubtitle={showPercent ? 'Positive Rate' : 'Total Records'}
            segments={donutSegments}
            showPercent={showPercent}
          />
        </div>

        <div className="xl:col-span-7">
          {periodCols.length > 0 ? (
            <VerticalStackedColumnGroups
              title={isBuiltin ? 'Period & Study-Commitment Grade Breakdown' : 'Feature Quantile Outcome Breakdown'}
              groups={periodCols}
              showPercent={showPercent}
            />
          ) : (
            <div className="sa-card p-6 flex items-center justify-center text-xs text-[#8A94A6] h-full">
              Upload at least 3 numeric predictor features to render quantile stacked column breakdowns.
            </div>
          )}
        </div>
      </div>

      {/* ROW 3: Dual Side-by-Side Radar Benchmark Charts */}
      {radarAcademicAxes.length >= 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <RadarBenchmarkChart
            title="Primary Feature Profile Vs Benchmark"
            studentLabel={isBuiltin ? (rec.name || 'Selected Record') : 'Selected Row'}
            benchmarkLabel="Dataset Mean"
            axes={radarAcademicAxes}
          />
          {radarCompetencyAxes.length >= 3 && (
            <RadarBenchmarkChart
              title="Multi-Factor Profile Vs Benchmark"
              studentLabel={isBuiltin ? (rec.name || 'Selected Record') : 'Selected Row'}
              benchmarkLabel="Dataset Mean"
              axes={radarCompetencyAxes}
            />
          )}
        </div>
      )}

      {/* ROW 4: Effort / Sub-Group Completion Breakdown */}
      {effortRows.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-5 sa-card p-5">
            <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                  <tr>
                    <th className="py-2.5 px-3.5">Subgroup</th>
                    <th className="py-2.5 px-3 text-center">Positive %</th>
                    <th className="py-2.5 px-3.5 text-right">Records</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                  {effortRows.map((row, idx) => {
                    const pPct = Math.round(((row.pass + row.borderline) / Math.max(1, row.total)) * 100);
                    return (
                      <tr key={idx} className="hover:bg-[#F7F9FC]">
                        <td className="py-2.5 px-3.5 font-bold text-[#1D2433]">{row.label}</td>
                        <td className="py-2.5 px-3 text-center font-bold text-[#289E68] tabular-nums">{pPct}%</td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-[#64748B] tabular-nums">{row.total}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-7">
            <SegmentedHorizontalBars
              title="Subgroup Pass / At-Risk Completion"
              rows={effortRows}
              showPercent={showPercent}
              legendSeries={effortRows.map(r => ({ label: r.label, color: r.color }))}
            />
          </div>
        </div>
      )}
    </div>
  );
}
