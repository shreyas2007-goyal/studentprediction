import React from 'react';
import {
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
  Image,
  ShieldCheck,
  Edit3,
  Phone,
  X
} from 'lucide-react';
import StudentAvatar from './StudentAvatar';
import { resolveStudentProfile } from '../utils/studentProfile';
import { isPortalAdmin } from '../services/api';

export default function LeftProfileColumn({
  activeTab,
  setActiveTab,
  stats,
  mlState,
  recordsList = [],
  selectedRecord,
  onSelectRecord,
  currentUser,
  onOpenProfile,
  isDrawer = false,
  onCloseDrawer
}) {
  const datasetName = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';
  const totalRows = mlState?.total_students || stats?.totalStudents || 395;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
    { id: 'datasets', label: 'Preloaded & Custom DBs', icon: FolderPlus },
    { id: 'cleaning', label: 'Data Cleaning', icon: Sparkles },
    { id: 'analytics', label: 'Exploratory Analysis', icon: LineChart },
    { id: 'images', label: 'Chart Image Studio', icon: Image },
    { id: 'modellab', label: 'ML Training Lab', icon: FlaskConical },
    { id: 'predictor', label: 'Outcome Predictor', icon: Target },
    { id: 'students', label: 'Dataset Records', icon: Table2, count: totalRows },
    { id: 'history', label: 'Prediction Log', icon: History, count: stats?.totalPredictions },
    ...(isPortalAdmin(currentUser)
      ? [{ id: 'admin_audit', label: 'Admin Visitor Log', icon: ShieldCheck }]
      : [])
  ];

  // Active Inspected Dataset Record Details
  const rec = selectedRecord || {};
  const listIdx = recordsList.indexOf(rec);
  const recIndex = listIdx >= 0 ? listIdx : (typeof rec._rowIdx === 'number' ? rec._rowIdx : 0);
  const profile = resolveStudentProfile(rec, recIndex, mlState);

  const handleNavClick = (tabId) => {
    setActiveTab(tabId);
    if (isDrawer && onCloseDrawer) onCloseDrawer();
  };

  return (
    <aside className="w-full space-y-3 select-none">
      {/* 1. SIGNED-IN USER PROFILE CARD (With Uploaded Photo, Name & Contact Number) */}
      {currentUser && (
        <div className="sa-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[#5267F2] text-white font-extrabold text-sm flex items-center justify-center overflow-hidden flex-shrink-0 border-2 border-[#EEF0FE] shadow-sm">
                {currentUser.avatar ? (
                  <img src={currentUser.avatar} alt={currentUser.name} className="w-full h-full object-cover" />
                ) : (
                  String(currentUser.name || currentUser.email || 'U')[0].toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#1D2433] truncate">{currentUser.name || currentUser.user_id}</p>
                <p className="text-[10px] text-[#64748B] truncate">{currentUser.email}</p>
                <p className="text-[10px] text-[#5267F2] font-semibold flex items-center gap-1 mt-0.5 truncate">
                  <Phone className="w-2.5 h-2.5 flex-shrink-0" />
                  <span>{currentUser.phone || 'Add contact number'}</span>
                </p>
              </div>
            </div>
            {isDrawer && onCloseDrawer && (
              <button
                type="button"
                onClick={onCloseDrawer}
                className="p-1.5 rounded-lg bg-[#F4F6FA] text-[#525E75]"
                aria-label="Close navigation drawer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenProfile}
            className="w-full py-1.5 px-3 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <Edit3 className="w-3 h-3" />
            <span>Edit Name, Phone &amp; Photo</span>
          </button>
        </div>
      )}

      {/* 2. WORKSPACE NAVIGATION (Immediately visible without scrolling) */}
      <div className="sa-card p-2.5 space-y-0.5">
        <p className="px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#8A94A6]">
          Workspace Navigation
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#EEF0FE] text-[#5267F2] shadow-xs'
                  : 'text-[#525E75] hover:bg-[#F7F9FC] hover:text-[#1D2433]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-[#5267F2]' : 'text-[#8A94A6]'}`} />
                <span className="truncate">{item.label}</span>
              </div>
              {item.count !== undefined && (
                <span className="text-[10px] font-semibold text-[#8A94A6] tabular-nums ml-1">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 3. COMPACT RECORD INSPECTOR & BACKEND STATUS */}
      <div className="sa-card p-3.5 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <StudentAvatar
            gender={profile.gender}
            seed={profile.seed}
            isPositive
            size="sm"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#1D2433] truncate">{profile.displayName}</p>
            <p className="text-[10px] text-[#8A94A6] truncate">{datasetName} · {targetCol}</p>
          </div>
        </div>

        {recordsList.length > 0 && (
          <select
            aria-label="Inspect Student Profile"
            value={recordsList.indexOf(rec) >= 0 ? recordsList.indexOf(rec) : 0}
            onChange={(e) => {
              const item = recordsList[Number(e.target.value)];
              if (item && onSelectRecord) onSelectRecord(item);
            }}
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#F5F7FB] border border-[#E5EAF3] text-[11px] font-semibold text-[#4A5EE5] focus:outline-none cursor-pointer"
          >
            {recordsList.slice(0, 40).map((row, idx) => {
              const rowProf = resolveStudentProfile(row, idx, mlState);
              return (
                <option key={idx} value={idx}>
                  {rowProf.refId} — {rowProf.displayName} ({targetCol}: {row[targetCol] ?? '--'})
                </option>
              );
            })}
          </select>
        )}

        <div className="pt-2 border-t border-[#EDF1F7] space-y-1 text-[10px]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[#64748B]">
              <Database className="w-3 h-3 text-[#8574F7]" />
              {stats?.dbStatus?.mode || 'Connected DB'}
            </span>
            <span className="font-semibold text-[#41C787]">Online</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[#64748B]">
              <Cpu className="w-3 h-3 text-[#5267F2]" />
              Scikit-Learn ML Engine
            </span>
            <span className="font-semibold text-[#41C787]">Ready</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
