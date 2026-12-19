import React, { useState, useEffect, useRef } from 'react';
import {
  FlaskConical,
  TrendingUp,
  ShieldCheck,
  Network,
  Scale,
  Play,
  CheckCircle2,
  Shuffle,
  HardDrive,
  AlertCircle,
  Download
} from 'lucide-react';
import ChartExportButtons from '../components/ChartExportButtons';
import MLProgressLoader from '../components/MLProgressLoader';
import {
  runSimpleRegression,
  runMultipleRegression,
  trainClassifiers,
  auditFairness,
  runClustering,
  runEnsembleCV,
  selectRandomDataset,
  liveTrainSelectedModel,
  loadSavedModelById
} from '../services/api';

export default function ModelLab({ mlState, onDatasetChanged }) {
  const activeDataset = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';
  const isBuiltin = mlState?.is_builtin !== false;
  const numericFeatures = (mlState?.numerical_columns || []).filter(c => c !== targetCol);

  const [activeSubTab, setActiveSubTab] = useState('live');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const reportError = (e, fallback = 'Model operation failed. Please try again.') => {
    setErrorMsg(
      e?.response?.data?.error ||
      (e?.code === 'ECONNABORTED' ? 'Request timed out while waking the server. Please retry.' : e?.message) ||
      fallback
    );
  };

  const handleDownloadSampleCsv = () => {
    const rows = liveSummary?.sample_predictions || [];
    if (!rows.length) return;
    const header = ['Record', `Actual_${liveSummary?.target_col || 'Target'}`, 'Predicted_Value', 'Class_Output', 'Fail_Risk_Pct', 'Match'];
    const csvLines = [
      header.join(','),
      ...rows.map((r) => [
        `"${String(r.record_ref || '').replace(/"/g, '""')}"`,
        `"${String(r.actual_target ?? '').replace(/"/g, '""')}"`,
        `"${String(r.predicted_value ?? '').replace(/"/g, '""')}"`,
        r.predicted_outcome || '',
        Math.round((r.fail_probability || 0) * 100),
        r.match ? 'Match' : 'Miss'
      ].join(','))
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(liveSummary?.dataset_name || activeDataset).replace(/[^A-Za-z0-9_-]/g, '_')}_sample_predictions.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const rocRef = useRef(null);
  const regScatterRef = useRef(null);
  const pcaRef = useRef(null);

  const [liveAlgo, setLiveAlgo] = useState('logistic_regression');
  const [liveSummary, setLiveSummary] = useState(mlState?.saved_model_info || null);

  const [clfAlgo, setClfAlgo] = useState('logistic_regression');
  const [clfMode, setClfMode] = useState('early_warning');
  const [classData, setClassData] = useState(null);

  const [regType, setRegType] = useState('multiple');
  const [simpleFeat, setSimpleFeat] = useState(numericFeatures[0] || 'studytime');
  const [regMode, setRegMode] = useState('early_warning');
  const [regData, setRegData] = useState(null);

  const [fairAttr, setFairAttr] = useState('');
  const [fairnessData, setFairnessData] = useState(null);

  const [clusterMethod, setClusterMethod] = useState('kmeans');
  const [clusterK, setClusterK] = useState(3);
  const [clusterData, setClusterData] = useState(null);

  const [cvModel, setCvModel] = useState('random_forest');
  const [cvData, setCvData] = useState(null);

  // Sync saved state when switching datasets WITHOUT auto-training untrained datasets
  useEffect(() => {
    setClassData(null);
    setRegData(null);
    setFairnessData(null);
    setClusterData(null);
    setCvData(null);
    setLiveSummary(mlState?.saved_model_info || null);
    if (numericFeatures.length > 0 && !numericFeatures.includes(simpleFeat)) {
      setSimpleFeat(numericFeatures[0]);
    }
  }, [mlState?.active_dataset_id, mlState?.target_col, mlState?.is_cleaned]);

  const handleLiveTrainNow = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await liveTrainSelectedModel({ algorithm: liveAlgo, mode: 'early_warning' });
      if (res?.success) {
        setLiveSummary(res.data.summary);
        if (onDatasetChanged) await onDatasetChanged();
      } else {
        setErrorMsg(res?.error || 'Live training failed.');
      }
    } catch (e) {
      reportError(e, 'Live training failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRandomDatasetAndRun = async (runLive = true) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await selectRandomDataset({
        scope: 'kaggle',
        run_live: runLive,
        algorithm: liveAlgo
      });
      if (res?.success) {
        if (runLive && res.data.live_result) {
          setLiveSummary(res.data.live_result.summary);
        } else {
          setLiveSummary(null);
        }
        if (onDatasetChanged) await onDatasetChanged();
      }
    } catch (e) {
      reportError(e, 'Random dataset run failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunSavedRefresh = async () => {
    if (!mlState?.active_dataset_id) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await loadSavedModelById(mlState.active_dataset_id);
      if (res?.success) setLiveSummary(res.data.summary);
    } catch (e) {
      reportError(e, 'Could not load saved model.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunClassification = async (algo = clfAlgo, mode = clfMode) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await trainClassifiers({ algorithm: algo, mode, test_size: 0.2 });
      if (res?.success) setClassData(res.data);
    } catch (e) {
      reportError(e, 'Classification training failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunRegression = async (rType = regType, feat = simpleFeat, rMode = regMode) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = rType === 'simple'
        ? await runSimpleRegression({ feature: feat, test_size: 0.2 })
        : await runMultipleRegression({ mode: rMode, test_size: 0.2 });
      if (res?.success) setRegData(res.data);
    } catch (e) {
      reportError(e, 'Regression training failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunFairness = async (attribute = fairAttr || undefined) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await auditFairness(attribute);
      if (res?.success) {
        setFairnessData(res.data);
        setFairAttr(res.data.demographic_col);
      }
    } catch (e) {
      reportError(e, 'Fairness audit failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunClustering = async (k = clusterK, method = clusterMethod) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await runClustering({ n_clusters: k, method });
      if (res?.success) setClusterData(res.data);
    } catch (e) {
      reportError(e, 'Clustering failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunCV = async (modelType = cvModel) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await runEnsembleCV({ n_splits: 5, model_type: modelType });
      if (res?.success) setCvData(res.data);
    } catch (e) {
      reportError(e, 'Cross-validation failed.');
    } finally {
      setLoading(false);
    }
  };

  // Dynamic regression axis bounds
  const regPts = regData?.scatter_points || [];
  const minActual = regPts.length ? Math.min(...regPts.map(p => Math.min(p.actual, p.predicted))) : 0;
  const maxActual = regPts.length ? Math.max(...regPts.map(p => Math.max(p.actual, p.predicted)), minActual + 1) : 20;

  return (
    <div className="space-y-5">
      <div className="sa-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
              <FlaskConical className="w-5 h-5 text-[#5267F2]" />
              Model Training ({activeDataset} · Target: {targetCol})
            </h2>
            <p className="text-xs text-[#8A94A6] mt-0.5">
              Select a dataset manually or randomly, train live, and store bundles in <code>Trained_Models/</code>
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-bold ${
              mlState?.is_trained || liveSummary
                ? 'bg-[#EAF8F1] text-[#289E68] border border-[#CAEDDC]'
                : 'bg-[#F4F6FA] text-[#64748B] border border-[#E5EAF3]'
            }`}
          >
            {mlState?.is_trained || liveSummary ? 'Saved in Trained_Models/' : 'Untrained Dataset'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EDF1F7]">
          {[
            { id: 'live', label: 'Live Trainer & Random', icon: Shuffle, run: () => {} },
            { id: 'classification', label: '1. Classification & ROC', icon: CheckCircle2, run: () => !classData && handleRunClassification() },
            { id: 'regression', label: '2. Linear Regression', icon: TrendingUp, run: () => !regData && handleRunRegression() },
            { id: 'fairness', label: '3. Subgroup Fairness', icon: Scale, run: () => !fairnessData && handleRunFairness() },
            { id: 'clustering', label: '4. Clustering', icon: Network, run: () => !clusterData && handleRunClustering() },
            { id: 'cv', label: '5. Ensemble 5-Fold CV', icon: ShieldCheck, run: () => !cvData && handleRunCV() }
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

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-[#FCEFEB] border border-[#F8D4CD] text-[#D95344] text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && (
        <MLProgressLoader
          title={`Running ML Pipeline on ${activeDataset}...`}
          subtitle="Training and evaluating scikit-learn models"
          steps={[
            'Loading dataset & preprocessing',
            'Fitting ML model(s)',
            'Computing evaluation metrics',
            'Preparing predictions & charts'
          ]}
        />
      )}

      {/* 0. LIVE TRAINER & RANDOM RUNNER */}
      {!loading && activeSubTab === 'live' && (
        <div className="space-y-5">
          <div className="sa-card p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={liveAlgo}
                onChange={(e) => setLiveAlgo(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
              >
                <option value="logistic_regression">Logistic Regression</option>
                <option value="decision_tree">Decision Tree</option>
                <option value="svm">SVM (RBF)</option>
                <option value="random_forest">Random Forest</option>
              </select>

              <button
                type="button"
                onClick={handleLiveTrainNow}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold shadow-sm"
              >
                <Play className="w-3.5 h-3.5" />
                Live Train Active Dataset & Save
              </button>

              {liveSummary && (
                <button
                  type="button"
                  onClick={handleRunSavedRefresh}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F6FA] hover:bg-[#E5EAF3] text-[#1D2433] border border-[#E5EAF3] font-bold"
                >
                  <HardDrive className="w-3.5 h-3.5 text-[#49C98E]" />
                  Run Saved Model
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleRandomDatasetAndRun(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] font-bold"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Select Random Dataset
              </button>
              <button
                type="button"
                onClick={() => handleRandomDatasetAndRun(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#49C98E] hover:bg-[#3BB57C] text-white font-bold shadow-sm"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Random + Live Train & Run
              </button>
            </div>
          </div>

          {liveSummary ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="pastel-kpi-lavender rounded-2xl p-4">
                  <p className="text-[11px] font-semibold text-[#525E75]">Test Accuracy ({liveSummary.algorithm})</p>
                  <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                    {((liveSummary.classification_metrics?.accuracy || 0) * 100).toFixed(1)}%
                  </p>
                </div>
                <div className="pastel-kpi-mint rounded-2xl p-4">
                  <p className="text-[11px] font-semibold text-[#525E75]">Fail Class Recall</p>
                  <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                    {((liveSummary.classification_metrics?.recall_fail || 0) * 100).toFixed(1)}%
                  </p>
                </div>
                <div className="pastel-kpi-coral rounded-2xl p-4">
                  <p className="text-[11px] font-semibold text-[#525E75]">ROC-AUC</p>
                  <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                    {(liveSummary.classification_metrics?.roc_auc || 0).toFixed(3)}
                  </p>
                </div>
                <div className="sa-card p-4">
                  <p className="text-[11px] font-semibold text-[#525E75]">Regression R²</p>
                  <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                    {liveSummary.regression_metrics ? liveSummary.regression_metrics.test_r2 : 'Categorical'}
                  </p>
                </div>
              </div>

              {Array.isArray(liveSummary.sample_predictions) && liveSummary.sample_predictions.length > 0 && (
                <div className="sa-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#1D2433]">
                      Live Model Output ({liveSummary.dataset_name} · Saved in Trained_Models/)
                    </h3>
                    <button
                      type="button"
                      onClick={handleDownloadSampleCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] text-[11px] font-bold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download CSV
                    </button>
                  </div>
                  <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                        <tr>
                          <th className="py-2.5 px-3">Record</th>
                          <th className="py-2.5 px-3 text-center">Actual ({liveSummary.target_col})</th>
                          <th className="py-2.5 px-3 text-center">Predicted Value</th>
                          <th className="py-2.5 px-3 text-center">Class Output</th>
                          <th className="py-2.5 px-3 text-center">Fail Risk</th>
                          <th className="py-2.5 px-3 text-right">Match</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                        {liveSummary.sample_predictions.map((row, idx) => (
                          <tr key={idx} className="hover:bg-[#F7F9FC]">
                            <td className="py-2.5 px-3 font-bold text-[#1D2433]">{row.record_ref}</td>
                            <td className="py-2.5 px-3 text-center tabular-nums">{String(row.actual_target)}</td>
                            <td className="py-2.5 px-3 text-center font-bold text-[#5267F2] tabular-nums">{String(row.predicted_value)}</td>
                            <td className="py-2.5 px-3 text-center font-semibold">{row.predicted_outcome}</td>
                            <td className="py-2.5 px-3 text-center tabular-nums">{Math.round((row.fail_probability || 0) * 100)}%</td>
                            <td className={`py-2.5 px-3 text-right font-bold ${row.match ? 'text-[#289E68]' : 'text-[#D95344]'}`}>
                              {row.match ? 'Match' : 'Miss'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="sa-card p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#1D2433]">
                Dataset "{activeDataset}" is currently Untrained
              </p>
              <p className="text-xs text-[#8A94A6]">
                Click <strong>Live Train Active Dataset & Save</strong> or <strong>Random + Live Train & Run</strong> to train live and store the model into <code>Trained_Models/</code>.
              </p>
            </div>
          )}
        </div>
      )}

      {/* 1. CLASSIFICATION */}
      {!loading && activeSubTab === 'classification' && classData && (
        <div className="space-y-5">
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

              {isBuiltin && (
                <select
                  value={clfMode}
                  onChange={(e) => { setClfMode(e.target.value); handleRunClassification(clfAlgo, e.target.value); }}
                  className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
                >
                  <option value="early_warning">Pre-Exam Features (No G1/G2)</option>
                  <option value="academic_stage">Full Features (With G1/G2)</option>
                </select>
              )}
            </div>

            <button onClick={() => handleRunClassification()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5267F2] text-white font-bold">
              <Play className="w-3.5 h-3.5" /> Re-Train
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pastel-kpi-mint rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Negative / At-Risk Recall</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{((classData.metrics?.recall_fail || 0) * 100).toFixed(1)}%</p>
            </div>
            <div className="pastel-kpi-lavender rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Test Accuracy</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{((classData.metrics?.accuracy || 0) * 100).toFixed(1)}%</p>
            </div>
            <div className="pastel-kpi-coral rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">At-Risk F1-Score</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{((classData.metrics?.f1_fail || 0) * 100).toFixed(1)}%</p>
            </div>
            <div className="sa-card p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">ROC-AUC Score</p>
              <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">{(classData.metrics?.roc_auc || 0).toFixed(3)}</p>
            </div>
          </div>

          <div className="sa-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#1D2433]">Classifier Comparison Metrics</h3>
            <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Algorithm</th>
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="sa-card p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#1D2433]">Confusion Matrix (2×2 Test Split)</h3>
              {classData.confusion_matrix && (
                <div className="grid grid-cols-2 gap-3 text-center text-xs">
                  <div className="p-4 rounded-xl bg-[#EAF8F1] border border-[#CAEDDC]">
                    <p className="text-[10px] font-bold uppercase text-[#289E68]">True Negative (TN)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[0][0]}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FDF2EB] border border-[#FADCC8]">
                    <p className="text-[10px] font-bold uppercase text-[#D9773E]">False Positive (FP)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[0][1]}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FCEFEB] border border-[#F8D4CD]">
                    <p className="text-[10px] font-bold uppercase text-[#D95344]">False Negative (FN)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[1][0]}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F2F0FE] border border-[#E5E0FC]">
                    <p className="text-[10px] font-bold uppercase text-[#5267F2]">True Positive (TP)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{classData.confusion_matrix[1][1]}</p>
                  </div>
                </div>
              )}
            </div>

            <div ref={rocRef} className="sa-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1D2433]">ROC Curves</h3>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                  <span className="text-[#5267F2]">● Logistic</span>
                  <span className="text-[#49C98E]">● Tree</span>
                  <span className="text-[#EE786A]">● SVM</span>
                  <ChartExportButtons targetRef={rocRef} filenameBase={`roc_curves_${activeDataset}`} />
                </div>
              </div>
              <svg viewBox="0 0 320 220" className="w-full h-56 overflow-visible">
                <rect x="35" y="10" width="270" height="180" fill="#FAFBFD" stroke="#E5EAF3" />
                <line x1="35" y1="190" x2="305" y2="10" stroke="#CBD5E1" strokeDasharray="4 4" />
                {Object.entries(classData.roc_series || {}).map(([name, s]) => {
                  const color = name.includes('Logistic') ? '#5267F2' : name.includes('Tree') ? '#49C98E' : '#EE786A';
                  const pts = (s.points || []).map(p => `${35 + p.fpr * 270},${190 - p.tpr * 180}`).join(' ');
                  return <polyline key={name} fill="none" stroke={color} strokeWidth="2.2" points={pts} />;
                })}
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* 2. REGRESSION */}
      {!loading && activeSubTab === 'regression' && regData && (
        <div className="space-y-5">
          <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3]">
                <button onClick={() => { setRegType('multiple'); handleRunRegression('multiple', simpleFeat, regMode); }} className={`px-3 py-1.5 rounded-lg font-bold ${regType === 'multiple' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}>
                  Multiple Linear
                </button>
                <button onClick={() => { setRegType('simple'); handleRunRegression('simple', simpleFeat, regMode); }} className={`px-3 py-1.5 rounded-lg font-bold ${regType === 'simple' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}>
                  Simple OLS
                </button>
              </div>

              {regType === 'simple' ? (
                <select value={simpleFeat} onChange={(e) => { setSimpleFeat(e.target.value); handleRunRegression('simple', e.target.value, regMode); }} className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold">
                  {numericFeatures.map(f => <option key={f} value={f}>Feature: {f}</option>)}
                </select>
              ) : isBuiltin && (
                <select value={regMode} onChange={(e) => { setRegMode(e.target.value); handleRunRegression('multiple', simpleFeat, e.target.value); }} className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold">
                  <option value="early_warning">Pre-Exam Features</option>
                  <option value="academic_stage">Full Features (With G1/G2)</option>
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pastel-kpi-lavender rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">R² Score</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{regData.metrics?.test_r2 ?? '--'}</p>
            </div>
            <div className="pastel-kpi-mint rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">MAE</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{regData.metrics?.test_mae ?? '--'}</p>
            </div>
            <div className="pastel-kpi-coral rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">RMSE</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">{regData.metrics?.test_rmse ?? '--'}</p>
            </div>
            <div className="sa-card p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">MSE</p>
              <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">{regData.metrics?.test_mse ?? '--'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div ref={regScatterRef} className="sa-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1D2433]">Actual Vs Predicted ({targetCol})</h3>
                <ChartExportButtons targetRef={regScatterRef} filenameBase={`actual_vs_predicted_${targetCol}`} />
              </div>
              <svg viewBox="0 0 320 220" className="w-full h-56 overflow-visible">
                <rect x="35" y="10" width="270" height="180" fill="#FAFBFD" stroke="#E5EAF3" />
                <line x1="35" y1="190" x2="305" y2="10" stroke="#EE786A" strokeWidth="1.5" strokeDasharray="4 4" />
                {regPts.map((pt, idx) => {
                  const span = Math.max(1e-5, maxActual - minActual);
                  const x = 35 + ((pt.actual - minActual) / span) * 270;
                  const y = 190 - ((pt.predicted - minActual) / span) * 180;
                  return <circle key={idx} cx={x} cy={y} r="3.5" fill="#5267F2" fillOpacity="0.65" />;
                })}
                <text x="170" y="210" textAnchor="middle" className="fill-[#64748B] text-[10px] font-semibold">Actual {targetCol}</text>
              </svg>
            </div>

            <div className="sa-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#1D2433]">Standardized Feature Coefficients</h3>
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {(regData.coefficients || []).slice(0, 10).map((c, idx) => {
                  const coef = Number(c.Coefficient ?? c.coefficient ?? 0);
                  const isPos = coef >= 0;
                  return (
                    <div key={idx} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-[#1D2433]">{c.Feature}</span>
                        <span className={`font-bold tabular-nums ${isPos ? 'text-[#289E68]' : 'text-[#D95344]'}`}>
                          {isPos ? `+${coef.toFixed(2)}` : coef.toFixed(2)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EFF2F8] overflow-hidden">
                        <div style={{ width: `${Math.min(100, Math.abs(coef) * 22)}%` }} className={`h-full rounded-full ${isPos ? 'bg-[#49C98E]' : 'bg-[#EE786A]'}`}></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. FAIRNESS */}
      {!loading && activeSubTab === 'fairness' && fairnessData && (
        <div className="sa-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#1D2433]">Subgroup Fairness Audit ({fairnessData.demographic_col})</h3>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(fairnessData.available_attributes || ['sex', 'school', 'address', 'Medu', 'famsize']).map(attr => (
                <button
                  key={attr}
                  onClick={() => handleRunFairness(attr)}
                  className={`px-3 py-1.5 rounded-xl font-bold capitalize ${
                    fairAttr === attr ? 'bg-[#5267F2] text-white' : 'bg-[#F4F6FA] text-[#525E75] border border-[#E5EAF3]'
                  }`}
                >
                  {attr}
                </button>
              ))}
            </div>
          </div>

          {fairnessData.disparities && fairnessData.disparities.disparate_impact_ratio !== undefined && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className={`rounded-2xl p-4 ${fairnessData.disparities.meets_four_fifths_rule ? 'pastel-kpi-mint' : 'pastel-kpi-coral'}`}>
                <p className="text-[11px] font-semibold text-[#525E75]">Disparate Impact Ratio</p>
                <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                  {fairnessData.disparities.disparate_impact_ratio?.toFixed(3)}
                </p>
                <p className="text-[10px] font-bold mt-0.5 text-[#1D2433]">
                  {fairnessData.disparities.meets_four_fifths_rule ? 'Meets ≥ 0.80 Rule' : 'Below 0.80 Threshold'}
                </p>
              </div>
              <div className="pastel-kpi-lavender rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-[#525E75]">Equal Opportunity Diff</p>
                <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                  {((fairnessData.disparities.equal_opportunity_difference || 0) * 100).toFixed(1)}%
                </p>
              </div>
              <div className="sa-card p-4">
                <p className="text-[11px] font-semibold text-[#525E75]">Predictive Parity Diff</p>
                <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                  {((fairnessData.disparities.predictive_parity_difference || 0) * 100).toFixed(1)}%
                </p>
              </div>
            </div>
          )}

          <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-2.5 px-3">Subgroup</th>
                  <th className="py-2.5 px-3 text-center">N</th>
                  <th className="py-2.5 px-3 text-center">Selection Rate</th>
                  <th className="py-2.5 px-3 text-center">Accuracy</th>
                  <th className="py-2.5 px-3 text-center">Fail Recall</th>
                  <th className="py-2.5 px-3 text-right">FPR / FNR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75]">
                {(fairnessData.fairness_table || []).map((r, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-3 font-bold text-[#1D2433]">{r.Subgroup}</td>
                    <td className="py-2.5 px-3 text-center tabular-nums">{r['Sample Size (N)']}</td>
                    <td className="py-2.5 px-3 text-center tabular-nums">{r['Selection Rate (Predicted Pass)']}</td>
                    <td className="py-2.5 px-3 text-center tabular-nums">{r['Accuracy']}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-[#289E68] tabular-nums">{r['Fail Recall (At-Risk Catch)']}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{r['False Positive Rate (FPR)']} / {r['False Negative Rate (FNR)']}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. CLUSTERING */}
      {!loading && activeSubTab === 'clustering' && clusterData && (
        <div className="space-y-5">
          <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3]">
                <button onClick={() => { setClusterMethod('kmeans'); handleRunClustering(clusterK, 'kmeans'); }} className={`px-3 py-1.5 rounded-lg font-bold ${clusterMethod === 'kmeans' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}>K-Means</button>
                <button onClick={() => { setClusterMethod('hierarchical'); handleRunClustering(clusterK, 'hierarchical'); }} className={`px-3 py-1.5 rounded-lg font-bold ${clusterMethod === 'hierarchical' ? 'bg-white text-[#5267F2] shadow-sm' : 'text-[#64748B]'}`}>Hierarchical</button>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#525E75]">K = {clusterK}</span>
                <input type="range" min="2" max="5" value={clusterK} onChange={(e) => { const nk = Number(e.target.value); setClusterK(nk); handleRunClustering(nk, clusterMethod); }} className="accent-[#5267F2]" />
              </div>
            </div>
            <span className="font-bold text-[#289E68] bg-[#EAF8F1] px-3 py-1.5 rounded-xl border border-[#CAEDDC]">
              Best Silhouette K = {clusterData.best_k_silhouette}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(clusterData.profiles || []).map((prof, idx) => {
              const cardClasses = ['pastel-kpi-lavender', 'pastel-kpi-mint', 'pastel-kpi-coral', 'sa-card', 'sa-card'];
              return (
                <div key={idx} className={`${cardClasses[idx % cardClasses.length]} rounded-2xl p-4 space-y-1.5`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-[#525E75]">Cluster {prof.Cluster}</span>
                    <span className="text-xs font-extrabold text-[#1D2433] tabular-nums">N = {prof['Students Count'] ?? prof.Count}</span>
                  </div>
                  <h4 className="text-sm font-extrabold text-[#1D2433]">{prof['Assigned Label']}</h4>
                  <p className="text-xs text-[#525E75] tabular-nums">Share: {prof['Percentage (%)']}</p>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div ref={pcaRef} className="sa-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1D2433]">2D PCA Cluster Projection</h3>
                <ChartExportButtons targetRef={pcaRef} filenameBase={`pca_clusters_${activeDataset}`} />
              </div>
              <svg viewBox="0 0 320 220" className="w-full h-56 overflow-visible">
                <rect x="30" y="10" width="280" height="185" fill="#FAFBFD" stroke="#E5EAF3" />
                {(clusterData.pca_points || []).map((pt, i) => {
                  const palette = ['#8574F7', '#49C98E', '#EE786A', '#F5A479', '#5267F2'];
                  const x = Math.max(35, Math.min(305, 170 + pt.pca1 * 32));
                  const y = Math.max(15, Math.min(190, 102 - pt.pca2 * 32));
                  return <circle key={i} cx={x} cy={y} r="3" fill={palette[pt.cluster % palette.length]} fillOpacity="0.75" />;
                })}
              </svg>
            </div>
            {clusterData.dendrogram_base64 && (
              <div className="sa-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#1D2433]">Hierarchical Ward Dendrogram</h3>
                <img src={clusterData.dendrogram_base64} alt="Dendrogram" className="w-full rounded-xl border border-[#EDF1F7]" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. 5-FOLD STRATIFIED CV */}
      {!loading && activeSubTab === 'cv' && cvData && (
        <div className="space-y-5">
          <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <select value={cvModel} onChange={(e) => { setCvModel(e.target.value); handleRunCV(e.target.value); }} className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]">
              <option value="random_forest">Random Forest (100 Trees)</option>
              <option value="decision_tree">Single Decision Tree</option>
              <option value="logistic_regression">Logistic Regression</option>
            </select>
            <span className="font-bold text-[#5267F2] bg-[#EEF0FE] px-3 py-1.5 rounded-xl">5-Fold Stratified Cross-Validation</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pastel-kpi-lavender rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">CV Accuracy</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((cvData.cv_summary?.val_accuracy_mean || 0) * 100).toFixed(1)}%
              </p>
              <p className="text-[10px] text-[#7E88A0]">± {((cvData.cv_summary?.val_accuracy_std || 0) * 100).toFixed(1)}%</p>
            </div>
            <div className="pastel-kpi-mint rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">CV Fail F1-Score</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((cvData.cv_summary?.val_fail_f1_mean || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="pastel-kpi-coral rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">CV Fail Recall</p>
              <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((cvData.cv_summary?.val_fail_recall_mean || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="sa-card p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">CV ROC-AUC</p>
              <p className="text-2xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                {(cvData.cv_summary?.val_roc_auc_mean || 0).toFixed(3)}
              </p>
            </div>
          </div>

          <div className="sa-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#1D2433]">Random Forest Feature Importances (Top 10)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
              {(cvData.feature_importances_table || []).slice(0, 10).map((f, idx) => {
                const imp = Number(f['Importance (MDI)'] ?? f.Importance ?? 0);
                return (
                  <div key={idx} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-[#1D2433]">{f.Feature}</span>
                      <span className="font-bold text-[#5267F2] tabular-nums">{(imp * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EFF2F8] overflow-hidden">
                      <div style={{ width: `${Math.min(100, imp * 600)}%` }} className="h-full rounded-full bg-[#8574F7]"></div>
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
