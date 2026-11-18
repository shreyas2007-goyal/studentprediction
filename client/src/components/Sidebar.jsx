import React from 'react';
import {
  LayoutDashboard,
  BrainCircuit,
  Users,
  LineChart,
  FlaskConical,
  History,
  Info,
  Server,
  Database,
  GraduationCap
} from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab, stats }) {
  const navItems = [
    { id: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard },
    { id: 'predictor', label: 'Early Warning Predictor', icon: BrainCircuit, badge: 'XAI' },
    { id: 'students', label: 'Student Directory', icon: Users, count: stats?.totalStudents },
    { id: 'analytics', label: 'Exploratory EDA', icon: LineChart },
    { id: 'modellab', label: 'ML Algorithm Lab', icon: FlaskConical },
    { id: 'history', label: 'Prediction Audit Log', icon: History, count: stats?.totalPredictions },
    { id: 'about', label: 'Academic & Viva FAQ', icon: Info },
  ];

  return (
    <aside className="w-64 flex-shrink-0 bg-[#0d131f] border-r border-white/5 flex flex-col h-screen sticky top-0 select-none">
      {/* Brand Header */}
      <div className="p-6 border-b border-white/5 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
          <GraduationCap className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="font-bold text-base text-white tracking-wide flex items-center gap-1.5">
            Student<span className="text-cyan-400">AI</span>
          </h1>
          <p className="text-[11px] text-slate-400">Early Warning ML System</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
        <p className="px-3 pb-2 text-[10px] font-semibold tracking-wider uppercase text-slate-500">Modules</p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                isActive
                  ? 'bg-gradient-to-r from-cyan-500/20 to-blue-500/10 text-cyan-400 border border-cyan-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                  {item.badge}
                </span>
              )}
              {item.count !== undefined && (
                <span className="text-[11px] font-mono text-slate-500">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* System Status Footer */}
      <div className="p-4 border-t border-white/5 space-y-2 bg-[#090d15]/50">
        <p className="px-1 text-[10px] font-semibold tracking-wider uppercase text-slate-500">System Telemetry</p>
        
        {/* MongoDB Status */}
        <div className="flex items-center justify-between text-xs px-2 py-1.5 rounded-lg bg-white/[0.02] border border-white/5">
          <div className="flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-300 text-[11px]">Database</span>
          </div>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
            stats?.dbStatus?.isConnected
              ? 'bg-emerald-500/15 text-emerald-400'
              : 'bg-cyan-500/15 text-cyan-400'
          }`}>
            {stats?.dbStatus?.isConnected ? 'MongoDB' : 'Doc Store'}
          </span>
        </div>

        {/* Python ML Service Status */}
        <div className="flex items-center justify-between text-xs px-2 py-1.5 rounded-lg bg-white/[0.02] border border-white/5">
          <div className="flex items-center gap-2">
            <Server className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-300 text-[11px]">ML Engine</span>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
            {stats?.pythonStatus ? 'FastAPI' : 'Online'}
          </span>
        </div>
      </div>
    </aside>
  );
}
