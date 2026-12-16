import React, { useEffect, useState } from 'react';
import {
  DonutRingChart,
  SegmentedHorizontalBars,
  VerticalStackedColumnGroups,
  RadarBenchmarkChart
} from '../components/Charts';
import { getDashboardSummary } from '../services/api';

export default function Dashboard({
  activeCohort,
  onCohortSwitch,
  selectedStudent,
  setActiveTab
}) {
  const [summary, setSummary] = useState(null);
  const [showPercent, setShowPercent] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await getDashboardSummary();
        if (active && res?.success) {
          setSummary(res.data);
        }
      } catch (e) {
        console.error('Failed to load dashboard summary:', e);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [activeCohort]);

  // Extract Cohort Table & Bar Rows from live Python summary
  const cohorts = summary?.cohorts || {
    Mathematics: { total: 395, low_risk: 192, moderate_risk: 73, high_risk: 130, mean_g3: 10.42, pass_rate: 67.1, fail_rate: 32.9 },
    Portuguese: { total: 649, low_risk: 441, moderate_risk: 108, high_risk: 100, mean_g3: 11.91, pass_rate: 84.6, fail_rate: 15.4 },
    Combined: { total: 1044, low_risk: 633, moderate_risk: 181, high_risk: 230, mean_g3: 11.34, pass_rate: 78.0, fail_rate: 22.0 }
  };

  const activeStats = cohorts[activeCohort] || cohorts.Mathematics;

  const horizontalCohortRows = (summary?.cohort_completion_bars || [
    { label: 'Mathematics', color: '#8273F6', ...cohorts.Mathematics },
    { label: 'Portuguese', color: '#5267F2', ...cohorts.Portuguese },
    { label: 'Combined', color: '#F5A479', ...cohorts.Combined }
  ]).map(item => ({
    label: item.label,
    color: item.color,
    total: item.total,
    pass: item.low_risk,
    borderline: item.moderate_risk,
    fail: item.high_risk
  }));

  const studytimeRows = (summary?.studytime_bars || [
    { label: 'Study <2h', total: 105, pass_strong: 48, borderline: 20, at_risk: 37 },
    { label: 'Study 2-5h', total: 198, pass_strong: 96, borderline: 39, at_risk: 63 },
    { label: 'Study >5h', total: 92, pass_strong: 48, borderline: 14, at_risk: 30 }
  ]).map((s, idx) => ({
    label: s.label,
    color: ['#EE786A', '#5267F2', '#49C98E'][idx % 3],
    total: s.total,
    pass: s.pass_strong,
    borderline: s.borderline,
    fail: s.at_risk
  }));

  const donutSegments = [
    { label: 'Strong Pass (≥12)', value: activeStats.low_risk, color: '#8574F7' },
    { label: 'Borderline (10–11)', value: activeStats.moderate_risk, color: '#F5A479' },
    { label: 'At-Risk Fail (<10)', value: activeStats.high_risk, color: '#4B56C0' },
  ];

  // Build dynamic student normalized values (0-100) for Dual Radar Charts
  const stu = selectedStudent || {
    name: 'Liam Silva',
    G1: 14,
    G2: 14,
    G3: 14,
    studytime: 3,
    absences: 4,
    failures: 0,
    Medu: 4,
    Fedu: 3,
    famrel: 4,
    health: 4,
    Walc: 1
  };

  const clampPct = (v) => Math.max(5, Math.min(100, Math.round(v)));
  const b5 = summary?.benchmark_5axis || {
    'G1 Midterm': 54.5,
    'G2 Midterm': 53.6,
    'Final G3': 52.1,
    'Study Focus': 50.9,
    'Attendance': 81.0
  };

  const radarAcademicAxes = [
    { label: 'G1 Midterm', benchmark: b5['G1 Midterm'], student: clampPct(((stu.G1 ?? 11) / 20) * 100) },
    { label: 'G2 Midterm', benchmark: b5['G2 Midterm'], student: clampPct(((stu.G2 ?? 11) / 20) * 100) },
    { label: 'Final G3', benchmark: b5['Final G3'], student: clampPct(((stu.G3 ?? 11) / 20) * 100) },
    { label: 'Study Focus', benchmark: b5['Study Focus'], student: clampPct(((stu.studytime ?? 2) / 4) * 100) },
    { label: 'Attendance', benchmark: b5['Attendance'], student: clampPct(100 - ((stu.absences ?? 4) / 30) * 100) },
  ];

  const b8 = summary?.benchmark_8axis || {
    'Study Time': 51.0,
    'Pass History': 88.9,
    'Attendance': 81.0,
    'Mother Ed': 68.7,
    'Father Ed': 63.0,
    'Family Rel': 78.9,
    'Health': 71.1,
    'Low Alcohol': 54.2
  };

  const radarCompetencyAxes = [
    { label: 'Study Time', benchmark: b8['Study Time'], student: clampPct(((stu.studytime ?? 2) / 4) * 100) },
    { label: 'Pass History', benchmark: b8['Pass History'], student: clampPct(100 - ((stu.failures ?? 0) / 3) * 100) },
    { label: 'Attendance', benchmark: b8['Attendance'], student: clampPct(100 - ((stu.absences ?? 4) / 30) * 100) },
    { label: 'Mother Ed', benchmark: b8['Mother Ed'], student: clampPct(((stu.Medu ?? 2) / 4) * 100) },
    { label: 'Father Ed', benchmark: b8['Father Ed'], student: clampPct(((stu.Fedu ?? 2) / 4) * 100) },
    { label: 'Family Rel', benchmark: b8['Family Rel'], student: clampPct(((stu.famrel ?? 4) / 5) * 100) },
    { label: 'Health', benchmark: b8['Health'], student: clampPct(((stu.health ?? 4) / 5) * 100) },
    { label: 'Low Alcohol', benchmark: b8['Low Alcohol'], student: clampPct(100 - ((stu.Walc ?? 1) / 5) * 100) },
  ];

  const periodCols = summary?.period_difficulty_columns || [
    {
      stage: 'Period 1 (G1)',
      columns: [
        { group: 'Low', total: 105, low_risk: 44, moderate_risk: 22, high_risk: 39 },
        { group: 'Med', total: 198, low_risk: 86, moderate_risk: 42, high_risk: 70 },
        { group: 'High', total: 92, low_risk: 52, moderate_risk: 19, high_risk: 21 }
      ]
    },
    {
      stage: 'Period 2 (G2)',
      columns: [
        { group: 'Low', total: 105, low_risk: 42, moderate_risk: 21, high_risk: 42 },
        { group: 'Med', total: 198, low_risk: 92, moderate_risk: 40, high_risk: 66 },
        { group: 'High', total: 92, low_risk: 56, moderate_risk: 16, high_risk: 20 }
      ]
    },
    {
      stage: 'Final (G3)',
      columns: [
        { group: 'Low', total: 105, low_risk: 48, moderate_risk: 20, high_risk: 37 },
        { group: 'Med', total: 198, low_risk: 96, moderate_risk: 39, high_risk: 63 },
        { group: 'High', total: 92, low_risk: 48, moderate_risk: 14, high_risk: 30 }
      ]
    }
  ];

  return (
    <div className="space-y-5">
      {/* Section Header + "View in Percentage (%)" Pill Toggle matching screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433]">
            Cohort Performance & Early Warning Analysis
          </h2>
          <p className="text-xs text-[#8A94A6]">
            Independent Mathematics & Portuguese evaluation · Active Cohort: <strong className="text-[#5267F2]">{activeCohort}</strong>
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

      {/* ROW 1: Peach-Header Cohort Table (5 cols) + Horizontal Stacked Progress Bars (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Cohort Table Card matching peach-header table */}
        <div className="xl:col-span-5 sa-card p-5 flex flex-col justify-between">
          <div>
            <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                  <tr>
                    <th className="py-2.5 px-3.5">Cohort / Group</th>
                    <th className="py-2.5 px-3 text-center">Mean G3</th>
                    <th className="py-2.5 px-3.5 text-right">
                      {showPercent ? 'Pass Rate' : 'No. of Students'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                  {[
                    { key: 'Mathematics', label: 'Mathematics', stats: cohorts.Mathematics },
                    { key: 'Portuguese', label: 'Portuguese', stats: cohorts.Portuguese },
                    { key: 'Combined', label: 'Combined Dataset', stats: cohorts.Combined }
                  ].map((row) => {
                    const isSelected = activeCohort === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() => row.key !== 'Combined' && onCohortSwitch(row.key)}
                        className={`transition-colors ${
                          row.key !== 'Combined' ? 'cursor-pointer hover:bg-[#F7F9FC]' : ''
                        } ${isSelected ? 'bg-[#EEF0FE]/60' : ''}`}
                      >
                        <td className="py-3 px-3.5 font-bold text-[#1D2433] flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              row.key === 'Mathematics'
                                ? 'bg-[#8574F7]'
                                : row.key === 'Portuguese'
                                ? 'bg-[#5267F2]'
                                : 'bg-[#F5A479]'
                            }`}
                          ></span>
                          {row.label}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-[#1D2433] tabular-nums">
                          {row.stats.mean_g3}
                        </td>
                        <td className="py-3 px-3.5 text-right font-semibold text-[#64748B] tabular-nums">
                          {showPercent ? `${row.stats.pass_rate}%` : row.stats.total}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#F1F4F9] flex items-center justify-between text-[11px] text-[#8A94A6]">
            <span>Click Mathematics or Portuguese row to switch cohort</span>
            <button
              onClick={() => setActiveTab('predictor')}
              className="font-bold text-[#5267F2] hover:underline"
            >
              Predict Student →
            </button>
          </div>
        </div>

        {/* Right: Segmented Horizontal Completion Bars */}
        <div className="xl:col-span-7">
          <SegmentedHorizontalBars
            title="Academic Outcome Completion"
            rows={horizontalCohortRows}
            showPercent={showPercent}
            legendSeries={[
              { label: 'Mathematics', color: '#8273F6' },
              { label: 'Portuguese', color: '#5267F2' },
              { label: 'Combined Cohorts', color: '#F5A479' }
            ]}
          />
        </div>
      </div>

      {/* ROW 2: Thick Donut Chart (5 cols) + Framed Vertical Stacked Column Groups (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5">
          <DonutRingChart
            title={`Cohort Breakdown (${activeCohort})`}
            centerValue={showPercent ? `${activeStats.pass_rate}%` : activeStats.total}
            centerSubtitle={showPercent ? 'Pass Rate' : 'Total Students'}
            segments={donutSegments}
            showPercent={showPercent}
          />
        </div>

        <div className="xl:col-span-7">
          <VerticalStackedColumnGroups
            title="Period & Study-Commitment Grade Breakdown"
            groups={periodCols}
            showPercent={showPercent}
          />
        </div>
      </div>

      {/* ROW 3: Dual Side-by-Side Radar Benchmark Charts matching bottom-right mockup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <RadarBenchmarkChart
          title="Grade Trajectory Vs Cohort Benchmark"
          studentLabel={stu.name || 'Selected Student'}
          benchmarkLabel={`${activeCohort} Mean`}
          axes={radarAcademicAxes}
        />
        <RadarBenchmarkChart
          title="Behavioral Competency Vs Benchmark"
          studentLabel={stu.name || 'Selected Student'}
          benchmarkLabel={`${activeCohort} Mean`}
          axes={radarCompetencyAxes}
        />
      </div>

      {/* ROW 4: Study Effort Competency Analysis (Mirrors 2nd section in uploaded image) */}
      <div className="pt-2">
        <h3 className="text-base font-extrabold text-[#1D2433] mb-3">
          Study Effort & Competency Breakdown
        </h3>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-5 sa-card p-5">
            <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                  <tr>
                    <th className="py-2.5 px-3.5">Study Effort Band</th>
                    <th className="py-2.5 px-3 text-center">Pass %</th>
                    <th className="py-2.5 px-3.5 text-right">Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                  {studytimeRows.map((row, idx) => {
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
              title="Study Effort Pass / Fail Completion"
              rows={studytimeRows}
              showPercent={showPercent}
              legendSeries={[
                { label: 'Under 2 hrs/wk', color: '#EE786A' },
                { label: '2–5 hrs/wk', color: '#5267F2' },
                { label: 'Over 5 hrs/wk', color: '#49C98E' }
              ]}
            />
          </div>
        </div>
      </div>

      {loading && (
        <div className="text-center text-xs text-[#8A94A6] py-2">
          Syncing live cohort analytics with Python Scikit-Learn engine...
        </div>
      )}
    </div>
  );
}
