import React, { useState, useRef } from 'react';
import ChartExportButtons from './ChartExportButtons';

/**
 * Compact 36px SVG circular progress ring used in the TopBar card
 */
export function ProgressCircleMini({ percent = 67, size = 36, color = '#49C98E' }) {
  const strokeWidth = 3.5;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = c - (clamped / 100) * c;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#EFF2F8"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-[9px] font-bold text-[#1D2433] tabular-nums">{Math.round(clamped)}%</span>
    </div>
  );
}

/**
 * Thick Donut Chart with centered KPI readout, 2-column legend & PNG/JPEG download
 */
export function DonutRingChart({
  title,
  centerValue,
  centerSubtitle,
  segments = [],
  showPercent = false,
  size = 152
}) {
  const cardRef = useRef(null);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const total = segments.reduce((acc, s) => acc + (s.value || 0), 0) || 1;
  const strokeWidth = 22;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;

  let cumulative = 0;

  return (
    <div ref={cardRef} className="sa-card p-5 flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h4 className="text-sm font-bold text-[#1D2433]">{title}</h4>
        <ChartExportButtons targetRef={cardRef} filenameBase={title} />
      </div>

      <div className="flex flex-col items-center justify-center my-2">
        <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
          <svg width={size} height={size} className="-rotate-90">
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#EFF2F8"
              strokeWidth={strokeWidth}
            />
            {segments.map((seg, i) => {
              const frac = (seg.value || 0) / total;
              const dashLen = Math.max(0, frac * circumference);
              const dashOffset = -cumulative * circumference;
              cumulative += frac;
              const isHov = hoveredIdx === i;

              return (
                <circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHov ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${dashLen} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="transition-all duration-300 cursor-pointer"
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="text-lg font-extrabold text-[#1D2433] tabular-nums tracking-tight">
              {hoveredIdx !== null
                ? showPercent
                  ? `${Math.round((segments[hoveredIdx].value / total) * 100)}%`
                  : segments[hoveredIdx].value
                : centerValue}
            </span>
            <span className="text-[10px] font-medium text-[#8A94A6] mt-0.5 max-w-[85px] leading-tight">
              {hoveredIdx !== null ? segments[hoveredIdx].label : centerSubtitle}
            </span>
          </div>
        </div>
      </div>

      {/* Compact 2-column square legend */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-3 mt-2 border-t border-[#F1F4F9]">
        {segments.map((seg, i) => {
          const pct = Math.round(((seg.value || 0) / total) * 100);
          return (
            <div
              key={i}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex items-center justify-between text-xs cursor-pointer rounded px-1 py-0.5 hover:bg-[#F7F9FC]"
            >
              <div className="flex items-center gap-2 truncate">
                <span className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0" style={{ backgroundColor: seg.color }}></span>
                <span className="text-[#64748B] truncate text-[11px]">{seg.label}</span>
              </div>
              <span className="font-bold text-[#1D2433] tabular-nums text-[11px] ml-1">
                {showPercent ? `${pct}%` : seg.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Horizontal Segmented Stacked Progress Bars with inline number pills & PNG/JPEG download
 */
export function SegmentedHorizontalBars({
  title,
  rows = [],
  showPercent = false,
  legendSeries = [],
  tierLabels = { pass: 'Strong Pass', fail: 'At-Risk / Fail', borderline: 'Borderline' }
}) {
  const cardRef = useRef(null);

  return (
    <div ref={cardRef} className="sa-card p-5 flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="text-sm font-bold text-[#1D2433]">{title}</h4>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#525E75]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#49C98E]"></span>
              {tierLabels.pass}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#EE786A]"></span>
              {tierLabels.fail}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#F5A479]"></span>
              {tierLabels.borderline}
            </span>
          </div>
        </div>
        <ChartExportButtons targetRef={cardRef} filenameBase={title} />
      </div>

      {/* Sub-legend for row identifiers */}
      {legendSeries.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 mb-4 text-[11px] font-medium text-[#525E75]">
          {legendSeries.map((item, i) => (
            <span key={i} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: item.color }}></span>
              {item.label}
            </span>
          ))}
        </div>
      )}

      {/* Bars */}
      <div className="space-y-4 my-auto">
        {rows.map((row, idx) => {
          const total = Math.max(1, row.total || (row.pass + row.fail + row.borderline));
          const pPct = (row.pass / total) * 100;
          const fPct = (row.fail / total) * 100;
          const bPct = (row.borderline / total) * 100;

          const formatVal = (cnt) => showPercent ? `${Math.round((cnt / total) * 100)}%` : cnt;

          return (
            <div key={idx} className="flex items-center gap-3">
              <div className="w-28 flex items-center gap-2 flex-shrink-0">
                <span className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0" style={{ backgroundColor: row.color || '#8574F7' }}></span>
                <span className="text-[11px] font-semibold text-[#525E75] truncate" title={row.label}>{row.label}</span>
              </div>

              <div className="flex-1 h-4 rounded-full bg-[#EFF2F8] overflow-hidden flex items-center p-0.5 gap-0.5">
                {pPct > 0 && (
                  <div
                    style={{ width: `${pPct}%` }}
                    className="h-full bg-[#49C98E] rounded-l-full flex items-center justify-center transition-all duration-500 relative"
                    title={`${tierLabels.pass}: ${row.pass}`}
                  >
                    {pPct > 10 && (
                      <span className="px-1.5 py-0.2 rounded bg-white/95 text-[#1D2433] text-[9px] font-bold shadow-sm tabular-nums leading-tight">
                        {formatVal(row.pass)}
                      </span>
                    )}
                  </div>
                )}
                {fPct > 0 && (
                  <div
                    style={{ width: `${fPct}%` }}
                    className="h-full bg-[#EE786A] flex items-center justify-center transition-all duration-500"
                    title={`${tierLabels.fail}: ${row.fail}`}
                  >
                    {fPct > 10 && (
                      <span className="px-1.5 py-0.2 rounded bg-white/95 text-[#1D2433] text-[9px] font-bold shadow-sm tabular-nums leading-tight">
                        {formatVal(row.fail)}
                      </span>
                    )}
                  </div>
                )}
                {bPct > 0 && (
                  <div
                    style={{ width: `${bPct}%` }}
                    className="h-full bg-[#F5A479] rounded-r-full flex items-center justify-center transition-all duration-500"
                    title={`${tierLabels.borderline}: ${row.borderline}`}
                  >
                    {bPct > 10 && (
                      <span className="px-1.5 py-0.2 rounded bg-white/95 text-[#1D2433] text-[9px] font-bold shadow-sm tabular-nums leading-tight">
                        {formatVal(row.borderline)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <span className="w-12 text-right text-[11px] font-bold text-[#1D2433] tabular-nums">
                {showPercent ? '100%' : total}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Vertical Stacked Column Track Groups with PNG/JPEG download
 */
export function VerticalStackedColumnGroups({
  title,
  groups = [],
  showPercent = false,
  tierLabels = { pass: 'Strong Pass', fail: 'Fail / At-Risk', borderline: 'Borderline' }
}) {
  const cardRef = useRef(null);

  return (
    <div ref={cardRef} className="sa-card p-5 flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="text-sm font-bold text-[#1D2433]">{title}</h4>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#525E75]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#49C98E]"></span>
              {tierLabels.pass}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#EE786A]"></span>
              {tierLabels.fail}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#F5A479]"></span>
              {tierLabels.borderline}
            </span>
          </div>
        </div>
        <ChartExportButtons targetRef={cardRef} filenameBase={title} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {groups.map((grp, gIdx) => {
          const maxColTotal = Math.max(1, ...grp.columns.map(c => c.total || 1));
          return (
            <div key={gIdx} className="sa-card-sub p-3.5 flex flex-col items-center">
              <span className="text-xs font-bold text-[#1D2433] mb-3 truncate max-w-full">{grp.stage}</span>
              <div className="flex items-end justify-around w-full gap-2 h-36 px-1">
                {grp.columns.map((col, cIdx) => {
                  const total = Math.max(1, col.total || (col.low_risk + col.moderate_risk + col.high_risk));
                  const barHeightPct = Math.max(25, Math.round((total / maxColTotal) * 100));
                  const passH = (col.low_risk / total) * 100;
                  const failH = (col.high_risk / total) * 100;
                  const modH = (col.moderate_risk / total) * 100;

                  const groupColors = ['#8574F7', '#5267F2', '#F5A479'];

                  const fmt = (v) => showPercent ? `${Math.round((v / total) * 100)}%` : v;

                  return (
                    <div key={cIdx} className="flex flex-col items-center flex-1 h-full justify-end">
                      <span className="text-[10px] font-bold text-[#525E75] mb-1 tabular-nums">
                        {showPercent ? '100%' : total}
                      </span>
                      <div className="w-7 flex-1 rounded-lg bg-[#EFF2F8] flex flex-col justify-end overflow-hidden p-0.5">
                        <div
                          style={{ height: `${barHeightPct}%` }}
                          className="w-full flex flex-col-reverse gap-0.5 rounded-md overflow-hidden"
                        >
                          {passH > 0 && (
                            <div
                              style={{ height: `${passH}%` }}
                              className="w-full bg-[#49C98E] flex items-center justify-center text-[9px] font-bold text-white tabular-nums"
                              title={`${tierLabels.pass}: ${col.low_risk}`}
                            >
                              {passH > 18 ? fmt(col.low_risk) : ''}
                            </div>
                          )}
                          {failH > 0 && (
                            <div
                              style={{ height: `${failH}%` }}
                              className="w-full bg-[#EE786A] flex items-center justify-center text-[9px] font-bold text-white tabular-nums"
                              title={`${tierLabels.fail}: ${col.high_risk}`}
                            >
                              {failH > 18 ? fmt(col.high_risk) : ''}
                            </div>
                          )}
                          {modH > 0 && (
                            <div
                              style={{ height: `${modH}%` }}
                              className="w-full bg-[#F5A479] flex items-center justify-center text-[9px] font-bold text-white tabular-nums"
                              title={`${tierLabels.borderline}: ${col.moderate_risk}`}
                            >
                              {modH > 18 ? fmt(col.moderate_risk) : ''}
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#64748B]"
                        title={`Tier: ${col.group}`}
                      >
                        <span className="w-1.5 h-1.5 rounded-sm" style={{ backgroundColor: groupColors[cIdx % 3] }}></span>
                        {col.group}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Pure SVG Spider / Radar Benchmark Chart with PNG/JPEG download
 */
export function RadarBenchmarkChart({
  title,
  studentLabel = 'Selected Student',
  benchmarkLabel = 'Cohort Benchmark',
  axes = []
}) {
  const cardRef = useRef(null);
  const [hoveredAxis, setHoveredAxis] = useState(null);
  const size = 270;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 82;
  const levels = [25, 50, 75, 100];
  const n = axes.length || 5;

  const getPoint = (idx, valuePct) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, valuePct)) / 100) * radius;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      angle
    };
  };

  const toPolygonPoints = (key) =>
    axes
      .map((a, i) => {
        const pt = getPoint(i, a[key] || 0);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <div ref={cardRef} className="sa-card p-5 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <h4 className="text-sm font-bold text-[#1D2433]">{title}</h4>
          <div className="flex items-center gap-3 text-[11px] font-medium text-[#525E75] mt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#5267F2]/30 border-2 border-[#5267F2]"></span>
              {benchmarkLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#EE786A]/30 border-2 border-[#EE786A]"></span>
              {studentLabel}
            </span>
          </div>
        </div>
        <ChartExportButtons targetRef={cardRef} filenameBase={title} />
      </div>

      <div className="flex items-center justify-center relative">
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[295px] h-auto overflow-visible">
          {levels.map((lvl, lIdx) => {
            const pts = Array.from({ length: n })
              .map((_, i) => {
                const p = getPoint(i, lvl);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={lIdx}
                points={pts}
                fill="none"
                stroke="#E5EAF3"
                strokeWidth="1"
              />
            );
          })}

          {axes.map((ax, i) => {
            const outer = getPoint(i, 100);
            const labelPt = getPoint(i, 124);
            return (
              <g key={i}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke="#E5EAF3"
                  strokeWidth="1"
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-[#64748B] text-[9.5px] font-medium select-none"
                >
                  {ax.label}
                </text>
              </g>
            );
          })}

          {axes.length > 0 && (
            <polygon
              points={toPolygonPoints('benchmark')}
              fill="rgba(82, 103, 242, 0.22)"
              stroke="#5267F2"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )}

          {axes.length > 0 && (
            <polygon
              points={toPolygonPoints('student')}
              fill="rgba(238, 120, 106, 0.28)"
              stroke="#EE786A"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )}

          {axes.map((ax, i) => {
            const bPt = getPoint(i, ax.benchmark);
            const sPt = getPoint(i, ax.student);
            return (
              <g
                key={i}
                onMouseEnter={() => setHoveredAxis(ax)}
                onMouseLeave={() => setHoveredAxis(null)}
                className="cursor-pointer"
              >
                <circle cx={bPt.x} cy={bPt.y} r="3" fill="#5267F2" stroke="#FFF" strokeWidth="1" />
                <circle cx={sPt.x} cy={sPt.y} r="3.5" fill="#EE786A" stroke="#FFF" strokeWidth="1" />
              </g>
            );
          })}
        </svg>

        {hoveredAxis && (
          <div className="absolute bottom-1 right-1 bg-white border border-[#E5EAF3] shadow-card rounded-xl px-3 py-2 text-[11px] pointer-events-none">
            <div className="font-bold text-[#1D2433] mb-0.5">{hoveredAxis.label}</div>
            <div className="flex items-center gap-3">
              <span className="text-[#EE786A] font-semibold">Record: {hoveredAxis.student}%</span>
              <span className="text-[#5267F2] font-semibold">Benchmark: {hoveredAxis.benchmark}%</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
