import React, { useState } from 'react';
import { Code2, ArrowLeft, ArrowRight, FolderPlus, LogOut, Shuffle, Upload } from 'lucide-react';
import { ProgressCircleMini } from './Charts';
import BrandLogo from './BrandLogo';

const WORKFLOW_ORDER = [
  { id: 'dashboard', label: 'Dashboard Overview' },
  { id: 'datasets', label: 'Add / Switch Dataset' },
  { id: 'cleaning', label: 'Data Cleaning Pipeline' },
  { id: 'analytics', label: 'Exploratory Analysis' },
  { id: 'images', label: 'Chart Image Studio' },
  { id: 'modellab', label: 'ML Training Lab' },
  { id: 'predictor', label: 'Outcome Predictor' },
  { id: 'students', label: 'Dataset Records' },
  { id: 'history', label: 'Prediction Log' },
];

export default function TopBar({
  activeTab,
  setActiveTab,
  datasetsCatalog = [],
  activeDatasetId,
  onDatasetSwitch,
  onPickRandom,
  onQuickUpload,
  passRate = 67,
  pageTitle,
  currentUser,
  onLogout
}) {
  const [quickUploading, setQuickUploading] = useState(false);
  const currentIndex = WORKFLOW_ORDER.findIndex(w => w.id === activeTab);
  const currentStep = WORKFLOW_ORDER[currentIndex >= 0 ? currentIndex : 0];
  const progressPct = Math.round((((currentIndex >= 0 ? currentIndex : 0) + 1) / WORKFLOW_ORDER.length) * 100);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onQuickUpload) return;
    setQuickUploading(true);
    try {
      await onQuickUpload(file);
    } finally {
      setQuickUploading(false);
    }
  };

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
      <div className="flex items-center gap-3">
        <BrandLogo size="md" showSubtitle={false} className="hidden sm:inline-flex" />
        <div className="sm:border-l sm:border-[#EDF1F7] sm:pl-3">
          <p className="text-[11px] font-semibold text-[#8A94A6]">Student Performance Analytics</p>
          <h1 className="text-xl font-extrabold text-[#1D2433] tracking-tight">{pageTitle}</h1>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {/* Dynamic Multi-Dataset Selector + Random Pick + Quick Upload + Manage DB */}
        <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-xs">
          <select
            aria-label="Active Database"
            value={activeDatasetId || 'Mathematics'}
            onChange={(e) => onDatasetSwitch(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-white text-[#5267F2] font-bold border border-[#E5EAF3] focus:outline-none cursor-pointer max-w-[200px]"
          >
            {datasetsCatalog.map(ds => (
              <option key={ds.id} value={ds.id}>
                {ds.name} ({ds.rows}) {ds.is_trained ? '✓' : ''}
              </option>
            ))}
          </select>

          {onQuickUpload && (
            <label
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold transition-all cursor-pointer"
              title="Upload your own CSV, Excel (.xlsx), Word (.docx), or TXT dataset to run on this app"
            >
              <Upload className="w-3.5 h-3.5" />
              {quickUploading ? 'Loading...' : 'Upload CSV'}
              <input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xls,.docx"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}

          {onPickRandom && (
            <button
              onClick={onPickRandom}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] font-bold transition-all"
              title="Pick Random Dataset from Kaggle_Datasets"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Random
            </button>
          )}

          <button
            onClick={() => setActiveTab('datasets')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EEF0FE] text-[#5267F2] border border-[#E5EAF3] font-bold transition-all"
            title="Manage & Configure Datasets"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Manage
          </button>
        </div>

        {/* Stepper Card */}
        <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#F9FAFD] border border-[#EAEFF6]">
          <div className="w-8 h-8 rounded-lg bg-[#5267F2] text-white flex items-center justify-center flex-shrink-0 shadow-sm">
            <Code2 className="w-4 h-4" />
          </div>
          <div className="hidden sm:block pr-1">
            <p className="text-xs font-bold text-[#1D2433] leading-tight">{currentStep.label}</p>
            <p className="text-[10px] font-medium text-[#8A94A6]">
              Step {(currentIndex >= 0 ? currentIndex : 0) + 1} of {WORKFLOW_ORDER.length} · Pass {passRate}%
            </p>
          </div>

          <ProgressCircleMini percent={progressPct} size={34} color="#49C98E" />

          <button
            onClick={() => setActiveTab(activeTab === 'datasets' ? 'modellab' : 'predictor')}
            className="px-3.5 py-1.5 rounded-lg bg-[#5267F2] hover:bg-[#4356E0] text-white text-xs font-bold transition-all shadow-sm"
          >
            {activeTab === 'datasets' ? 'Train ML' : 'Predict'}
          </button>

          <div className="flex items-center gap-1">
            <button
              onClick={handlePrev}
              className="w-7 h-7 rounded-full border border-[#E5EAF3] bg-white hover:bg-[#F4F6FA] flex items-center justify-center text-[#525E75] transition-colors"
              title="Previous Step"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleNext}
              className="w-7 h-7 rounded-full border border-[#E5EAF3] bg-white hover:bg-[#F4F6FA] flex items-center justify-center text-[#525E75] transition-colors"
              title="Next Step"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Account Badge & Sign Out */}
        {currentUser && (
          <div className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-xs">
            <div className="w-6 h-6 rounded-full bg-[#5267F2] text-white font-bold text-[10px] flex items-center justify-center overflow-hidden">
              {currentUser.avatar ? (
                <img src={currentUser.avatar} alt={currentUser.name} className="w-full h-full object-cover" />
              ) : (
                String(currentUser.name || currentUser.user_id || 'U')[0].toUpperCase()
              )}
            </div>
            <div className="leading-tight pr-1 max-w-[115px] truncate">
              <p className="font-bold text-[#1D2433] text-[11px] truncate">{currentUser.name || currentUser.user_id}</p>
              <p className="text-[9px] text-[#8A94A6] capitalize">{currentUser.authProvider === 'google' ? 'Google Auth' : currentUser.role || 'User'}</p>
            </div>
          </div>
        )}

        {onLogout && (
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FCEFEB] hover:bg-[#F9DFD8] border border-[#F8D4CD] text-[#D95344] text-xs font-bold transition-all"
            title={`Signed in as ${currentUser?.name || currentUser?.user_id || 'User'}`}
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        )}
      </div>
    </header>
  );
}
