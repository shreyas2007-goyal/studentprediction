import React, { useEffect, useState, useRef } from 'react';
import { ImageDown, Image, Upload, Users, TrendingUp, CheckCircle2, AlertTriangle, Database } from 'lucide-react';
import {
  DonutRingChart,
  SegmentedHorizontalBars,
  VerticalStackedColumnGroups,
  RadarBenchmarkChart
} from '../components/Charts';
import { getDashboardSummary } from '../services/api';
import { exportElementAsImage } from '../utils/imageExport';
import { resolveStudentProfile } from '../utils/studentProfile';
import SeabornGalleryCard from '../components/SeabornGalleryCard';

export default function Dashboard({
  activeDatasetId,
  datasetsCatalog = [],
  onDatasetSwitch,
  onQuickUpload,
  selectedRecord,
  recordsList = [],
  mlState,
  setActiveTab
}) {
  const [summary, setSummary] = useState(null);
  const [showPercent, setShowPercent] = useState(false);
  const [snapBusy, setSnapBusy] = useState(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const dashboardRef = useRef(null);

  const handleDashboardUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onQuickUpload) return;
    setUploadBusy(true);
    try {
      await onQuickUpload(file);
    } finally {
      setUploadBusy(false);
    }
  };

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

  const handleDashboardSnap = async (fmt) => {
    if (!dashboardRef.current || snapBusy) return;
    setSnapBusy(fmt);
    try {
      await exportElementAsImage(dashboardRef.current, `dashboard_${activeName}`, fmt);
    } catch (e) {
      console.error(e);
    } finally {
      setSnapBusy(null);
    }
  };

  const isBuiltin = summary?.is_builtin !== false;
  const activeName = summary?.active_cohort || mlState?.active_dataset_name || 'Mathematics';
  const targetCol = summary?.target_col || mlState?.target_col || 'G3';
  const cutoff = mlState?.cutoff ?? 10;
  const strongT = summary?.active_stats?.strong_threshold;

  const cohorts = summary?.cohorts || {
    Mathematics: { total: 395, low_risk: 162, moderate_risk: 103, high_risk: 130, mean_g3: 10.42, pass_rate: 67.1, fail_rate: 32.9 },
    Portuguese: { total: 649, low_risk: 348, moderate_risk: 201, high_risk: 100, mean_g3: 11.91, pass_rate: 84.6, fail_rate: 15.4 },
    Combined: { total: 1044, low_risk: 510, moderate_risk: 304, high_risk: 230, mean_g3: 11.34, pass_rate: 78.0, fail_rate: 22.0 }
  };

  const activeStats = summary?.active_stats || cohorts[activeName] || cohorts.Mathematics;

  const tierLabels = isBuiltin
    ? { pass: 'Strong Pass (≥12)', fail: 'At-Risk (<10)', borderline: 'Borderline (10–11)' }
    : {
        pass: strongT ? `Strong (≥${strongT})` : 'Strong Pass',
        fail: `At-Risk (<${cutoff})`,
        borderline: strongT ? `Borderline (${cutoff}–${strongT})` : 'Moderate'
      };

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
    color: ['#EE786A', '#5267F2', '#49C98E', '#F5A479'][idx % 4],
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
        { label: tierLabels.pass, value: activeStats.low_risk, color: '#8574F7' },
        ...(activeStats.moderate_risk > 0
          ? [{ label: tierLabels.borderline, value: activeStats.moderate_risk, color: '#F5A479' }]
          : []),
        { label: tierLabels.fail, value: activeStats.high_risk, color: '#4B56C0' }
      ];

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
    if (!isNaN(val) && col === targetCol && mlState?.target_max > mlState?.target_min) {
      return clampPct(((val - mlState.target_min) / (mlState.target_max - mlState.target_min)) * 100);
    }
    return clampPct(fallbackMean || 50);
  };

  const radarAcademicAxes = Object.entries(b5).map(([label, benchVal]) => ({
    label: label.replace(/_/g, ' ').slice(0, 14),
    benchmark: benchVal,
    student: normalizeRecordVal(label, benchVal)
  }));

  const radarCompetencyAxes = Object.entries(b8).map(([label, benchVal]) => ({
    label: label.replace(/_/g, ' ').slice(0, 14),
    benchmark: benchVal,
    student: normalizeRecordVal(label, benchVal)
  }));

  const periodCols = summary?.period_difficulty_columns || [];
  const listRecIndex = recordsList.indexOf(rec);
  const recIndex = listRecIndex >= 0 ? listRecIndex : (typeof rec._rowIdx === 'number' ? rec._rowIdx : 0);
  const recLabel = resolveStudentProfile(rec, recIndex, mlState).displayName;

  return (
    <div ref={dashboardRef} className="space-y-4">
      {/* Compact 4-Card Responsive KPI Row (Mobile 2x2, Laptop 4-across) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="pastel-kpi-lavender rounded-2xl p-3.5 flex items-center gap-3 shadow-soft">
          <div className="w-9 h-9 rounded-full bg-[#8574F7] flex items-center justify-center text-white flex-shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-xl font-extrabold text-[#1D2433] tabular-nums truncate">{activeStats.total}</p>
            <p className="text-[11px] font-medium text-[#525E75] truncate">Records ({activeName})</p>
          </div>
        </div>

        <div className="sa-card rounded-2xl p-3.5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#5267F2] flex items-center justify-center text-white flex-shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-xl font-extrabold text-[#1D2433] tabular-nums truncate">{activeStats.mean_g3}</p>
            <p className="text-[11px] font-medium text-[#525E75] truncate">Mean {targetCol}</p>
          </div>
        </div>

        <div className="pastel-kpi-mint rounded-2xl p-3.5 flex items-center gap-3 shadow-soft">
          <div className="w-9 h-9 rounded-full bg-[#41C787] flex items-center justify-center text-white flex-shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-xl font-extrabold text-[#1D2433] tabular-nums truncate">{activeStats.pass_rate}%</p>
            <p className="text-[11px] font-medium text-[#525E75] truncate">Pass / Positive Rate</p>
          </div>
        </div>

        <div className="pastel-kpi-coral rounded-2xl p-3.5 flex items-center gap-3 shadow-soft">
          <div className="w-9 h-9 rounded-full bg-[#EE786A] flex items-center justify-center text-white flex-shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-xl font-extrabold text-[#1D2433] tabular-nums truncate">{activeStats.high_risk}</p>
            <p className="text-[11px] font-medium text-[#525E75] truncate">At-Risk Students</p>
          </div>
        </div>
      </div>

      {/* Predefined Datasets Quick-Switch & Custom Dataset Banner */}
      {datasetsCatalog.length > 0 && (
        <div data-no-export="true" className="sa-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#525E75] mr-1">
              <Database className="w-3.5 h-3.5 text-[#5267F2]" />
              Preloaded Datasets:
            </span>
            {datasetsCatalog.map((ds) => {
              const active = ds.id === (activeDatasetId || mlState?.active_dataset_id);
              return (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => onDatasetSwitch && onDatasetSwitch(ds.id)}
                  title={ds.rows ? `${ds.name} — ${Number(ds.rows).toLocaleString()} rows` : ds.name}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap max-w-full truncate ${
                    active
                      ? 'bg-[#5267F2] text-white shadow-xs'
                      : 'bg-[#F4F6FA] hover:bg-[#EEF0FE] text-[#525E75]'
                  }`}
                >
                  {ds.name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('datasets')}
            className="text-[11px] font-bold text-[#5267F2] hover:underline whitespace-nowrap"
          >
            Upload Custom / Configure &rarr;
          </button>
        </div>
      )}

      {/* Section Header + Image Export + Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-[#1D2433]">
            Dataset Performance & Distribution Analysis
          </h2>
          <p className="text-xs text-[#8A94A6]">
            Active Dataset: <strong className="text-[#5267F2]">{activeName}</strong> · Target: <strong>{targetCol}</strong>
          </p>
        </div>

        <div data-no-export="true" className="flex flex-wrap items-center gap-2">
          {onQuickUpload && (
            <label
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white shadow-soft text-xs font-bold transition-colors cursor-pointer"
              title="Upload your own CSV, Excel (.xlsx), Word (.docx), or TXT dataset to run on this dashboard"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadBusy ? 'Uploading...' : 'Put Dataset'}
              <input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xls,.docx"
                onChange={handleDashboardUpload}
                className="hidden"
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => handleDashboardSnap('png')}
            disabled={Boolean(snapBusy)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#E8ECFE] text-[#5267F2] border border-[#EAEFF6] shadow-soft text-xs font-bold transition-colors"
            title="Download Dashboard View as PNG"
          >
            <ImageDown className="w-3.5 h-3.5" />
            {snapBusy === 'png' ? 'Saving...' : 'Dashboard PNG'}
          </button>
          <button
            type="button"
            onClick={() => handleDashboardSnap('jpeg')}
            disabled={Boolean(snapBusy)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#FCEEEB] text-[#D95344] border border-[#EAEFF6] shadow-soft text-xs font-bold transition-colors"
            title="Download Dashboard View as JPEG"
          >
            <ImageDown className="w-3.5 h-3.5" />
            {snapBusy === 'jpeg' ? 'Saving...' : 'Dashboard JPEG'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('images')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] border border-[#D4DBFD] text-xs font-bold transition-colors"
          >
            <Image className="w-3.5 h-3.5" />
            Image Studio
          </button>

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
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: row.color || '#8574F7' }}></span>
                        <span className="truncate">{row.label}</span>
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
            tierLabels={tierLabels}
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
              tierLabels={tierLabels}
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
            studentLabel={recLabel}
            benchmarkLabel="Dataset Mean"
            axes={radarAcademicAxes}
          />
          {radarCompetencyAxes.length >= 3 && (
            <RadarBenchmarkChart
              title="Multi-Factor Profile Vs Benchmark"
              studentLabel={recLabel}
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
              tierLabels={tierLabels}
              legendSeries={effortRows.map(r => ({ label: r.label, color: r.color }))}
            />
          </div>
        </div>
      )}

      {/* ROW 5: Interactive Seaborn Statistical Gallery */}
      <SeabornGalleryCard
        mlState={mlState}
        title="Seaborn Statistical Visualizations"
        defaultChart="seaborn_violin_swarm"
      />
    </div>
  );
}
