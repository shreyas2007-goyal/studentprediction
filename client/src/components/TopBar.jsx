import React, { useState } from 'react';
import {
  Menu,
  ArrowLeft,
  ArrowRight,
  FolderPlus,
  LogOut,
  Shuffle,
  Upload,
  UserCog
} from 'lucide-react';
import { ProgressCircleMini } from './Charts';
import BrandLogo from './BrandLogo';

const WORKFLOW_ORDER = [
  { id: 'dashboard', label: 'Dashboard Overview' },
  { id: 'datasets', label: 'Datasets & Custom Upload' },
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
  onLogout,
  onOpenProfile,
  onToggleMobileMenu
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
    <header className="sa-card px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
      {/* Left: Mobile Drawer Button + Logo + Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="lg:hidden p-2 rounded-xl bg-[#F4F6FA] hover:bg-[#EEF0FE] border border-[#E5EAF3] text-[#1D2433]"
            aria-label="Open menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <BrandLogo size="sm" showSubtitle={false} className="flex-shrink-0" />
        <div className="border-l border-[#EDF1F7] pl-2.5 min-w-0">
          <p className="text-[10px] font-semibold text-[#8A94A6] truncate">Student Performance Portal</p>
          <h1 className="text-sm sm:text-lg font-extrabold text-[#1D2433] tracking-tight truncate">{pageTitle}</h1>
        </div>
      </div>

      {/* Right: Dataset Controls + Compact Stepper + Profile + Logout */}
      <div className="flex flex-wrap items-center gap-2 ml-auto">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-xs max-w-full">
          <select
            aria-label="Active Database"
            value={activeDatasetId || 'Mathematics'}
            onChange={(e) => onDatasetSwitch(e.target.value)}
            className="px-2 py-1 rounded-lg bg-white text-[#5267F2] font-bold border border-[#E5EAF3] focus:outline-none cursor-pointer max-w-[140px] sm:max-w-[185px] text-[11px]"
          >
            {datasetsCatalog.map(ds => (
              <option key={ds.id} value={ds.id}>
                {ds.name} ({ds.rows}) {ds.is_trained ? '✓' : ''}
              </option>
            ))}
          </select>

          {onQuickUpload && (
            <label
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold transition-all cursor-pointer text-[11px]"
              title="Upload any CSV, Excel (.xlsx), Word (.docx), or TXT student dataset"
            >
              <Upload className="w-3 h-3" />
              <span className="hidden sm:inline">{quickUploading ? 'Loading...' : 'Upload'}</span>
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
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] font-bold transition-all text-[11px]"
              title="Pick Random Preloaded Dataset"
            >
              <Shuffle className="w-3 h-3" />
              <span className="hidden md:inline">Random</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('datasets')}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[#EEF0FE] text-[#5267F2] border border-[#E5EAF3] font-bold transition-all text-[11px]"
            title="View All Predefined & Custom Datasets"
          >
            <FolderPlus className="w-3 h-3" />
            <span className="hidden xl:inline">Manage</span>
          </button>
        </div>

        {/* Desktop Compact Stepper */}
        <div className="hidden xl:flex items-center gap-2.5 px-2.5 py-1 rounded-xl bg-[#F9FAFD] border border-[#EAEFF6]">
          <div className="pr-0.5">
            <p className="text-[11px] font-bold text-[#1D2433] leading-tight">{currentStep.label}</p>
            <p className="text-[9px] font-medium text-[#8A94A6]">
              Step {(currentIndex >= 0 ? currentIndex : 0) + 1}/{WORKFLOW_ORDER.length} · Pass {passRate}%
            </p>
          </div>
          <ProgressCircleMini percent={progressPct} size={28} color="#49C98E" />
          <div className="flex items-center gap-1">
            <button
              onClick={handlePrev}
              className="w-6 h-6 rounded-full border border-[#E5EAF3] bg-white hover:bg-[#F4F6FA] flex items-center justify-center text-[#525E75]"
              title="Previous Step"
            >
              <ArrowLeft className="w-3 h-3" />
            </button>
            <button
              onClick={handleNext}
              className="w-6 h-6 rounded-full border border-[#E5EAF3] bg-white hover:bg-[#F4F6FA] flex items-center justify-center text-[#525E75]"
              title="Next Step"
            >
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Clickable Logged-In User Profile Pill (Photo, Name, Contact) */}
        {currentUser && (
          <button
            type="button"
            onClick={onOpenProfile}
            className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[#F4F6FA] hover:bg-[#EEF0FE] border border-[#E5EAF3] text-xs transition-colors"
            title="Edit your profile (name, contact number, photo)"
          >
            <div className="w-7 h-7 rounded-full bg-[#5267F2] text-white font-bold text-[11px] flex items-center justify-center overflow-hidden flex-shrink-0 border border-white shadow-xs">
              {currentUser.avatar ? (
                <img src={currentUser.avatar} alt={currentUser.name} className="w-full h-full object-cover" />
              ) : (
                String(currentUser.name || currentUser.user_id || 'U')[0].toUpperCase()
              )}
            </div>
            <div className="hidden sm:block text-left leading-tight max-w-[125px] truncate">
              <p className="font-bold text-[#1D2433] text-[11px] truncate">{currentUser.name || currentUser.user_id}</p>
              <p className="text-[9px] text-[#64748B] truncate">
                {currentUser.phone || currentUser.role || 'Edit Profile'}
              </p>
            </div>
            <UserCog className="w-3.5 h-3.5 text-[#5267F2] hidden sm:block flex-shrink-0" />
          </button>
        )}

        {onLogout && (
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FCEFEB] hover:bg-[#F9DFD8] border border-[#F8D4CD] text-[#D95344] text-[11px] font-bold transition-all"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        )}
      </div>
    </header>
  );
}
