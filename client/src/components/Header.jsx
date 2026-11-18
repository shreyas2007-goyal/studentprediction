import React from 'react';
import { BookOpen, FileDown, Table } from 'lucide-react';

export default function Header({ activeCohort, onCohortSwitch, title, subtitle }) {
  const handlePdfExport = () => {
    window.open('/api/ml/export/pdf', '_blank');
  };

  const handleExcelExport = () => {
    window.open('/api/ml/export/excel', '_blank');
  };

  return (
    <header className="h-16 px-8 border-b border-white/5 flex items-center justify-between bg-[#0a0e17]/80 backdrop-blur-md sticky top-0 z-20">
      <div>
        <h2 className="text-lg font-bold text-white tracking-tight">{title}</h2>
        {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-3">
        {/* Cohort Selector Pill */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-white/10 text-xs">
          <button
            onClick={() => onCohortSwitch('Mathematics')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all duration-200 flex items-center gap-1.5 ${
              activeCohort === 'Mathematics'
                ? 'bg-cyan-500 text-slate-950 font-semibold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Math (N=395)
          </button>
          <button
            onClick={() => onCohortSwitch('Portuguese')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all duration-200 flex items-center gap-1.5 ${
              activeCohort === 'Portuguese'
                ? 'bg-cyan-500 text-slate-950 font-semibold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Portuguese (N=649)
          </button>
        </div>

        {/* Quick Report Downloads */}
        <div className="flex items-center gap-2">
          <button
            onClick={handlePdfExport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-slate-300 transition-all"
            title="Download Institutional PDF Report"
          >
            <FileDown className="w-3.5 h-3.5 text-rose-400" />
            PDF Report
          </button>
          <button
            onClick={handleExcelExport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-slate-300 transition-all"
            title="Download Multi-Sheet Excel Dataset"
          >
            <Table className="w-3.5 h-3.5 text-emerald-400" />
            Excel Data
          </button>
        </div>
      </div>
    </header>
  );
}
