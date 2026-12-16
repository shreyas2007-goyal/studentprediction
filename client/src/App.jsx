import React, { useState, useEffect } from 'react';
import LeftProfileColumn from './components/LeftProfileColumn';
import TopBar from './components/TopBar';
import Dashboard from './pages/Dashboard';
import Predictor from './pages/Predictor';
import Students from './pages/Students';
import DataCleaning from './pages/DataCleaning';
import Analytics from './pages/Analytics';
import ModelLab from './pages/ModelLab';
import History from './pages/History';
import About from './pages/About';
import { getStats, getStudents, switchCohort } from './services/api';

const PAGE_TITLES = {
  dashboard: 'Student Performance Analytics',
  predictor: 'Early Warning Risk Predictor',
  students: 'Student Cohort Directory',
  cleaning: 'Data Cleaning & Preprocessing',
  analytics: 'Exploratory Data Analysis',
  modellab: 'ML Algorithm & Fairness Lab',
  history: 'Prediction Audit Log',
  about: 'Academic Theory & Viva FAQ'
};

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [activeCohort, setActiveCohort] = useState('Mathematics');
  const [stats, setStats] = useState(null);
  const [studentsList, setStudentsList] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);

  const loadGlobalData = async () => {
    try {
      const [statsRes, studentsRes] = await Promise.all([
        getStats().catch(() => null),
        getStudents({ page: 1, limit: 40, cohort: activeCohort }).catch(() => null)
      ]);
      if (statsRes?.success) {
        setStats(statsRes.data);
      }
      if (studentsRes?.success && studentsRes.data.length > 0) {
        setStudentsList(studentsRes.data);
        setSelectedStudent(prev =>
          prev && prev.cohort === activeCohort ? prev : studentsRes.data[0]
        );
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadGlobalData();
  }, [activeCohort]);

  const handleCohortSwitch = async (cohort) => {
    setActiveCohort(cohort);
    try {
      await switchCohort(cohort);
      loadGlobalData();
    } catch (e) {
      console.error(e);
    }
  };

  const passRate = stats?.pythonState?.pass_pct ?? (activeCohort === 'Portuguese' ? 84.6 : 67.1);

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#1D2433]">
      <div className="max-w-[1440px] mx-auto p-4 lg:p-6 flex flex-col lg:flex-row gap-5 items-start">
        {/* Left Fixed Profile & KPI Column matching design mockup */}
        <LeftProfileColumn
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          stats={stats}
          studentsList={studentsList}
          selectedStudent={selectedStudent}
          onSelectStudent={setSelectedStudent}
        />

        {/* Right Main Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          <TopBar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            activeCohort={activeCohort}
            onCohortSwitch={handleCohortSwitch}
            passRate={passRate}
            pageTitle={PAGE_TITLES[activeTab] || 'Student Performance Analytics'}
          />

          <main>
            {activeTab === 'dashboard' && (
              <Dashboard
                activeCohort={activeCohort}
                onCohortSwitch={handleCohortSwitch}
                selectedStudent={selectedStudent}
                setActiveTab={setActiveTab}
              />
            )}
            {activeTab === 'predictor' && (
              <Predictor activeCohort={activeCohort} onPredictionSaved={loadGlobalData} />
            )}
            {activeTab === 'students' && (
              <Students
                activeCohort={activeCohort}
                onSelectStudentForProfile={(stu) => {
                  setSelectedStudent(stu);
                  setActiveTab('dashboard');
                }}
              />
            )}
            {activeTab === 'cleaning' && (
              <DataCleaning activeCohort={activeCohort} />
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
    </div>
  );
}
