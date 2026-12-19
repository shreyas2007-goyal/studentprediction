import React, { useState, useEffect } from 'react';
import {
  FolderPlus,
  Upload,
  CheckCircle2,
  Trash2,
  Sliders,
  Sparkles,
  FlaskConical,
  FileSpreadsheet,
  AlertCircle,
  Shuffle,
  HardDrive,
  Play
} from 'lucide-react';
import {
  uploadDatasetFile,
  configureDataset,
  deleteDatasetById,
  runDataCleaning,
  selectRandomDataset,
  liveTrainSelectedModel,
  getSavedModelsList,
  loadSavedModelById,
  deleteSavedModelById
} from '../services/api';

export default function DatasetManager({
  datasetsCatalog = [],
  mlState,
  onDatasetChanged,
  onDatasetSwitch
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [customName, setCustomName] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  // Active target & column exclusion config
  const [targetCol, setTargetCol] = useState(mlState?.target_col || 'G3');
  const [cutoff, setCutoff] = useState(mlState?.cutoff ?? 10);
  const [positiveLabel, setPositiveLabel] = useState(mlState?.positive_label || '');
  const [excludedCols, setExcludedCols] = useState(mlState?.excluded_cols || []);

  // Cleaning, Live Training & Saved Models folder state
  const [cleaningBusy, setCleaningBusy] = useState(false);
  const [trainingBusy, setTrainingBusy] = useState(false);
  const [randomBusy, setRandomBusy] = useState(false);
  const [algorithm, setAlgorithm] = useState('logistic_regression');
  const [liveResult, setLiveResult] = useState(null);
  const [savedModels, setSavedModels] = useState([]);

  const refreshSavedModels = async () => {
    try {
      const res = await getSavedModelsList();
      if (res?.success) setSavedModels(res.data.saved_models || []);
    } catch (e) {
      // ignore initial check error
    }
  };

  useEffect(() => {
    refreshSavedModels();
  }, [mlState?.active_dataset_id]);

  useEffect(() => {
    if (mlState) {
      setTargetCol(mlState.target_col || 'G3');
      setCutoff(mlState.cutoff ?? 10);
      setPositiveLabel(mlState.positive_label || '');
      setExcludedCols(mlState.excluded_cols || []);
    }
  }, [mlState?.active_dataset_id, mlState?.target_col]);

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Please select a CSV, TXT, XLSX, XLS, or DOCX file.');
      return;
    }
    setUploading(true);
    setUploadError('');
    setStatusBanner('');
    setLiveResult(null);

    try {
      const res = await uploadDatasetFile(selectedFile, customName, sheetName);
      if (res?.success) {
        setStatusBanner(res.data?.message || 'Dataset loaded successfully.');
        setSelectedFile(null);
        setCustomName('');
        setSheetName('');
        if (onDatasetChanged) await onDatasetChanged();
      } else {
        const msg = res?.error || 'The dataset you are trying to upload is not valid. Upload a valid dataset.';
        setUploadError(msg);
        if (typeof window !== 'undefined' && window.alert) window.alert(msg);
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'The dataset you are trying to upload is not valid. Upload a valid dataset.';
      setUploadError(msg);
      if (typeof window !== 'undefined' && window.alert) window.alert(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveConfig = async () => {
    setStatusBanner('');
    setUploadError('');
    try {
      await configureDataset({
        target_col: targetCol,
        cutoff: Number(cutoff),
        positive_label: positiveLabel || undefined,
        excluded_cols: excludedCols
      });
      setStatusBanner(`Target column set to '${targetCol}' (${excludedCols.length} excluded columns).`);
      if (onDatasetChanged) await onDatasetChanged();
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    }
  };

  const handleQuickClean = async () => {
    setCleaningBusy(true);
    setUploadError('');
    try {
      const res = await runDataCleaning({
        drop_duplicates: true,
        impute_numerical_strategy: 'median',
        cap_outliers: true,
        save_as_active: true
      });
      if (res?.success) {
        const s = res.data.summary;
        setStatusBanner(
          `Dataset cleaned: ${s.final_rows ?? s.initial_rows} rows kept, ${s.duplicates_removed || 0} duplicates removed, nulls reduced from ${s.initial_nulls ?? 0} to ${s.final_nulls ?? 0}.`
        );
        if (onDatasetChanged) await onDatasetChanged();
      }
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    } finally {
      setCleaningBusy(false);
    }
  };

  const handleRandomPick = async (runLive = false) => {
    setRandomBusy(true);
    setUploadError('');
    setStatusBanner('');
    try {
      const res = await selectRandomDataset({
        scope: 'kaggle',
        run_live: runLive,
        algorithm
      });
      if (res?.success) {
        const name = res.data.active_dataset_name;
        if (runLive && res.data.live_result) {
          setLiveResult(res.data.live_result.summary);
          setStatusBanner(`Randomly selected '${name}', trained model live, and saved to Trained_Models/.`);
          await refreshSavedModels();
        } else {
          setLiveResult(null);
          setStatusBanner(`Selected random dataset '${name}' (Untrained). Click "Live Train & Save" to train on it.`);
        }
        if (onDatasetChanged) await onDatasetChanged();
      }
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    } finally {
      setRandomBusy(false);
    }
  };

  const handleLiveTrain = async () => {
    setTrainingBusy(true);
    setUploadError('');
    setStatusBanner('');
    try {
      const res = await liveTrainSelectedModel({ algorithm, mode: 'early_warning' });
      if (res?.success) {
        setLiveResult(res.data.summary);
        setStatusBanner(`Trained '${res.data.summary?.dataset_name}' and saved model files to ${res.data.saved_folder}`);
        await refreshSavedModels();
        if (onDatasetChanged) await onDatasetChanged();
      }
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    } finally {
      setTrainingBusy(false);
    }
  };

  const handleLoadSaved = async (dsId) => {
    setUploadError('');
    try {
      const res = await loadSavedModelById(dsId);
      if (res?.success) {
        setLiveResult(res.data.summary);
        setStatusBanner(`Loaded saved model for '${res.data.summary?.dataset_name}' from Trained_Models/.`);
        if (onDatasetChanged) await onDatasetChanged();
      }
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    }
  };

  const handleDeleteSavedModel = async (dsId) => {
    try {
      await deleteSavedModelById(dsId);
      if (liveResult?.dataset_id === dsId) setLiveResult(null);
      await refreshSavedModels();
      if (onDatasetChanged) await onDatasetChanged();
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this uploaded database permanently?')) return;
    try {
      await deleteDatasetById(id);
      setLiveResult(null);
      if (onDatasetChanged) await onDatasetChanged();
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    }
  };

  const toggleExcludedCol = (col) => {
    if (col === targetCol) return;
    setExcludedCols(prev =>
      prev.includes(col) ? prev.filter(c => c !== col) : [...prev, col]
    );
  };

  const allCols = mlState?.columns_list || [];
  const isTargetNumeric = (mlState?.numerical_columns || []).includes(targetCol);

  return (
    <div className="space-y-4">
      {/* Banner Feedback */}
      {statusBanner && (
        <div className="p-3 rounded-xl bg-[#EAF8F1] border border-[#CAEDDC] text-[#289E68] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}
      {uploadError && (
        <div className="p-3 rounded-xl bg-[#FCEFEB] border border-[#F8D4CD] text-[#D95344] text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* PREDEFINED DATASETS & UNIVERSAL CUSTOM DATASET GUIDE */}
      <div className="sa-card p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#5267F2]" />
            Preloaded Student Datasets ({datasetsCatalog.length} Built-in + Kaggle) &amp; Universal Custom Upload
          </h2>
          <span className="text-[11px] font-semibold text-[#289E68] bg-[#EAF8F1] px-2.5 py-0.5 rounded-full">
            Supports CSV, XLSX, XLS, TXT &amp; DOCX
          </span>
        </div>
        <p className="text-xs text-[#525E75] leading-relaxed">
          Ready-to-use predefined datasets include UCI <strong>Mathematics</strong> (395 rows) and <strong>Portuguese</strong> (649 rows), plus 6 Kaggle student prediction datasets (<strong>StudentPerformanceFactors</strong> · 6,607 rows, <strong>Student_Performance</strong> · 10,000 rows, <strong>Student_performance_data</strong> · 2,392 rows, <strong>student_habits_performance</strong> · 1,000 rows, <strong>StudentsPerformance</strong> · 1,000 rows, and <strong>xAPI-Edu-Data</strong> · 480 rows).
          Upload <strong>any custom student prediction dataset</strong> below and the pipeline automatically detects target outcomes, numeric/categorical columns, cleaning, charts, training, and predictions.
        </p>
      </div>

      {/* RANDOM DATASET & LIVE TRAINING BAR */}
      <div className="sa-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
              <Shuffle className="w-5 h-5 text-[#5267F2]" />
              Random Dataset & Live Model Trainer
            </h2>
            <p className="text-xs text-[#8A94A6] mt-0.5">
              Kaggle files stay in <code>Kaggle_Datasets/</code> untrained until you select one and train live into <code>Trained_Models/</code>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
            >
              <option value="logistic_regression">Logistic Regression</option>
              <option value="decision_tree">Decision Tree</option>
              <option value="svm">SVM (RBF)</option>
              <option value="random_forest">Random Forest</option>
            </select>

            <button
              type="button"
              onClick={() => handleRandomPick(false)}
              disabled={randomBusy || trainingBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] border border-[#D4DBFD] font-bold disabled:opacity-60"
            >
              <Shuffle className="w-3.5 h-3.5" />
              {randomBusy ? 'Selecting...' : 'Pick Random Dataset'}
            </button>

            <button
              type="button"
              onClick={() => handleRandomPick(true)}
              disabled={randomBusy || trainingBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#49C98E] hover:bg-[#3BB57C] text-white font-bold shadow-sm disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" />
              {randomBusy ? 'Running...' : 'Random Dataset + Live Train'}
            </button>
          </div>
        </div>

        {/* Live Output Strip when a model is run */}
        {liveResult && (
          <div className="pt-3 border-t border-[#EDF1F7] space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="pastel-kpi-lavender rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-[#525E75]">Test Accuracy ({liveResult.dataset_name})</p>
                <p className="text-xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                  {((liveResult.classification_metrics?.accuracy || 0) * 100).toFixed(1)}%
                </p>
              </div>
              <div className="pastel-kpi-mint rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-[#525E75]">Fail Class Recall</p>
                <p className="text-xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                  {((liveResult.classification_metrics?.recall_fail || 0) * 100).toFixed(1)}%
                </p>
              </div>
              <div className="pastel-kpi-coral rounded-2xl p-4">
                <p className="text-[11px] font-semibold text-[#525E75]">ROC-AUC</p>
                <p className="text-xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                  {(liveResult.classification_metrics?.roc_auc || 0).toFixed(3)}
                </p>
              </div>
              <div className="sa-card p-4">
                <p className="text-[11px] font-semibold text-[#525E75]">Regression R²</p>
                <p className="text-xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                  {liveResult.regression_metrics ? liveResult.regression_metrics.test_r2 : 'Categorical'}
                </p>
              </div>
            </div>

            {Array.isArray(liveResult.sample_predictions) && liveResult.sample_predictions.length > 0 && (
              <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                    <tr>
                      <th className="py-2 px-3">Sample Record</th>
                      <th className="py-2 px-3 text-center">Actual ({liveResult.target_col})</th>
                      <th className="py-2 px-3 text-center">Predicted Output</th>
                      <th className="py-2 px-3 text-center">Outcome</th>
                      <th className="py-2 px-3 text-right">Match</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                    {liveResult.sample_predictions.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#F7F9FC]">
                        <td className="py-2 px-3 font-bold text-[#1D2433]">{row.record_ref}</td>
                        <td className="py-2 px-3 text-center tabular-nums">{String(row.actual_target)}</td>
                        <td className="py-2 px-3 text-center font-bold text-[#5267F2] tabular-nums">{String(row.predicted_value)}</td>
                        <td className="py-2 px-3 text-center font-semibold">{row.predicted_outcome}</td>
                        <td className={`py-2 px-3 text-right font-bold ${row.match ? 'text-[#289E68]' : 'text-[#D95344]'}`}>
                          {row.match ? 'Match' : 'Miss'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* TOP ROW: Upload Any Format (5 cols) + Datasets Catalog (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Upload Card */}
        <div className="xl:col-span-5 sa-card p-5 space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
              <FolderPlus className="w-5 h-5 text-[#5267F2]" />
              Upload Custom Dataset
            </h2>
            <p className="text-xs text-[#8A94A6] mt-0.5">
              Formats: <strong>.CSV, .TXT, .XLSX, .XLS, .DOCX</strong>
            </p>
          </div>

          <form onSubmit={handleUploadSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Dataset Name (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Exam Scores 2026"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433] focus:outline-none focus:border-[#5267F2]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Choose File</label>
              <label className="flex flex-col items-center justify-center p-5 rounded-xl border-2 border-dashed border-[#D6DFEF] bg-[#FAFBFD] hover:border-[#5267F2] cursor-pointer transition-colors text-center">
                <Upload className="w-6 h-6 text-[#5267F2] mb-1.5" />
                <span className="font-bold text-[#1D2433]">
                  {selectedFile ? selectedFile.name : 'Click to select .csv, .txt, .xlsx, or .docx'}
                </span>
                <span className="text-[11px] text-[#8A94A6] mt-0.5">Max 25 MB</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.xlsx,.xls,.docx"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            {selectedFile && /\.xlsx?$/i.test(selectedFile.name) && (
              <div>
                <label className="block font-semibold text-[#525E75] mb-1">Excel Sheet Name (Optional)</label>
                <input
                  type="text"
                  placeholder="Default: First worksheet"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={uploading}
              className="w-full py-2.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Upload className="w-4 h-4" />
              {uploading ? 'Parsing...' : 'Upload & Activate'}
            </button>
          </form>
        </div>

        {/* Registered Databases Catalog Table */}
        <div className="xl:col-span-7 sa-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#8574F7]" />
              Available Datasets ({datasetsCatalog.length})
            </h3>
            <span className="text-[11px] text-[#8A94A6]">Click any row to select (not trained until executed)</span>
          </div>

          <div className="rounded-xl overflow-hidden border border-[#F5E1DC] max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold sticky top-0">
                <tr>
                  <th className="py-2.5 px-3">Dataset Name</th>
                  <th className="py-2.5 px-3 text-center">Folder</th>
                  <th className="py-2.5 px-3 text-center">Rows × Cols</th>
                  <th className="py-2.5 px-3 text-center">Target</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                {datasetsCatalog.map(ds => {
                  const isActive = ds.id === mlState?.active_dataset_id;
                  return (
                    <tr
                      key={ds.id}
                      onClick={() => onDatasetSwitch && onDatasetSwitch(ds.id)}
                      className={`cursor-pointer transition-colors ${isActive ? 'bg-[#EEF0FE]/70' : 'hover:bg-[#F7F9FC]'}`}
                    >
                      <td className="py-2.5 px-3 font-bold text-[#1D2433]">
                        {ds.name}
                        {isActive && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-[#5267F2] text-white text-[9px] font-bold">
                            ACTIVE
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center text-[10px] font-mono text-[#64748B]">
                        {ds.is_kaggle ? 'Kaggle_Datasets' : ds.is_builtin ? 'data' : 'uploaded'}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-semibold">
                        {ds.rows} × {ds.columns}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px] text-[#5267F2]">
                        {ds.target_col}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {ds.is_trained ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#EAF8F1] text-[#289E68] text-[10px] font-bold">
                            Trained
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[#F4F6FA] text-[#8A94A6] text-[10px] font-semibold">
                            Untrained
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                        {!ds.is_builtin && !ds.is_kaggle ? (
                          <button
                            onClick={(e) => handleDelete(ds.id, e)}
                            className="p-1 text-[#8A94A6] hover:text-[#EE786A]"
                            title="Delete Dataset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold text-[#8A94A6]">
                            {ds.is_kaggle ? 'Saved CSV' : 'Default'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SAVED TRAINED MODELS FOLDER (Trained_Models/) */}
      <div className="sa-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#49C98E]" />
            Saved Models Folder (<code>Trained_Models/</code> · {savedModels.length})
          </h3>
          <span className="text-[11px] text-[#8A94A6]">Models are saved to disk only after live training</span>
        </div>

        {savedModels.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#EDF1F7] text-xs text-[#8A94A6]">
            No models trained yet. Select a dataset or click <strong>Random Dataset + Live Train</strong> to save a trained model into <code>Trained_Models/</code>.
          </div>
        ) : (
          <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-2.5 px-3">Dataset</th>
                  <th className="py-2.5 px-3">Algorithm</th>
                  <th className="py-2.5 px-3 text-center">Accuracy</th>
                  <th className="py-2.5 px-3 text-center">R²</th>
                  <th className="py-2.5 px-3 text-center">Trained At</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                {savedModels.map((m) => (
                  <tr key={m.dataset_id} className="hover:bg-[#F7F9FC]">
                    <td className="py-2.5 px-3 font-bold text-[#1D2433]">{m.dataset_name}</td>
                    <td className="py-2.5 px-3">{m.algorithm}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-[#289E68] tabular-nums">
                      {((m.classification_metrics?.accuracy || 0) * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-[#5267F2] tabular-nums">
                      {m.regression_metrics ? m.regression_metrics.test_r2 : '--'}
                    </td>
                    <td className="py-2.5 px-3 text-center text-[11px] tabular-nums">
                      {m.trained_at ? new Date(m.trained_at).toLocaleString() : '--'}
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-2">
                      <button
                        onClick={() => handleLoadSaved(m.dataset_id)}
                        className="px-2.5 py-1 rounded-lg bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] font-bold text-[11px]"
                      >
                        Run Saved
                      </button>
                      <button
                        onClick={() => handleDeleteSavedModel(m.dataset_id)}
                        className="p-1 text-[#8A94A6] hover:text-[#EE786A] align-middle"
                        title="Remove saved model folder"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CONFIGURE TARGET, CLEAN & LIVE TRAIN */}
      <div className="sa-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#5267F2]" />
              Active Dataset Settings: "{mlState?.active_dataset_name}"
            </h3>
            <p className="text-xs text-[#8A94A6]">
              Configure target variable, cutoff, excluded columns, or live train on this dataset
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={handleQuickClean}
              disabled={cleaningBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] font-bold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {cleaningBusy ? 'Cleaning...' : 'Clean Active Dataset'}
            </button>

            <button
              onClick={handleLiveTrain}
              disabled={trainingBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold shadow-sm disabled:opacity-60"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {trainingBusy ? 'Training...' : 'Live Train & Save Model'}
            </button>
          </div>
        </div>

        {/* Target Settings Form */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-2 border-t border-[#EDF1F7]">
          <div>
            <label className="block font-semibold text-[#525E75] mb-1">Target Column</label>
            <select
              value={targetCol}
              onChange={(e) => setTargetCol(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
            >
              {allCols.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {isTargetNumeric ? (
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">
                Pass Cutoff (&gt;= Threshold)
              </label>
              <input
                type="number"
                step="0.1"
                value={cutoff}
                onChange={(e) => setCutoff(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
              />
            </div>
          ) : (
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">
                Positive Class Label
              </label>
              <input
                type="text"
                value={positiveLabel}
                onChange={(e) => setPositiveLabel(e.target.value)}
                placeholder="e.g. yes, H, 1"
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
              />
            </div>
          )}

          <div className="flex items-end">
            <button
              onClick={handleSaveConfig}
              className="w-full py-2 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] font-bold"
            >
              Apply Settings
            </button>
          </div>
        </div>

        {/* Feature Selection Checkboxes */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold text-[#525E75]">
            Click columns to toggle inclusion in model training:
          </p>
          <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-3 rounded-xl bg-[#FAFBFD] border border-[#EDF1F7]">
            {allCols.map(col => {
              const isTarget = col === targetCol;
              const isIncluded = !isTarget && !excludedCols.includes(col);
              return (
                <button
                  type="button"
                  key={col}
                  disabled={isTarget}
                  onClick={() => toggleExcludedCol(col)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                    isTarget
                      ? 'bg-[#FCEFEB] text-[#D95344] border-[#F8D4CD] cursor-not-allowed'
                      : isIncluded
                      ? 'bg-[#EAF8F1] text-[#289E68] border-[#CAEDDC]'
                      : 'bg-[#F4F6FA] text-[#8A94A6] border-[#E5EAF3] line-through'
                  }`}
                >
                  {col} {isTarget ? '(TARGET)' : ''}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
