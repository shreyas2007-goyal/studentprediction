import React from 'react';
import { Code2, ArrowLeft, ArrowRight, FileDown, Table } from 'lucide-react';
import { ProgressCircleMini } from './Charts';

const WORKFLOW_ORDER = [
  { id: 'dashboard', label: 'Executive Analytics Dashboard' },
  { id: 'predictor', label: 'Early Warning Predictor (XAI)' },
  { id: 'students', label: 'Student Cohort Directory' },
  { id: 'cleaning', label: 'Data Cleaning & Preprocessing' },
  { id: 'analytics', label: 'Exploratory Data Analysis' },
  { id: 'modellab', label: 'ML Algorithm & Fairness Lab' },
  { id: 'history', label: 'Prediction Audit History' },
  { id: 'about', label: 'Academic Theory & Viva FAQ' },
];

export default function TopBar({
  activeTab,
  setActiveTab,
  activeCohort,
  onCohortSwitch,
  passRate = 67,
  pageTitle
}) {
  const currentIndex = WORKFLOW_ORDER.findIndex(w => w.id === activeTab);
  const currentStep = WORKFLOW_ORDER[currentIndex] || WORKFLOW_ORDER[0];
  const progressPct = Math.round(((currentIndex + 1) / WORKFLOW_ORDER.length) * 100);

  const handlePrev = () => {
    const prevIdx = (currentIndex - 1 + WORKFLOW_ORDER.length) % WORKFLOW_ORDER.length;
    setActiveTab(WORKFLOW_ORDER[prevIdx].id);
  };

  const handleNext = () => {
    const nextIdx = (currentIndex + 1) % WORKFLOW_ORDER.length;
    setActiveTab(WORKFLOW_ORDER[nextIdx].id);
  };

  return (
    <header className="sa-card px-5 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
      {/* Left: Welcome Back Eyebrow + Crisp Title */}
      <div>
        <p className="text-xs font-semibold text-[#8A94A6]">Welcome Back!</p>
        <h1 className="text-xl font-extrabold text-[#1D2433] tracking-tight">{pageTitle}</h1>
      </div>

      {/* Right: Track Switcher + Active Module Stepper Pill Card matching mockup */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Cohort Toggle Pill */}
        <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-xs">
          <button
            onClick={() => onCohortSwitch('Mathematics')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
              activeCohort === 'Mathematics'
                ? 'bg-white text-[#5267F2] shadow-sm'
                : 'text-[#64748B] hover:text-[#1D2433]'
            }`}
          >
            Math (395)
          </button>
          <button
            onClick={() => onCohortSwitch('Portuguese')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
              activeCohort === 'Portuguese'
                ? 'bg-white text-[#5267F2] shadow-sm'
                : 'text-[#64748B] hover:text-[#1D2433]'
            }`}
          >
            Portuguese (649)
          </button>
        </div>

        {/* Active Stepper Track Card (Matches "<> Java Fullstack Developer | 90% | Continue | ← →") */}
        <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#F9FAFD] border border-[#EAEFF6]">
          <div className="w-8 h-8 rounded-lg bg-[#5267F2] text-white flex items-center justify-center flex-shrink-0 shadow-sm">
            <Code2 className="w-4 h-4" />
          </div>
          <div className="hidden sm:block pr-1">
            <p className="text-xs font-bold text-[#1D2433] leading-tight">
              {currentStep.label}
            </p>
            <p className="text-[10px] font-medium text-[#8A94A6]">
              Module {currentIndex + 1} of {WORKFLOW_ORDER.length} · Pass {passRate}%
            </p>
          </div>

          <ProgressCircleMini percent={progressPct} size={34} color="#49C98E" />

          <button
            onClick={() => setActiveTab(activeTab === 'predictor' ? 'modellab' : 'predictor')}
            className="px-3.5 py-1.5 rounded-lg bg-[#5267F2] hover:bg-[#4356E0] text-white text-xs font-bold transition-all shadow-sm"
          >
            {activeTab === 'predictor' ? 'ML Lab' : 'Predict'}
          </button>

          <div className="flex items-center gap-1">
            <button
              onClick={handlePrev}
              className="w-7 h-7 rounded-full border border-[#E5EAF3] bg-white hover:bg-[#F4F6FA] flex items-center justify-center text-[#525E75] transition-colors"
              title="Previous Module"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleNext}
              className="w-7 h-7 rounded-full border border-[#E5EAF3] bg-white hover:bg-[#F4F6FA] flex items-center justify-center text-[#525E75] transition-colors"
              title="Next Module"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Report Export Icons */}
        <div className="flex items-center gap-1.5">
          <a
            href="/api/ml/export/pdf"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white border border-[#E5EAF3] hover:border-[#EE786A] text-[11px] font-semibold text-[#525E75] hover:text-[#D95344] transition-all"
            title="Export PDF Executive Report"
          >
            <FileDown className="w-3.5 h-3.5 text-[#EE786A]" />
            PDF
          </a>
          <a
            href="/api/ml/export/excel"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white border border-[#E5EAF3] hover:border-[#49C98E] text-[11px] font-semibold text-[#525E75] hover:text-[#289E68] transition-all"
            title="Export Excel Workbook"
          >
            <Table className="w-3.5 h-3.5 text-[#49C98E]" />
            Excel
          </a>
        </div>
      </div>
    </header>
  );
}
