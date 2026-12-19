import React, { useState, useEffect } from 'react';
import LeftProfileColumn from './components/LeftProfileColumn';
import TopBar from './components/TopBar';
import ProfileModal from './components/ProfileModal';
import Dashboard from './pages/Dashboard';
import DatasetManager from './pages/DatasetManager';
import DataCleaning from './pages/DataCleaning';
import Analytics from './pages/Analytics';
import ImageStudio from './pages/ImageStudio';
import ModelLab from './pages/ModelLab';
import Predictor from './pages/Predictor';
import Students from './pages/Students';
import History from './pages/History';
import AdminActivity from './pages/AdminActivity';
import LoginPage from './pages/LoginPage';
import { trackTelemetryEvent } from './services/telemetry';
import {
  getStats,
  getMLState,
  getDatasetsCatalog,
  getDatasetRecords,
  switchCohort,
  selectRandomDataset,
  uploadDatasetFile,
  checkAuthSession,
  logoutAccount,
  isPortalAdmin
} from './services/api';

const PAGE_TITLES = {
  dashboard: 'Performance Overview',
  datasets: 'Datasets & Custom Upload',
  cleaning: 'Data Cleaning',
  analytics: 'Exploratory Analysis',
  images: 'Chart Images (PNG & JPEG)',
  modellab: 'ML Training Lab',
  predictor: 'Outcome Predictor',
  students: 'Dataset Records',
  history: 'Prediction Log',
  admin_audit: 'Admin Visitor & Activity Log'
};

