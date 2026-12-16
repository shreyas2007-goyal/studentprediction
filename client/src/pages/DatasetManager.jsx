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
  AlertCircle
} from 'lucide-react';
import {
  uploadDatasetFile,
  configureDataset,
  deleteDatasetById,
  runDataCleaning,
  trainAllModels
} from '../services/api';

export default function DatasetManager({
  datasetsCatalog = [],
  mlState,
  onDatasetChanged,
  onDatasetSwitch,
  setActiveTab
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

  // Quick clean & train states
  const [cleaningBusy, setCleaningBusy] = useState(false);
  const [trainingBusy, setTrainingBusy] = useState(false);
  const [trainResult, setTrainResult] = useState(null);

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
    setTrainResult(null);

    try {
      const res = await uploadDatasetFile(selectedFile, customName, sheetName);
      if (res?.success) {
        setStatusBanner(res.data?.message || 'Dataset loaded successfully.');
        setSelectedFile(null);
        setCustomName('');
        setSheetName('');
        if (onDatasetChanged) await onDatasetChanged();
      } else {
        setUploadError(res?.error || 'Could not parse dataset file.');
      }
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message || 'Upload failed.');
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
          `Dataset cleaned: ${s.final_rows ?? s.initial_rows} rows preserved, ${s.duplicates_removed || 0} duplicates removed, nulls reduced from ${s.initial_nulls ?? 0} to ${s.final_nulls ?? 0}.`
        );
        if (onDatasetChanged) await onDatasetChanged();
      }
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    } finally {
      setCleaningBusy(false);
    }
  };

  const handleTrainAll = async () => {
    setTrainingBusy(true);
    setUploadError('');
    try {
      const res = await trainAllModels({ mode: 'early_warning' });
      if (res?.success) {
        setTrainResult(res.data);
        setStatusBanner(`Trained Classification, Regression, Ensemble 5-Fold CV & Clustering on '${res.data.dataset_name}'.`);
      }
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    } finally {
      setTrainingBusy(false);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this uploaded database permanently?')) return;
    try {
      await deleteDatasetById(id);
      setTrainResult(null);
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
    <div className="space-y-5">
      {/* Banner Feedback */}
      {statusBanner && (
        <div className="p-3.5 rounded-xl bg-[#EAF8F1] border border-[#CAEDDC] text-[#289E68] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}
      {uploadError && (
        <div className="p-3.5 rounded-xl bg-[#FCEFEB] border border-[#F8D4CD] text-[#D95344] text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* TOP ROW: Upload Any Format (5 cols) + Stored Databases Catalog (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Upload Card */}
        <div className="xl:col-span-5 sa-card p-5 space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
              <FolderPlus className="w-5 h-5 text-[#5267F2]" />
              Add New Database / Dataset
            </h2>
            <p className="text-xs text-[#8A94A6] mt-0.5">
              Supported formats: <strong>.CSV, .TXT, .XLSX, .XLS, .DOCX</strong> (tables or delimited text)
            </p>
          </div>

          <form onSubmit={handleUploadSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Dataset Display Name (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Semester Exam Data 2026"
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
                <span className="text-[11px] text-[#8A94A6] mt-0.5">Max 25 MB · Auto-detects delimiters & tables</span>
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
              {uploading ? 'Parsing & Registering...' : 'Upload & Activate Database'}
            </button>
          </form>
        </div>

        {/* Registered Databases Catalog Table */}
        <div className="xl:col-span-7 sa-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#8574F7]" />
              Available Databases ({datasetsCatalog.length})
            </h3>
            <span className="text-[11px] text-[#8A94A6]">Click any database to activate it across all modules</span>
          </div>

          <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-2.5 px-3">Database Name</th>
                  <th className="py-2.5 px-3 text-center">Format</th>
                  <th className="py-2.5 px-3 text-center">Rows × Cols</th>
                  <th className="py-2.5 px-3 text-center">Target</th>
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
                      <td className="py-2.5 px-3 text-center uppercase font-semibold text-[10px]">
                        {ds.file_type || 'csv'}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-semibold">
                        {ds.rows} × {ds.columns}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px] text-[#5267F2]">
                        {ds.target_col}
                      </td>
                      <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                        {!ds.is_builtin ? (
                          <button
                            onClick={(e) => handleDelete(ds.id, e)}
                            className="p-1 text-[#8A94A6] hover:text-[#EE786A]"
                            title="Delete Dataset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-[#8A94A6]">Preset</span>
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

      {/* STEP 2 & STEP 3: Configure Target Column, Clean, & Train */}
      <div className="sa-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#5267F2]" />
              Configure Target Variable & Train Models on "{mlState?.active_dataset_name}"
            </h3>
            <p className="text-xs text-[#8A94A6]">
              Select your target column (the output value to predict), threshold cutoff, and excluded/ID columns.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={handleQuickClean}
              disabled={cleaningBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] font-bold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {cleaningBusy ? 'Cleaning...' : 'Clean Active DB'}
            </button>

            <button
              onClick={handleTrainAll}
              disabled={trainingBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold shadow-sm"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {trainingBusy ? 'Training...' : 'Train All Models Now'}
            </button>
          </div>
        </div>

        {/* Target Settings Form */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-2 border-t border-[#EDF1F7]">
          <div>
            <label className="block font-semibold text-[#525E75] mb-1">Target Column to Predict</label>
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
                Pass / Positive Cutoff (&gt;= Threshold)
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
                placeholder="e.g. yes, Pass, 1"
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
              />
            </div>
          )}

          <div className="flex items-end">
            <button
              onClick={handleSaveConfig}
              className="w-full py-2 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] font-bold"
            >
              Apply Target & Feature Settings
            </button>
          </div>
        </div>

        {/* Feature Selection / Leakage Checkboxes */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold text-[#525E75]">
            Uncheck Columns to Exclude from Training (e.g. IDs or target-leaking columns):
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

        {/* Instant Train Results Summary */}
        {trainResult && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-3 border-t border-[#EDF1F7]">
            <div className="pastel-kpi-lavender rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Logistic Test Accuracy</p>
              <p className="text-xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((trainResult.classification_metrics?.accuracy || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="pastel-kpi-mint rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">At-Risk Recall (Fail)</p>
              <p className="text-xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((trainResult.classification_metrics?.recall_fail || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="pastel-kpi-coral rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">5-Fold CV Accuracy</p>
              <p className="text-xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                {((trainResult.cv_summary?.val_accuracy_mean || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="sa-card p-4">
              <p className="text-[11px] font-semibold text-[#525E75]">Regression R²</p>
              <p className="text-xl font-extrabold text-[#5267F2] mt-1 tabular-nums">
                {trainResult.regression_metrics ? trainResult.regression_metrics.test_r2 : 'Categorical Target'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
