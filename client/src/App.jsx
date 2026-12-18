import React, { useState, useEffect } from 'react';
import LeftProfileColumn from './components/LeftProfileColumn';
import TopBar from './components/TopBar';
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
  isPortalAdmin
} from './services/api';

const PAGE_TITLES = {
  dashboard: 'Performance Overview',
  datasets: 'Datasets & Random Runner',
  cleaning: 'Data Cleaning',
  analytics: 'Exploratory Analysis',
  images: 'Chart Images (PNG & JPEG)',
  modellab: 'ML Training Lab',
  predictor: 'Outcome Predictor',
  students: 'Dataset Records',
  history: 'Prediction Log',
  admin_audit: 'Admin Visitor & Activity Log'
};

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [stats, setStats] = useState(null);
  const [mlState, setMlState] = useState(null);
  const [datasetsCatalog, setDatasetsCatalog] = useState([]);
  const [recordsList, setRecordsList] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);

  useEffect(() => {
    async function restoreSession() {
      const token = localStorage.getItem('campus_token');
      if (!token) {
        setAuthChecked(true);
        return;
      }
      try {
        const res = await checkAuthSession(token);
        if (res?.success && res.user) {
          setCurrentUser(res.user);
        } else {
          localStorage.removeItem('campus_token');
          localStorage.removeItem('campus_user');
        }
      } catch (e) {
        localStorage.removeItem('campus_token');
        localStorage.removeItem('campus_user');
      } finally {
        setAuthChecked(true);
      }
    }
    restoreSession();
  }, []);

  const loadWorkspaceData = async () => {
    try {
      const [statsRes, mlRes, catRes, recRes] = await Promise.all([
        getStats().catch(() => null),
        getMLState().catch(() => null),
        getDatasetsCatalog().catch(() => null),
        getDatasetRecords({ page: 1, limit: 40 }).catch(() => null)
      ]);
      if (statsRes?.success) setStats(statsRes.data);
      if (mlRes?.success) setMlState(mlRes.data);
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
    };
    window.addEventListener('sp-auth-expired', onExpired);
    return () => window.removeEventListener('sp-auth-expired', onExpired);
  }, []);

  // Strict unauthenticated lock: lock every URL path/hash/history navigation back to Login Page until signed in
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
  }, [currentUser]);

  useEffect(() => {
    if (currentUser && activeTab) {
      trackTelemetryEvent({
        eventType: 'tab_view',
        pageOrTab: activeTab,
        actionDetail: `Viewed ${PAGE_TITLES[activeTab] || activeTab}`,
        datasetName: mlState?.active_dataset_name || ''
      });
    }
  }, [currentUser, activeTab, mlState?.active_dataset_name]);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
  };

  const handleLogout = () => {
    trackTelemetryEvent({
      eventType: 'logout',
      pageOrTab: activeTab,
      actionDetail: 'Signed out of portal'
    });
    localStorage.removeItem('campus_token');
    localStorage.removeItem('campus_user');
    setCurrentUser(null);
    setActiveTab('dashboard');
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
      <div className="min-h-screen bg-[#0b1426] flex items-center justify-center text-white text-sm font-semibold">
        Loading Portal...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const passRate = mlState?.pass_pct ?? 67.1;

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#1D2433]">
      <div className="max-w-[1440px] mx-auto p-4 lg:p-6 flex flex-col lg:flex-row gap-5 items-start">
        <LeftProfileColumn
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          stats={stats}
          mlState={mlState}
          recordsList={recordsList}
          selectedRecord={selectedRecord}
          onSelectRecord={setSelectedRecord}
          currentUser={currentUser}
        />

        <div className="flex-1 min-w-0 w-full space-y-5">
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
          />

          <main>
            {activeTab === 'dashboard' && (
              <Dashboard
                activeDatasetId={mlState?.active_dataset_id}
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
            {activeTab === 'admin_audit' && isPortalAdmin(currentUser) && (
              <AdminActivity currentUser={currentUser} />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
