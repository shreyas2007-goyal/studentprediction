import React from 'react';
import {
  Trophy,
  CheckCircle2,
  Hourglass,
  Database,
  LayoutDashboard,
  FolderPlus,
  Sparkles,
  LineChart,
  FlaskConical,
  Target,
  Table2,
  History,
  Cpu,
  Image
} from 'lucide-react';

export default function LeftProfileColumn({
  activeTab,
  setActiveTab,
  stats,
  mlState,
  recordsList = [],
  selectedRecord,
  onSelectRecord
}) {
  const isBuiltin = mlState?.is_builtin !== false;
  const datasetName = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';
  const totalRows = mlState?.total_students || stats?.totalStudents || 395;
  const passPct = mlState?.pass_pct ?? 67.1;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
    { id: 'datasets', label: 'Add / Switch Dataset', icon: FolderPlus },
    { id: 'cleaning', label: 'Data Cleaning', icon: Sparkles },
    { id: 'analytics', label: 'Exploratory Analysis', icon: LineChart },
    { id: 'images', label: 'Chart Image Studio', icon: Image },
    { id: 'modellab', label: 'ML Training Lab', icon: FlaskConical },
    { id: 'predictor', label: 'Outcome Predictor', icon: Target },
    { id: 'students', label: 'Dataset Records', icon: Table2, count: totalRows },
    { id: 'history', label: 'Prediction Log', icon: History, count: stats?.totalPredictions },
  ];

  // Active Inspected Record Details
  const rec = selectedRecord || {};
  const recIndex = recordsList.indexOf(rec) >= 0 ? recordsList.indexOf(rec) : 0;
  const rawName = rec.name || rec.Student_Name;
  const rawId = rec.student_id || rec.Student_ID;
  const displayName = rawName ? rawName : `Record #${recIndex + 1}`;

  const displayId = rawId
    ? rawId
    : `${isBuiltin ? (datasetName === 'Portuguese' ? 'POR' : 'MAT') : 'REC'}-${String(recIndex + 1).padStart(4, '0')}`;

  const displaySubtitle = isBuiltin
    ? (rec.school === 'MS' ? 'Mousinho da Silveira' : 'Gabriel Pereira School')
    : rec.Academic_Year
    ? `Year ${rec.Academic_Year} · Sem ${rec.Current_Semester || 1} (${rec.Section || 'A'})`
    : `${datasetName} (${mlState?.columns_list?.length || 0} columns)`;

  const targetVal = rec[targetCol] ?? mlState?.avg_grade ?? '--';
  const isPositive = mlState?.target_type === 'categorical'
    ? String(targetVal) === String(mlState?.positive_label)
    : Number(targetVal) >= Number(mlState?.cutoff ?? 10);

  const initials = rawName
    ? String(rawName).split(/[\s_]+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : `R${recIndex + 1}`;

  // Compute record rank inside loaded slice or dataset
  const numericVals = recordsList
    .map(r => Number(r[targetCol]))
    .filter(v => !isNaN(v))
    .sort((a, b) => b - a);
  const recNumVal = Number(targetVal);
  const rankIdx = !isNaN(recNumVal) && numericVals.length > 0
    ? Math.max(1, numericVals.indexOf(recNumVal) + 1)
    : 1;
  const scaledRank = numericVals.length > 0
    ? Math.min(totalRows, Math.max(1, Math.round((rankIdx / numericVals.length) * totalRows)))
    : 1;

  return (
    <aside className="w-full lg:w-[290px] flex-shrink-0 space-y-4 select-none">
      {/* 1. PROFILE / ACTIVE WORKSPACE CARD */}
      <div className="sa-card overflow-hidden">
        <div
          className="h-24 relative"
          style={{ background: 'linear-gradient(135deg, #6278FA 0%, #4A5EE5 100%)' }}
        >
          <div className="absolute right-3 top-2 w-12 h-12 rounded-full bg-white/10"></div>
          <div className="absolute left-4 bottom-2 w-8 h-8 rounded-full bg-white/10"></div>
        </div>

        <div className="px-5 pb-5 -mt-10 relative flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-full border-4 border-white shadow-md bg-gradient-to-br from-[#FDE6DE] to-[#E8EBFC] flex items-center justify-center text-xl font-extrabold text-[#4A5EE5]">
            {initials}
          </div>

          <h3 className="mt-3 text-base font-bold text-[#1D2433] tracking-tight truncate max-w-full">
            {displayName}
          </h3>
          <p className="text-[11px] font-medium text-[#8A94A6] mt-0.5 truncate max-w-full">
            {displaySubtitle}
          </p>

          <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#525E75]">
            <Database className="w-3 h-3 text-[#8A94A6]" />
            <span>{datasetName}</span>
          </div>

          {recordsList.length > 0 && (
            <div className="mt-3 w-full">
              <select
                aria-label="Inspect Record"
                value={recordsList.indexOf(rec) >= 0 ? recordsList.indexOf(rec) : 0}
                onChange={(e) => {
                  const item = recordsList[Number(e.target.value)];
                  if (item && onSelectRecord) onSelectRecord(item);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF3] text-[11px] font-semibold text-[#4A5EE5] focus:outline-none focus:border-[#5267F2] cursor-pointer"
              >
                {recordsList.slice(0, 40).map((row, idx) => {
                  const rowName = row.name || row.Student_Name;
                  const rowId = row.student_id || row.Student_ID || `#${idx + 1}`;
                  const rowLabel = rowName
                    ? `${rowId} — ${rowName}`
                    : `Record #${idx + 1} (${targetCol}: ${row[targetCol] ?? '--'})`;
                  return (
                    <option key={idx} value={idx}>
                      Inspect: {rowLabel}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* 2x2 Hairline Metadata Grid */}
          <div className="mt-4 pt-3 border-t border-[#EDF1F7] w-full grid grid-cols-2 divide-x divide-[#EDF1F7]">
            <div className="pb-2.5 pr-2 text-center border-b border-[#EDF1F7]">
              <p className="text-[10px] text-[#8A94A6] font-medium">Record Ref</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5 tabular-nums truncate">{displayId}</p>
            </div>
            <div className="pb-2.5 pl-2 text-center border-b border-[#EDF1F7]">
              <p className="text-[10px] text-[#8A94A6] font-medium">Target Col</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5 truncate">{targetCol}</p>
            </div>
            <div className="pt-2.5 pr-2 text-center">
              <p className="text-[10px] text-[#8A94A6] font-medium">Cutoff Rule</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5 truncate">
                {mlState?.positive_label || '≥ 10'}
              </p>
            </div>
            <div className="pt-2.5 pl-2 text-center">
              <p className="text-[10px] text-[#8A94A6] font-medium">Data Status</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5">
                {mlState?.is_cleaned ? 'Cleaned' : 'Raw'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 2. THREE DIAGONAL TWO-TONE PASTEL KPI CARDS */}
      <div className="space-y-3">
        <div className="pastel-kpi-lavender rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#8574F7] flex items-center justify-center text-white flex-shrink-0 shadow-sm">
            <Trophy className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1 tabular-nums">
              <span className="text-xl font-extrabold text-[#1D2433]">{scaledRank}</span>
              <span className="text-xs font-semibold text-[#7E88A0]">/{totalRows}</span>
            </div>
            <p className="text-[11px] font-medium text-[#525E75]">Dataset Standing Rank</p>
          </div>
        </div>

        <div className="pastel-kpi-mint rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#41C787] flex items-center justify-center text-white flex-shrink-0 shadow-sm">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1 tabular-nums">
              <span className="text-xl font-extrabold text-[#1D2433]">{String(targetVal)}</span>
              {isBuiltin && <span className="text-xs font-semibold text-[#6F8278]">/20</span>}
            </div>
            <p className="text-[11px] font-medium text-[#525E75]">
              {targetCol} ({isPositive ? 'Positive Class' : 'At-Risk Class'})
            </p>
          </div>
        </div>

        <div className="pastel-kpi-coral rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#EE786A] flex items-center justify-center text-white flex-shrink-0 shadow-sm">
            <Hourglass className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1 tabular-nums">
              <span className="text-xl font-extrabold text-[#1D2433]">{passPct}%</span>
              <span className="text-xs font-semibold text-[#8A716C]">· {mlState?.features_list?.length || 0} cols</span>
            </div>
            <p className="text-[11px] font-medium text-[#525E75]">Positive Class Rate</p>
          </div>
        </div>
      </div>

      {/* 3. CLEAN WORKSPACE NAVIGATION */}
      <div className="sa-card p-3 space-y-1">
        <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8A94A6]">
          Workspace Navigation
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#EEF0FE] text-[#5267F2] shadow-sm'
                  : 'text-[#525E75] hover:bg-[#F7F9FC] hover:text-[#1D2433]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#5267F2]' : 'text-[#8A94A6]'}`} />
                <span>{item.label}</span>
              </div>
              {item.count !== undefined && (
                <span className="text-[10px] font-semibold text-[#8A94A6] tabular-nums">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-2.5 mt-2 border-t border-[#EDF1F7] px-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="inline-flex items-center gap-1.5 text-[#64748B]">
              <Database className="w-3 h-3 text-[#8574F7]" />
              {stats?.dbStatus?.isConnected ? 'MongoDB' : 'Doc Store'}
            </span>
            <span className="font-semibold text-[#41C787]">Connected</span>
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span className="inline-flex items-center gap-1.5 text-[#64748B]">
              <Cpu className="w-3 h-3 text-[#5267F2]" />
              ML Pipeline Server
            </span>
            <span className="font-semibold text-[#41C787]">Online</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