const QUICK_TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'datasets', label: 'Datasets' },
  { id: 'cleaning', label: 'Cleaning' },
  { id: 'analytics', label: 'EDA' },
  { id: 'images', label: 'Charts' },
  { id: 'modellab', label: 'Train ML' },
  { id: 'predictor', label: 'Predict' },
  { id: 'students', label: 'Records' },
  { id: 'history', label: 'Log' }
];

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [stats, setStats] = useState(null);
  const [mlState, setMlState] = useState(null);
  const [datasetsCatalog, setDatasetsCatalog] = useState([]);
  const [recordsList, setRecordsList] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    async function restoreSession() {
      try {
        localStorage.removeItem('campus_token');
      } catch {
        // ignore storage cleanup errors
      }
      try {
        const res = await checkAuthSession();
        if (res?.success && res.user) {
          setCurrentUser(res.user);
          try {
            localStorage.setItem('campus_user', JSON.stringify(res.user));
          } catch {
            // ignore storage errors
          }
        } else {
          localStorage.removeItem('campus_user');
        }
      } catch (e) {
        try {
          localStorage.removeItem('campus_user');
        } catch {
          // ignore
        }
      } finally {
        setAuthChecked(true);
      }
    }
    restoreSession();
  }, []);

  const loadWorkspaceData = async () => {
    try {
      // Single /api/stats call already returns pythonState (mlState) — eliminates duplicate /api/ml/state round-trip!
      const [statsRes, catRes, recRes] = await Promise.all([
        getStats().catch(() => null),
        getDatasetsCatalog().catch(() => null),
        getDatasetRecords({ page: 1, limit: 40 }).catch(() => null)
      ]);
      if (statsRes?.success) {
        setStats(statsRes.data);
        if (statsRes.data?.pythonState) {
          setMlState(statsRes.data.pythonState);
        } else {
          const mlRes = await getMLState().catch(() => null);
          if (mlRes?.success) setMlState(mlRes.data);
        }
      } else {
        const mlRes = await getMLState().catch(() => null);
        if (mlRes?.success) setMlState(mlRes.data);
      }
      if (catRes?.success && catRes.data) setDatasetsCatalog(catRes.data.datasets || []);
      if (recRes?.success && recRes.data) {
        const recs = recRes.data.records || [];
        setRecordsList(recs);
        setSelectedRecord(recs[0] || null);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    const onExpired = () => {
      setCurrentUser(null);
      setActiveTab('dashboard');
      setProfileModalOpen(false);
    };
    window.addEventListener('sp-auth-expired', onExpired);
    return () => window.removeEventListener('sp-auth-expired', onExpired);
  }, []);

  // Strict unauthenticated lock: keep every URL path/hash/history navigation on Login Page until signed in
  useEffect(() => {
    if (!authChecked || currentUser) return;
    const enforceLoginUrl = () => {
      if (window.location.pathname !== '/' || window.location.search || window.location.hash) {
        window.history.replaceState(null, '', '/');
      }
    };
    enforceLoginUrl();
    window.addEventListener('popstate', enforceLoginUrl);
    window.addEventListener('hashchange', enforceLoginUrl);
    return () => {
      window.removeEventListener('popstate', enforceLoginUrl);
      window.removeEventListener('hashchange', enforceLoginUrl);
    };
  }, [authChecked, currentUser]);

  useEffect(() => {
    trackTelemetryEvent({
      eventType: 'page_visit',
      pageOrTab: window.location.pathname || '/',
      actionDetail: 'Opened portal landing'
    });
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadWorkspaceData();
    }
  }, [currentUser?.user_id]);

  useEffect(() => {
    if (currentUser && activeTab) {
      trackTelemetryEvent({
        eventType: 'tab_view',
        pageOrTab: activeTab,
        actionDetail: `Viewed ${PAGE_TITLES[activeTab] || activeTab}`,
        datasetName: mlState?.active_dataset_name || ''
      });
    }
  }, [currentUser?.user_id, activeTab, mlState?.active_dataset_name]);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
  };

  const handleLogout = async () => {
    try {
      await logoutAccount();
    } catch {
      // ensure local UI signs out even if network drops
    }
    try {
      localStorage.removeItem('campus_token');
      localStorage.removeItem('campus_user');
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setActiveTab('dashboard');
    setProfileModalOpen(false);
    setMobileNavOpen(false);
    window.history.replaceState(null, '', '/');
  };

  const handleDatasetSwitch = async (datasetId) => {
    try {
      await switchCohort(datasetId);
      await loadWorkspaceData();
    } catch (e) {
      console.error(e);
    }
  };

  const handlePickRandomDataset = async () => {
    try {
      await selectRandomDataset({ scope: 'kaggle', run_live: false });
      await loadWorkspaceData();
    } catch (e) {
      console.error(e);
    }
  };

  const handleQuickUpload = async (file) => {
    if (!file) return;
    try {
      const res = await uploadDatasetFile(file);
      if (res?.success) {
        await loadWorkspaceData();
      } else {
        window.alert(res?.error || 'Could not parse uploaded dataset.');
      }
    } catch (e) {
      window.alert(e.response?.data?.error || e.message || 'Upload failed.');
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#0b1426] flex flex-col items-center justify-center text-white text-sm font-semibold relative">
        <span>Loading Portal...</span>
        <footer className="fixed bottom-0 inset-x-0 z-20 py-2 text-center select-none pointer-events-none">
          <p className="text-xs italic tracking-wide text-slate-300/65 font-medium">
            Made with ❤️ by Shreyas Goyal
          </p>
        </footer>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const passRate = mlState?.pass_pct ?? 67.1;
  const isAdmin = isPortalAdmin(currentUser);
  const mobileQuickTabs = isAdmin
    ? [...QUICK_TABS, { id: 'admin_audit', label: 'Admin Log' }]
    : QUICK_TABS;

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#1D2433] overflow-x-hidden">
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-4 lg:px-5 pt-2.5 sm:pt-3.5 pb-12 space-y-3 sm:space-y-4">
        {/* Full-width Sticky Header across Mobile, Tablet, Laptop & Desktop */}
        <div className="sticky top-2 z-30">
          <TopBar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            datasetsCatalog={datasetsCatalog}
            activeDatasetId={mlState?.active_dataset_id || 'Mathematics'}
            onDatasetSwitch={handleDatasetSwitch}
            onPickRandom={handlePickRandomDataset}
            onQuickUpload={handleQuickUpload}
            passRate={passRate}
            pageTitle={PAGE_TITLES[activeTab] || 'Analytics Portal'}
            currentUser={currentUser}
            onLogout={handleLogout}
            onOpenProfile={() => setProfileModalOpen(true)}
            onToggleMobileMenu={() => setMobileNavOpen(o => !o)}
          />
        </div>

        {/* Mobile & Tablet Horizontal Quick-Navigation Pills (< lg) */}
        <nav className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar" aria-label="Mobile quick tabs">
          {mobileQuickTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors flex-shrink-0 ${
                activeTab === t.id
                  ? 'bg-[#5267F2] text-white shadow-sm'
                  : 'bg-white text-[#525E75] border border-[#EAEFF6] hover:bg-[#EEF0FE]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {/* Mobile/Tablet Slide-Over Navigation Drawer */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden flex"
            onClick={() => setMobileNavOpen(false)}
          >
            <div
              className="w-[290px] max-w-[85vw] bg-[#F4F6FA] h-full overflow-y-auto p-3 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <LeftProfileColumn
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                stats={stats}
                mlState={mlState}
                recordsList={recordsList}
                selectedRecord={selectedRecord}
                onSelectRecord={setSelectedRecord}
                currentUser={currentUser}
                onOpenProfile={() => {
                  setMobileNavOpen(false);
                  setProfileModalOpen(true);
                }}
                isDrawer
                onCloseDrawer={() => setMobileNavOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Main 2-Column Workspace (Sticky Compact Rail on Laptop/Desktop, Clean Full-Width on Mobile/Tablet) */}
        <div className="flex flex-col lg:flex-row gap-4 items-start">
          <div className="hidden lg:block w-[255px] xl:w-[270px] flex-shrink-0 sticky top-[82px] max-h-[calc(100vh-94px)] overflow-y-auto pr-0.5">
            <LeftProfileColumn
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              stats={stats}
              mlState={mlState}
              recordsList={recordsList}
              selectedRecord={selectedRecord}
              onSelectRecord={setSelectedRecord}
              currentUser={currentUser}
              onOpenProfile={() => setProfileModalOpen(true)}
            />
          </div>

          <main className="flex-1 min-w-0 w-full space-y-4">
            {activeTab === 'dashboard' && (
              <Dashboard
                activeDatasetId={mlState?.active_dataset_id}
                datasetsCatalog={datasetsCatalog}
                onDatasetSwitch={handleDatasetSwitch}
                onQuickUpload={handleQuickUpload}
                selectedRecord={selectedRecord}
                recordsList={recordsList}
                mlState={mlState}
                setActiveTab={setActiveTab}
              />
            )}
            {activeTab === 'datasets' && (
              <DatasetManager
                datasetsCatalog={datasetsCatalog}
                mlState={mlState}
                onDatasetChanged={loadWorkspaceData}
                onDatasetSwitch={handleDatasetSwitch}
                setActiveTab={setActiveTab}
              />
            )}
            {activeTab === 'cleaning' && (
              <DataCleaning
                mlState={mlState}
                onDatasetChanged={loadWorkspaceData}
              />
            )}
            {activeTab === 'analytics' && (
              <Analytics mlState={mlState} />
            )}
            {activeTab === 'images' && (
              <ImageStudio mlState={mlState} recordsList={recordsList} />
            )}
            {activeTab === 'modellab' && (
              <ModelLab mlState={mlState} onDatasetChanged={loadWorkspaceData} />
            )}
            {activeTab === 'predictor' && (
              <Predictor
                mlState={mlState}
                onPredictionSaved={loadWorkspaceData}
              />
            )}
            {activeTab === 'students' && (
              <Students
                mlState={mlState}
                onSelectRecordForProfile={(rec) => {
                  setSelectedRecord(rec);
                  setActiveTab('dashboard');
                }}
              />
            )}
            {activeTab === 'history' && <History />}
            {activeTab === 'admin_audit' && isAdmin && (
              <AdminActivity currentUser={currentUser} />
            )}
          </main>
        </div>
      </div>

      <footer className="fixed bottom-0 inset-x-0 z-20 py-1.5 text-center select-none pointer-events-none bg-gradient-to-t from-[#F4F6FA]/95 via-[#F4F6FA]/70 to-transparent">
        <p className="text-xs italic tracking-wide text-[#64748B]/80 font-medium">
          Made with ❤️ by Shreyas Goyal
        </p>
      </footer>

      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        currentUser={currentUser}
        onProfileUpdated={(updatedUser) => setCurrentUser(updatedUser)}
      />
    </div>
  );
}
