import React, { useState, useEffect } from 'react';
import LeftProfileColumn from './components/LeftProfileColumn';
import TopBar from './components/TopBar';
import Dashboard from './pages/Dashboard';
import DatasetManager from './pages/DatasetManager';
import DataCleaning from './pages/DataCleaning';
import Analytics from './pages/Analytics';
import ModelLab from './pages/ModelLab';
import Predictor from './pages/Predictor';
import Students from './pages/Students';
import History from './pages/History';
import LoginPage from './pages/LoginPage';
import {
  getStats,
  getMLState,
  getDatasetsCatalog,
  getDatasetRecords,
  switchCohort,
  checkAuthSession
} from './services/api';

const PAGE_TITLES = {
  dashboard: 'Performance & Dataset Overview',
  datasets: 'Database Manager & Multi-Format Upload',
  cleaning: 'Data Cleaning & Preprocessing Pipeline',
  analytics: 'Exploratory Data Analysis',
  modellab: 'ML Training & Validation Lab',
  predictor: 'Outcome & Risk Predictor',
  students: 'Active Dataset Records',
  history: 'Prediction Audit Log'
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
    if (currentUser) {
      loadWorkspaceData();
    }
  }, [currentUser]);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
  };

  const handleLogout = () => {
    localStorage.removeItem('campus_token');
    localStorage.removeItem('campus_user');
    setCurrentUser(null);
  };

  const handleDatasetSwitch = async (datasetId) => {
    try {
      await switchCohort(datasetId);
      await loadWorkspaceData();
    } catch (e) {
      console.error(e);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#0b1426] flex items-center justify-center text-white text-sm font-semibold">
        Loading Campus Portal...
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
        />

        <div className="flex-1 min-w-0 w-full space-y-5">
          <TopBar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            datasetsCatalog={datasetsCatalog}
            activeDatasetId={mlState?.active_dataset_id || 'Mathematics'}
            onDatasetSwitch={handleDatasetSwitch}
            passRate={passRate}
            pageTitle={PAGE_TITLES[activeTab] || 'Analytics Workbench'}
            currentUser={currentUser}
            onLogout={handleLogout}
          />

          <main>
            {activeTab === 'dashboard' && (
              <Dashboard
                activeDatasetId={mlState?.active_dataset_id}
                onDatasetSwitch={handleDatasetSwitch}
                selectedRecord={selectedRecord}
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
            {activeTab === 'modellab' && (
              <ModelLab mlState={mlState} />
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
          </main>
        </div>
      </div>
    </div>
  );
}
