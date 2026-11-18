import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './pages/Dashboard';
import Predictor from './pages/Predictor';
import Students from './pages/Students';
import Analytics from './pages/Analytics';
import ModelLab from './pages/ModelLab';
import History from './pages/History';
import About from './pages/About';
import { getStats, switchCohort } from './services/api';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [activeCohort, setActiveCohort] = useState('Mathematics');
  const [stats, setStats] = useState(null);

  const loadStats = async () => {
    try {
      const res = await getStats();
      if (res?.success) setStats(res.data);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadStats();
  }, [activeCohort]);

  const handleCohortSwitch = async (cohort) => {
    setActiveCohort(cohort);
    try {
      await switchCohort(cohort);
      loadStats();
    } catch (e) {
      console.error(e);
    }
  };

  const getPageTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return { title: 'Executive Overview', subtitle: 'Academic Performance & Early Warning Dashboard' };
      case 'predictor':
        return { title: 'Early Warning Predictor', subtitle: 'Dual Temporal Inference & Local XAI Attributions' };
      case 'students':
        return { title: 'Student Management Directory', subtitle: 'ACID Persisted MongoDB Records & Batch Prediction' };
      case 'analytics':
        return { title: 'Exploratory Data Analysis', subtitle: 'Correlation Matrices, Density Plots & Cohort Comparisons' };
      case 'modellab':
        return { title: 'Machine Learning Algorithm Lab', subtitle: 'Regression, Classification, Fairness Audits & Clustering' };
      case 'history':
        return { title: 'Prediction Audit Log', subtitle: 'Historical Inferences & Multi-Format Institutional Reports' };
      case 'about':
        return { title: 'Academic Theory & Viva Guide', subtitle: 'System Architecture, Mathematical Models & Defense FAQs' };
      default:
        return { title: 'Student Performance Intelligence', subtitle: 'Machine Learning Platform' };
    }
  };

  const pageInfo = getPageTitle();

  return (
    <div className="flex min-h-screen bg-[#0a0e17] text-slate-100 font-sans">
      {/* Persistent Glass Navigation Sidebar */}
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} stats={stats} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <Header
          activeCohort={activeCohort}
          onCohortSwitch={handleCohortSwitch}
          title={pageInfo.title}
          subtitle={pageInfo.subtitle}
        />

        <main className="flex-1 pb-16">
          {activeTab === 'dashboard' && (
            <Dashboard setActiveTab={setActiveTab} activeCohort={activeCohort} />
          )}
          {activeTab === 'predictor' && (
            <Predictor activeCohort={activeCohort} onPredictionSaved={loadStats} />
          )}
          {activeTab === 'students' && (
            <Students activeCohort={activeCohort} />
          )}
          {activeTab === 'analytics' && (
            <Analytics activeCohort={activeCohort} />
          )}
          {activeTab === 'modellab' && (
            <ModelLab activeCohort={activeCohort} />
          )}
          {activeTab === 'history' && (
            <History />
          )}
          {activeTab === 'about' && (
            <About />
          )}
        </main>
      </div>
    </div>
  );
}
