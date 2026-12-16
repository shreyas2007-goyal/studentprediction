import React, { useState, useEffect } from 'react';
import {
  FlaskConical,
  TrendingUp,
  ShieldCheck,
  Network,
  Scale,
  Play,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import {
  runSimpleRegression,
  runMultipleRegression,
  trainClassifiers,
  auditFairness,
  runClustering,
  runEnsembleCV
} from '../services/api';

export default function ModelLab({ activeCohort }) {
  const [activeSubTab, setActiveSubTab] = useState('classification');
  const [loading, setLoading] = useState(false);

  // Live States populated from Python Scikit-Learn
  const [clfAlgo, setClfAlgo] = useState('logistic_regression');
  const [clfMode, setClfMode] = useState('early_warning');
  const [classData, setClassData] = useState(null);

  const [regType, setRegType] = useState('multiple'); // 'multiple' | 'simple'
  const [simpleFeat, setSimpleFeat] = useState('studytime');
  const [regMode, setRegMode] = useState('early_warning');
  const [regData, setRegData] = useState(null);

  const [fairAttr, setFairAttr] = useState('sex');
  const [fairnessData, setFairnessData] = useState(null);

  const [clusterMethod, setClusterMethod] = useState('kmeans');
  const [clusterK, setClusterK] = useState(3);
  const [clusterData, setClusterData] = useState(null);

  const [cvModel, setCvModel] = useState('random_forest');
  const [cvData, setCvData] = useState(null);

  const handleRunClassification = async (algo = clfAlgo, mode = clfMode) => {
    setLoading(true);
    try {
      const res = await trainClassifiers({ algorithm: algo, mode, test_size: 0.2 });
      if (res?.success) setClassData(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleRunRegression = async (rType = regType, feat = simpleFeat, rMode = regMode) => {
    setLoading(true);
    try {
      const res = rType === 'simple'
        ? await runSimpleRegression({ feature: feat, test_size: 0.2 })
        : await runMultipleRegression({ mode: rMode, test_size: 0.2 });
      if (res?.success) setRegData(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleRunFairness = async (attribute = fairAttr) => {
    setFairAttr(attribute);
    setLoading(true);
    try {
      const res = await auditFairness(attribute);
      if (res?.success) setFairnessData(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleRunClustering = async (k = clusterK, method = clusterMethod) => {
    setLoading(true);
    try {
      const res = await runClustering({ n_clusters: k, method });
      if (res?.success) setClusterData(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleRunCV = async (modelType = cvModel) => {
    setLoading(true);
    try {
      const res = await runEnsembleCV({ n_splits: 5, model_type: modelType });
      if (res?.success) setCvData(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'classification') handleRunClassification();
    if (activeSubTab === 'regression') handleRunRegression();
    if (activeSubTab === 'fairness') handleRunFairness(fairAttr);
    if (activeSubTab === 'clustering') handleRunClustering();
    if (activeSubTab === 'cv') handleRunCV();
  }, [activeCohort]);

  return (
    <div className="space-y-5">
      {/* Header + Sub Tab Pills */}
      <div className="sa-card p-5 space-y-4">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[#5267F2]" />
            Modules 4–9: Interactive Machine Learning & Evaluation Lab
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Live Scikit-Learn pipelines trained without target leakage on <strong className="text-[#5267F2]">{activeCohort}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EDF1F7]">
          {[
            { id: 'classification', label: '1. Classification & ROC', icon: CheckCircle2, run: () => handleRunClassification() },
            { id: 'regression', label: '2. Grade Regression (OLS)', icon: TrendingUp, run: () => handleRunRegression() },
            { id: 'fairness', label: '3. Bias & Fairness Audit', icon: Scale, run: () => handleRunFairness(fairAttr) },
            { id: 'clustering', label: '4. Student Clustering', icon: Network, run: () => handleRunClustering() },
            { id: 'cv', label: '5. Ensemble & 5-Fold CV', icon: ShieldCheck, run: () => handleRunCV() }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => { setActiveSubTab(tab.id); tab.run(); }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                  isActive
                    ? 'bg-[#5267F2] text-white shadow-sm'
                    : 'bg-[#F4F6FA] text-[#525E75] hover:text-[#1D2433] border border-[#E5EAF3]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading && (
        <div className="sa-card p-10 text-center text-xs font-semibold text-[#5267F2]">
          Training Scikit-Learn models & evaluating test splits on {activeCohort}...
        </div>
      )}

      {/* =================================================================== */}
      {/* 1. CLASSIFICATION & ROC TAB */}
      {/* =================================================================== */}
      {!loading && activeSubTab === 'classification' && classData && (
        <div className="space-y-5">
          {/* Controls */}
          <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={clfAlgo}
                onChange={(e) => { setClfAlgo(e.target.value); handleRunClassification(e.target.value, clfMode); }}
                className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
              >
                <option value="logistic_regression">Logistic Regression</option>
                <option value="decision_tree">Decision Tree Classifier</option>
                <option value="svm">Support Vector Machine (RBF)</option>
              </select>

              <select
                value={clfMode}
                onChange={(e) => { setClfMode(e.target.value); handleRunClassification(clfAlgo, e.target.value); }}
                className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
              >
                <option value="early_warning">Early Warning (30 Features · No G1/G2)</option>
                <option value="academic_stage">Academic Stage (32 Features · With G1/G2)</option>
              </select>
            </div>

            <button
              onClick={() => handleRunClassification()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5267F2] text-white font-bold"
            >
              <Play className="w-3.5 h-3.5" /> Re-Train Selected Model
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pastel-kpi-mint rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Fail Recall (At-Risk Catch)</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((classData.metrics?.recall_fail || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="pastel-kpi-lavender rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Test Accuracy</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((classData.metrics?.accuracy || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="pastel-kpi-coral rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Fail F1-Score</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((classData.metrics?.f1_fail || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="sa-card p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">ROC-AUC Score</p>
              <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                {(classData.metrics?.roc_auc || 0).toFixed(3)}
              </p>
            </div>
          </div>

          {/* Leaderboard Table (Peach Header) */}
          <div className="sa-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#1D2433]">Multi-Classifier Comparison Leaderboard</h3>
            <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Model</th>
                    <th className="py-2.5 px-3 text-center">Accuracy</th>
                    <th className="py-2.5 px-3 text-center">Fail Recall</th>
                    <th className="py-2.5 px-3 text-center">Fail Precision</th>
                    <th className="py-2.5 px-3 text-center">Fail F1</th>
                    <th className="py-2.5 px-3 text-right">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                  {(classData.leaderboard || []).map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#F7F9FC]">
                      <td className="py-2.5 px-3 font-bold text-[#1D2433]">{row['Model Name']}</td>
                      <td className="py-2.5 px-3 text-center font-semibold tabular-nums">{row['Accuracy']}</td>
                      <td className="py-2.5 px-3 text-center font-extrabold text-[#289E68] tabular-nums">{row['Fail Recall (At-Risk Catch)']}</td>
                      <td className="py-2.5 px-3 text-center tabular-nums">{row['Fail Precision']}</td>
                      <td className="py-2.5 px-3 text-center tabular-nums">{row['Fail F1-Score']}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-[#5267F2] tabular-nums">{row['ROC-AUC']}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2x2 Confusion Matrix + SVG ROC Curve Side by Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Educational 2x2 Confusion Matrix */}
            <div className="sa-card p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#1D2433]">Educational 2×2 Confusion Matrix</h3>
              {classData.confusion_matrix && (
                <div className="grid grid-cols-2 gap-3 text-center text-xs">
                  <div className="p-4 rounded-xl bg-[#EAF8F1] border border-[#CAEDDC]">
                    <p className="text-[10px] font-bold uppercase text-[#289E68]">True Negative (At-Risk Caught)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[0][0]}</p>
                    <p className="text-[10px] text-[#525E75] mt-1">Actual Fail · Predicted Fail</p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FDF2EB] border border-[#FADCC8]">
                    <p className="text-[10px] font-bold uppercase text-[#D9773E]">False Positive (Missed Flag)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[0][1]}</p>
                    <p className="text-[10px] text-[#525E75] mt-1">Actual Fail · Predicted Pass</p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FCEFEB] border border-[#F8D4CD]">
                    <p className="text-[10px] font-bold uppercase text-[#D95344]">False Negative (Harmless Alert)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[1][0]}</p>
                    <p className="text-[10px] text-[#525E75] mt-1">Actual Pass · Predicted Fail</p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F2F0FE] border border-[#E5E0FC]">
                    <p className="text-[10px] font-bold uppercase text-[#5267F2]">True Positive (Pass Confirmed)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[1][1]}</p>
                    <p className="text-[10px] text-[#525E75] mt-1">Actual Pass · Predicted Pass</p>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-[#64748B] bg-[#F7F9FC] p-3 rounded-xl border border-[#EDF1F7]">
                Early-warning design prioritizes minimizing missed failing students (top-right quadrant) even if it raises extra helpful advising sessions.
              </p>
            </div>

            {/* Live SVG ROC Curves */}
            <div className="sa-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1D2433]">ROC Curves Comparison</h3>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                  <span className="text-[#5267F2]">● Logistic</span>
                  <span className="text-[#49C98E]">● Tree</span>
                  <span className="text-[#EE786A]">● SVM</span>
                </div>
              </div>

              <svg viewBox="0 0 320 220" className="w-full h-56 overflow-visible">
                {/* Grid frame */}
                <rect x="35" y="10" width="270" height="180" fill="#FAFBFD" stroke="#E5EAF3" />
                <line x1="35" y1="190" x2="305" y2="10" stroke="#CBD5E1" strokeDasharray="4 4" />
                {Object.entries(classData.roc_series || {}).map(([name, s]) => {
                  const color = name.includes('Logistic') ? '#5267F2' : name.includes('Tree') ? '#49C98E' : '#EE786A';
                  const pts = (s.points || []).map(p => `${35 + p.fpr * 270},${190 - p.tpr * 180}`).join(' ');
                  return (
                    <polyline
                      key={name}
                      fill="none"
                      stroke={color}
                      strokeWidth="2.2"
                      points={pts}
                    />
                  );
                })}
                <text x="170" y="210" textAnchor="middle" className="fill-[#64748B] text-[10px] font-semibold">
                  False Positive Rate (1 - Specificity)
                </text>
                <text x="14" y="100" textAnchor="middle" transform="rotate(-90 14 100)" className="fill-[#64748B] text-[10px] font-semibold">
                  True Positive Rate
                </text>
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. REGRESSION TAB */}
      {/* =================================================================== */}
      {!loading && activeSubTab === 'regression' && regData && (
        <div className="space-y-5">
          <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3]">
                <button
                  onClick={() => { setRegType('multiple'); handleRunRegression('multiple', simpleFeat, regMode); }}
                  className={`px-3 py-1.5 rounded-lg font-bold ${regType === 'multiple' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}
                >
                  Multiple Linear (All Features)
                </button>
                <button
                  onClick={() => { setRegType('simple'); handleRunRegression('simple', simpleFeat, regMode); }}
                  className={`px-3 py-1.5 rounded-lg font-bold ${regType === 'simple' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}
                >
                  Simple OLS (Single Feature)
                </button>
              </div>

              {regType === 'simple' ? (
                <select
                  value={simpleFeat}
                  onChange={(e) => { setSimpleFeat(e.target.value); handleRunRegression('simple', e.target.value, regMode); }}
                  className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
                >
                  {['G2', 'G1', 'failures', 'studytime', 'absences', 'Medu', 'age'].map(f => (
                    <option key={f} value={f}>Feature: {f}</option>
                  ))}
                </select>
              ) : (
                <select
                  value={regMode}
                  onChange={(e) => { setRegMode(e.target.value); handleRunRegression('multiple', simpleFeat, e.target.value); }}
                  className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
                >
                  <option value="early_warning">Early Warning Features (No G1/G2)</option>
                  <option value="academic_stage">Academic Stage (With G1/G2)</option>
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pastel-kpi-lavender rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">R² Score (Variance Explained)</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{regData.metrics?.r2_test ?? regData.metrics?.r2 ?? '--'}</p>
            </div>
            <div className="pastel-kpi-mint rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Mean Absolute Error (MAE)</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{regData.metrics?.mae_test ?? regData.metrics?.mae ?? '--'}</p>
            </div>
            <div className="pastel-kpi-coral rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Root Mean Sq. Error (RMSE)</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{regData.metrics?.rmse_test ?? regData.metrics?.rmse ?? '--'}</p>
            </div>
            <div className="sa-card p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Mean Squared Error (MSE)</p>
              <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">{regData.metrics?.mse_test ?? regData.metrics?.mse ?? '--'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Actual vs Predicted Scatter Plot */}
            <div className="sa-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#1D2433]">Actual Vs Predicted Final Grade (G3)</h3>
              <svg viewBox="0 0 320 220" className="w-full h-56 overflow-visible">
                <rect x="35" y="10" width="270" height="180" fill="#FAFBFD" stroke="#E5EAF3" />
                <line x1="35" y1="190" x2="305" y2="10" stroke="#EE786A" strokeWidth="1.5" strokeDasharray="4 4" />
                {(regData.scatter_points || []).map((pt, idx) => {
                  const x = 35 + (Math.max(0, Math.min(20, pt.actual)) / 20) * 270;
                  const y = 190 - (Math.max(0, Math.min(20, pt.predicted)) / 20) * 180;
                  return <circle key={idx} cx={x} cy={y} r="3.5" fill="#5267F2" fillOpacity="0.65" />;
                })}
                <text x="170" y="210" textAnchor="middle" className="fill-[#64748B] text-[10px] font-semibold">Actual Grade G3 (0–20)</text>
                <text x="14" y="100" textAnchor="middle" transform="rotate(-90 14 100)" className="fill-[#64748B] text-[10px] font-semibold">Predicted G3</text>
              </svg>
            </div>

            {/* Standardized Feature Coefficients */}
            <div className="sa-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#1D2433]">Top Standardized Regression Coefficients</h3>
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {(regData.coefficients || []).slice(0, 10).map((c, idx) => {
                  const coef = Number(c.Coefficient ?? c.coefficient ?? 0);
                  const isPos = coef >= 0;
                  return (
                    <div key={idx} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-[#1D2433]">{c.Feature ?? c.feature}</span>
                        <span className={`font-bold tabular-nums ${isPos ? 'text-[#289E68]' : 'text-[#D95344]'}`}>
                          {isPos ? `+${coef.toFixed(2)}` : coef.toFixed(2)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EFF2F8] overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, Math.abs(coef) * 22)}%` }}
                          className={`h-full rounded-full ${isPos ? 'bg-[#49C98E]' : 'bg-[#EE786A]'}`}
                        ></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. BIAS & FAIRNESS TAB */}
      {/* =================================================================== */}
      {!loading && activeSubTab === 'fairness' && fairnessData && (
        <div className="space-y-5">
          <div className="sa-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[#5267F2]" />
                  Subgroup Fairness Auditing (Disparate Impact & EEOC 80% Rule)
                </h3>
                <p className="text-xs text-[#8A94A6]">Sensitive attributes are audited ethically — never used alone to penalize students.</p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {['sex', 'school', 'address', 'Medu', 'famsize'].map(attr => (
                  <button
                    key={attr}
                    onClick={() => handleRunFairness(attr)}
                    className={`px-3 py-1.5 rounded-xl font-bold capitalize transition-all ${
                      fairAttr === attr ? 'bg-[#5267F2] text-white' : 'bg-[#F4F6FA] text-[#525E75] border border-[#E5EAF3]'
                    }`}
                  >
                    {attr}
                  </button>
                ))}
              </div>
            </div>

            {fairnessData.disparities && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className={`rounded-2xl p-4 ${fairnessData.disparities.meets_four_fifths_rule ? 'pastel-kpi-mint' : 'pastel-kpi-coral'}`}>
                  <p className="text-[11px] font-semibold text-[#525E75]">Disparate Impact Ratio</p>
                  <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                    {fairnessData.disparities.disparate_impact_ratio?.toFixed(3)}
                  </p>
                  <p className="text-[10px] font-bold mt-0.5 text-[#1D2433]">
                    {fairnessData.disparities.meets_four_fifths_rule ? 'Passes EEOC ≥ 0.80 Threshold' : 'Below 0.80 Threshold — Review Needed'}
                  </p>
                </div>
                <div className="pastel-kpi-lavender rounded-2xl p-4">
                  <p className="text-[11px] font-semibold text-[#525E75]">Equal Opportunity Difference</p>
                  <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                    {((fairnessData.disparities.equal_opportunity_difference || 0) * 100).toFixed(1)}%
                  </p>
                  <p className="text-[10px] text-[#64748B]">Max - Min Subgroup TPR</p>
                </div>
                <div className="sa-card p-4">
                  <p className="text-[11px] font-semibold text-[#525E75]">Predictive Parity Diff</p>
                  <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                    {((fairnessData.disparities.predictive_parity_difference || 0) * 100).toFixed(1)}%
                  </p>
                  <p className="text-[10px] text-[#64748B]">Max - Min Subgroup Precision</p>
                </div>
              </div>
            )}

            <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Subgroup</th>
                    <th className="py-2.5 px-3 text-center">N</th>
                    <th className="py-2.5 px-3 text-center">Pass Sel. Rate</th>
                    <th className="py-2.5 px-3 text-center">Accuracy</th>
                    <th className="py-2.5 px-3 text-center">Fail Recall</th>
                    <th className="py-2.5 px-3 text-center">FPR</th>
                    <th className="py-2.5 px-3 text-right">FNR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                  {(fairnessData.fairness_table || []).map((r, i) => (
                    <tr key={i} className="hover:bg-[#F7F9FC]">
                      <td className="py-2.5 px-3 font-bold text-[#1D2433]">{r.Subgroup}</td>
                      <td className="py-2.5 px-3 text-center tabular-nums">{r['Sample Size (N)']}</td>
                      <td className="py-2.5 px-3 text-center font-semibold tabular-nums">{r['Selection Rate (Predicted Pass)']}</td>
                      <td className="py-2.5 px-3 text-center font-semibold tabular-nums">{r['Accuracy']}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-[#289E68] tabular-nums">{r['Fail Recall (At-Risk Catch)']}</td>
                      <td className="py-2.5 px-3 text-center tabular-nums">{r['False Positive Rate (FPR)']}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{r['False Negative Rate (FNR)']}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. CLUSTERING TAB */}
      {/* =================================================================== */}
      {!loading && activeSubTab === 'clustering' && clusterData && (
        <div className="space-y-5">
          <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3]">
                <button
                  onClick={() => { setClusterMethod('kmeans'); handleRunClustering(clusterK, 'kmeans'); }}
                  className={`px-3 py-1.5 rounded-lg font-bold ${clusterMethod === 'kmeans' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}
                >
                  K-Means Clustering
                </button>
                <button
                  onClick={() => { setClusterMethod('hierarchical'); handleRunClustering(clusterK, 'hierarchical'); }}
                  className={`px-3 py-1.5 rounded-lg font-bold ${clusterMethod === 'hierarchical' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}
                >
                  Hierarchical (Ward)
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-bold text-[#525E75]">Clusters K = {clusterK}</span>
                <input
                  type="range"
                  min="2"
                  max="5"
                  value={clusterK}
                  onChange={(e) => { const nk = Number(e.target.value); setClusterK(nk); handleRunClustering(nk, clusterMethod); }}
                  className="accent-[#5267F2] cursor-pointer"
                />
              </div>
            </div>
            <span className="font-bold text-[#289E68] bg-[#EAF8F1] px-3 py-1.5 rounded-xl border border-[#CAEDDC]">
              Optimal Silhouette K = {clusterData.best_k_silhouette}
            </span>
          </div>

          {/* Cluster Profile Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(clusterData.profiles || []).map((prof, idx) => {
              const cardClasses = ['pastel-kpi-lavender', 'pastel-kpi-mint', 'pastel-kpi-coral', 'sa-card', 'sa-card'];
              return (
                <div key={idx} className={`${cardClasses[idx % cardClasses.length]} rounded-2xl p-4 space-y-1.5`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-[#525E75]">Cluster {prof.Cluster}</span>
                    <span className="text-xs font-extrabold text-[#1D2433] tabular-nums">N = {prof.Count}</span>
                  </div>
                  <h4 className="text-sm font-extrabold text-[#1D2433]">{prof['Assigned Label']}</h4>
                  <p className="text-xs text-[#525E75]">
                    Mean G3: <strong>{prof['Avg Final Grade (G3)']}</strong> · Absences: <strong>{prof['Avg Absences']}</strong>
                  </p>
                </div>
              );
            })}
          </div>

          {/* PCA 2D Scatter + Hierarchical Dendrogram */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="sa-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#1D2433]">2D PCA Student Cluster Projection</h3>
              <svg viewBox="0 0 320 220" className="w-full h-56 overflow-visible">
                <rect x="30" y="10" width="280" height="185" fill="#FAFBFD" stroke="#E5EAF3" />
                {(clusterData.pca_points || []).map((pt, i) => {
                  const palette = ['#8574F7', '#49C98E', '#EE786A', '#F5A479', '#5267F2'];
                  const x = Math.max(35, Math.min(305, 170 + pt.pca1 * 32));
                  const y = Math.max(15, Math.min(190, 102 - pt.pca2 * 32));
                  return <circle key={i} cx={x} cy={y} r="3" fill={palette[pt.cluster % palette.length]} fillOpacity="0.75" />;
                })}
                <text x="170" y="212" textAnchor="middle" className="fill-[#64748B] text-[10px] font-semibold">PCA Component 1</text>
              </svg>
            </div>

            {clusterData.dendrogram_base64 && (
              <div className="sa-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#1D2433]">Hierarchical Ward Linkage Dendrogram (N=40 Sample)</h3>
                <img
                  src={clusterData.dendrogram_base64}
                  alt="Hierarchical Clustering Dendrogram"
                  className="w-full rounded-xl border border-[#EDF1F7]"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 5. ENSEMBLE & 5-FOLD STRATIFIED CV TAB */}
      {/* =================================================================== */}
      {!loading && activeSubTab === 'cv' && cvData && (
        <div className="space-y-5">
          <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <select
              value={cvModel}
              onChange={(e) => { setCvModel(e.target.value); handleRunCV(e.target.value); }}
              className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
            >
              <option value="random_forest">Random Forest Ensemble (100 Trees)</option>
              <option value="decision_tree">Single Decision Tree (CART)</option>
              <option value="logistic_regression">Logistic Regression</option>
            </select>
            <span className="font-bold text-[#5267F2] bg-[#EEF0FE] px-3 py-1.5 rounded-xl">
              Stratified 5-Fold CV (Leak-Free Pipeline)
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pastel-kpi-lavender rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">CV Mean Accuracy</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((cvData.cv_summary?.accuracy_mean || 0) * 100).toFixed(1)}%
              </p>
              <p className="text-[10px] text-[#7E88A0]">± {((cvData.cv_summary?.accuracy_std || 0) * 100).toFixed(1)}%</p>
            </div>
            <div className="pastel-kpi-mint rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">CV Mean F1-Score</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((cvData.cv_summary?.f1_mean || 0) * 100).toFixed(1)}%
              </p>
              <p className="text-[10px] text-[#6F8278]">± {((cvData.cv_summary?.f1_std || 0) * 100).toFixed(1)}%</p>
            </div>
            <div className="pastel-kpi-coral rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">CV Mean Fail Recall</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((cvData.cv_summary?.recall_mean || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="sa-card p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Random Forest Test Acc</p>
              <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                {((cvData.rf_metrics?.accuracy || 0) * 100).toFixed(1)}%
              </p>
            </div>
          </div>

          <div className="sa-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#1D2433]">Random Forest Gini Feature Importances (Top 10)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
              {(cvData.feature_importances_table || []).slice(0, 10).map((f, idx) => {
                const imp = Number(f.Importance ?? f.importance ?? 0);
                return (
                  <div key={idx} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-[#1D2433]">{f.Feature ?? f.feature}</span>
                      <span className="font-bold text-[#5267F2] tabular-nums">{(imp * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EFF2F8] overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, imp * 600)}%` }}
                        className="h-full rounded-full bg-[#8574F7]"
                      ></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
