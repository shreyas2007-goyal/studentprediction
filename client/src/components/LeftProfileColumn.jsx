import React from 'react';
import {
  Trophy,
  CheckCircle2,
  Hourglass,
  Send,
  LayoutDashboard,
  BrainCircuit,
  Users,
  Sparkles,
  LineChart,
  FlaskConical,
  History,
  Info,
  Database,
  Cpu
} from 'lucide-react';

export default function LeftProfileColumn({
  activeTab,
  setActiveTab,
  stats,
  studentsList = [],
  selectedStudent,
  onSelectStudent
}) {
  const navItems = [
    { id: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard },
    { id: 'predictor', label: 'Early Warning Predictor', icon: BrainCircuit, badge: 'XAI' },
    { id: 'students', label: 'Student Directory', icon: Users, count: stats?.totalStudents },
    { id: 'cleaning', label: 'Data Cleaning & Prep', icon: Sparkles },
    { id: 'analytics', label: 'Exploratory EDA', icon: LineChart },
    { id: 'modellab', label: 'ML Algorithm Lab', icon: FlaskConical },
    { id: 'history', label: 'Prediction Audit Log', icon: History, count: stats?.totalPredictions },
    { id: 'about', label: 'Academic & Viva FAQ', icon: Info },
  ];

  // Active Student Identity Details
  const sName = selectedStudent?.name || 'Liam Silva';
  const sId = selectedStudent?.student_id || 'MAT-0001';
  const sSchool = selectedStudent?.school === 'MS' ? 'Mousinho da Silveira' : 'Gabriel Pereira School';
  const sCohort = selectedStudent?.cohort || 'Mathematics';
  const sG3 = selectedStudent?.G3 ?? selectedStudent?.predicted_g3 ?? 14;
  const sAbsences = selectedStudent?.absences ?? 4;
  const sFailures = selectedStudent?.failures ?? 0;
  const cohortTotal = sCohort === 'Portuguese' ? (stats?.porCount || 649) : (stats?.mathCount || 395);

  // Compute an interpretable rank inside cohort from G3
  const estimatedRank = Math.max(
    1,
    Math.min(cohortTotal, Math.round(((20 - Number(sG3)) / 20) * cohortTotal) + 1)
  );

  const initials = sName
    .split(' ')
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside className="w-full lg:w-[290px] flex-shrink-0 space-y-4 select-none">
      {/* 1. SIGNATURE STUDENT PROFILE CARD (Cobalt curved header + avatar + 2x2 grid) */}
      <div className="sa-card overflow-hidden">
        {/* Top Cobalt-Indigo Gradient Header */}
        <div
          className="h-24 relative"
          style={{
            background: 'linear-gradient(135deg, #6278FA 0%, #4A5EE5 100%)'
          }}
        >
          {/* Decorative soft circles */}
          <div className="absolute right-3 top-2 w-12 h-12 rounded-full bg-white/10"></div>
          <div className="absolute left-4 bottom-2 w-8 h-8 rounded-full bg-white/10"></div>
        </div>

        {/* Overlapping Circular Student Avatar */}
        <div className="px-5 pb-5 -mt-10 relative flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-full border-4 border-white shadow-md bg-gradient-to-br from-[#FDE6DE] to-[#E8EBFC] flex items-center justify-center text-xl font-extrabold text-[#4A5EE5]">
            {initials}
          </div>

          <h3 className="mt-3 text-base font-bold text-[#1D2433] tracking-tight">{sName}</h3>
          <p className="text-[11px] font-medium text-[#8A94A6] mt-0.5">{sSchool}</p>

          <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#525E75]">
            <Send className="w-3 h-3 text-[#8A94A6]" />
            <span>{sId.toLowerCase()}@edu.analytics</span>
          </div>

          {/* Student Switcher Dropdown */}
          {studentsList.length > 0 && (
            <div className="mt-3 w-full">
              <select
                aria-label="Inspect Student Profile"
                value={sId}
                onChange={(e) => {
                  const found = studentsList.find(st => st.student_id === e.target.value);
                  if (found && onSelectStudent) onSelectStudent(found);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF3] text-[11px] font-semibold text-[#4A5EE5] focus:outline-none focus:border-[#5267F2] cursor-pointer"
              >
                {studentsList.slice(0, 40).map(st => (
                  <option key={st.student_id} value={st.student_id}>
                    Inspect: {st.student_id} — {st.name} (G3: {st.G3 ?? st.predicted_g3})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 2x2 Hairline Metadata Grid matching screenshot */}
          <div className="mt-4 pt-3 border-t border-[#EDF1F7] w-full grid grid-cols-2 divide-x divide-[#EDF1F7]">
            <div className="pb-2.5 pr-2 text-center border-b border-[#EDF1F7]">
              <p className="text-[10px] text-[#8A94A6] font-medium">Student ID</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5 tabular-nums">{sId}</p>
            </div>
            <div className="pb-2.5 pl-2 text-center border-b border-[#EDF1F7]">
              <p className="text-[10px] text-[#8A94A6] font-medium">Cohort</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5">{sCohort}</p>
            </div>
            <div className="pt-2.5 pr-2 text-center">
              <p className="text-[10px] text-[#8A94A6] font-medium">Target Grade</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5">G3 ≥ 10 Pass</p>
            </div>
            <div className="pt-2.5 pl-2 text-center">
              <p className="text-[10px] text-[#8A94A6] font-medium">Study Level</p>
              <p className="text-xs font-bold text-[#1D2433] mt-0.5">
                Lvl {selectedStudent?.studytime || 2} · {selectedStudent?.sex || 'F'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 2. THREE SIGNATURE DIAGONAL TWO-TONE PASTEL KPI CARDS */}
      <div className="space-y-3">
        {/* Card 1: Lavender Rank */}
        <div className="pastel-kpi-lavender rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#8574F7] flex items-center justify-center text-white flex-shrink-0 shadow-sm">
            <Trophy className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1 tabular-nums">
              <span className="text-xl font-extrabold text-[#1D2433]">{estimatedRank}</span>
              <span className="text-xs font-semibold text-[#7E88A0]">/{cohortTotal}</span>
            </div>
            <p className="text-[11px] font-medium text-[#525E75]">Cohort Standing Rank</p>
          </div>
        </div>

        {/* Card 2: Mint Green Predicted / Final Grade */}
        <div className="pastel-kpi-mint rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#41C787] flex items-center justify-center text-white flex-shrink-0 shadow-sm">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1 tabular-nums">
              <span className="text-xl font-extrabold text-[#1D2433]">{sG3}</span>
              <span className="text-xs font-semibold text-[#6F8278]">/20</span>
            </div>
            <p className="text-[11px] font-medium text-[#525E75]">
              Final Grade ({Number(sG3) >= 10 ? 'Pass Status' : 'At-Risk Fail'})
            </p>
          </div>
        </div>

        {/* Card 3: Coral Peach Absences & Failures */}
        <div className="pastel-kpi-coral rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#EE786A] flex items-center justify-center text-white flex-shrink-0 shadow-sm">
            <Hourglass className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1 tabular-nums">
              <span className="text-xl font-extrabold text-[#1D2433]">{sAbsences} d</span>
              <span className="text-xs font-semibold text-[#8A716C]">· {sFailures} fail</span>
            </div>
            <p className="text-[11px] font-medium text-[#525E75]">Absences & Prior Failures</p>
          </div>
        </div>
      </div>

      {/* 3. COMPACT ACADEMIC MODULES NAVIGATION CARD */}
      <div className="sa-card p-3 space-y-1">
        <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8A94A6]">
          Academic ML Modules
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
              {item.badge && (
                <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-[#5267F2] text-white">
                  {item.badge}
                </span>
              )}
              {item.count !== undefined && (
                <span className="text-[10px] font-semibold text-[#8A94A6] tabular-nums">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        {/* Compact Status Footer */}
        <div className="pt-2.5 mt-2 border-t border-[#EDF1F7] px-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="inline-flex items-center gap-1.5 text-[#64748B]">
              <Database className="w-3 h-3 text-[#8574F7]" />
              {stats?.dbStatus?.isConnected ? 'MongoDB' : 'Doc Store'}
            </span>
            <span className="font-semibold text-[#41C787]">● Connected</span>
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span className="inline-flex items-center gap-1.5 text-[#64748B]">
              <Cpu className="w-3 h-3 text-[#5267F2]" />
              Scikit-Learn FastAPI
            </span>
            <span className="font-semibold text-[#41C787]">● Online</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
