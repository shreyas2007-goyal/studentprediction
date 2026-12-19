import React, { useState, useEffect } from 'react';
import {
  Target,
  Sliders,
  BarChart2,
  CheckCircle2,
  RotateCcw,
  Save,
  Loader2,
  AlertCircle,
  FileDown
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import MLProgressLoader from '../components/MLProgressLoader';
import { makePrediction, downloadFileWithWorkspace } from '../services/api';

const DEFAULT_UCI_INPUTS = {
  school: 'GP', sex: 'F', age: 16, address: 'U', famsize: 'GT3', Pstatus: 'T',
  Medu: 2, Fedu: 2, Mjob: 'other', Fjob: 'other', reason: 'course', guardian: 'mother',
  traveltime: 1, studytime: 2, failures: 0, schoolsup: 'no', famsup: 'yes', paid: 'no',
  activities: 'yes', nursery: 'yes', higher: 'yes', internet: 'yes', romantic: 'no',
  famrel: 4, freetime: 3, goout: 3, Dalc: 1, Walc: 1, health: 4, absences: 4, G1: 11, G2: 11
};

export default function Predictor({ mlState, onPredictionSaved }) {
  const isBuiltin = mlState?.is_builtin !== false;
  const activeDataset = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';
  const dynamicSchema = mlState?.input_schema || [];

  const [mode, setMode] = useState('early_warning');
  const [inputs, setInputs] = useState({});
  const [recordName, setRecordName] = useState('Sample #1');
  const [recordId, setRecordId] = useState('REC-001');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [exportMsg, setExportMsg] = useState('');

  // Sync dynamic defaults whenever dataset schema changes
  useEffect(() => {
    setResult(null);
    if (isBuiltin) {
      setInputs(DEFAULT_UCI_INPUTS);
    } else {
      const defaults = {};
      dynamicSchema.forEach(f => {
        defaults[f.name] = f.default;
      });
      setInputs(defaults);
    }
  }, [mlState?.active_dataset_id, isBuiltin, dynamicSchema.length]);

  const loadPreset = (type) => {
    if (type === 'highRisk') {
      setRecordName('Candidate A (High Risk)');
      setRecordId('REC-HR-01');
      setInputs({ ...DEFAULT_UCI_INPUTS, studytime: 1, failures: 3, absences: 18, higher: 'no', famsup: 'no', Walc: 4, G1: 6, G2: 5 });
    } else if (type === 'borderline') {
      setRecordName('Candidate B (Borderline)');
      setRecordId('REC-BL-02');
      setInputs({ ...DEFAULT_UCI_INPUTS, studytime: 2, failures: 1, absences: 8, higher: 'yes', G1: 9, G2: 10 });
    } else {
      setRecordName('Candidate C (Strong)');
      setRecordId('REC-HR-03');
      setInputs({ ...DEFAULT_UCI_INPUTS, studytime: 4, failures: 0, absences: 1, Medu: 4, Fedu: 4, higher: 'yes', G1: 16, G2: 17 });
    }
    setResult(null);
  };

  const handleField = (name, value) => {
    setInputs(prev => ({ ...prev, [name]: value }));
  };

  const handlePredict = async (e) => {
    if (e) e.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorMsg('');
    setExportMsg('');
    try {
      const sanitizedInputs = { ...inputs };
      if (!isBuiltin) {
        dynamicSchema.forEach((f) => {
          if (f.kind === 'numeric') {
            const raw = sanitizedInputs[f.name];
            const num = Number(raw);
            sanitizedInputs[f.name] = Number.isFinite(num) && raw !== '' && raw !== null && raw !== undefined ? num : f.default;
          }
        });
      }
      const res = await makePrediction({
        mode,
        cohort: activeDataset,
        student_id: recordId.trim() || 'REC-001',
        student_name: recordName.trim() || 'Sample Record',
        inputs: sanitizedInputs,
        isCustomDataset: !isBuiltin
      });
      if (res?.success) {
        setResult(res.data);
        if (onPredictionSaved) onPredictionSaved();
      } else {
        setErrorMsg(res?.error || 'Prediction failed. Please review your input values and retry.');
      }
    } catch (err) {
      const serverErr = err.response?.data?.error;
      const errText =
        typeof serverErr === 'string'
          ? serverErr
          : serverErr && typeof serverErr === 'object'
          ? Object.values(serverErr).join(' ')
          : err.code === 'ECONNABORTED'
          ? 'Prediction timed out while waking the server. Please click Compute again.'
          : err.message || 'Prediction failed. Please try again.';
      setErrorMsg(errText);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickCsvExport = async () => {
    setExportMsg('');
    try {
      await downloadFileWithWorkspace('/api/ml/export/history-csv', 'prediction_history.csv');
      setExportMsg('Downloaded prediction_history.csv');
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Could not export CSV log.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="sa-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <Target className="w-5 h-5 text-[#5267F2]" />
            Outcome Predictor ({activeDataset} · Target: {targetCol})
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Predicts target value and Pass/Fail class using trained model
          </p>
        </div>

        {isBuiltin && (
          <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-xs">
            <button
              type="button"
              onClick={() => setMode('early_warning')}
              className={`px-3.5 py-2 rounded-lg font-bold transition-all ${
                mode === 'early_warning' ? 'bg-[#5267F2] text-white shadow-sm' : 'text-[#64748B]'
              }`}
            >
              Pre-Exam (No G1/G2)
            </button>
            <button
              type="button"
              onClick={() => setMode('academic_stage')}
              className={`px-3.5 py-2 rounded-lg font-bold transition-all ${
                mode === 'academic_stage' ? 'bg-[#5267F2] text-white shadow-sm' : 'text-[#64748B]'
              }`}
            >
              All Features (With G1/G2)
            </button>
          </div>
        )}
      </div>

      {/* Presets (Only shown when UCI dataset is active) */}
      {isBuiltin && (
        <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-bold text-[#1D2433]">Sample Test Profiles:</span>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => loadPreset('highRisk')} className="px-3 py-1.5 rounded-xl bg-[#FCEFEB] text-[#D95344] border border-[#F8D4CD] font-bold">
              High Risk Candidate
            </button>
            <button onClick={() => loadPreset('borderline')} className="px-3 py-1.5 rounded-xl bg-[#FDF2EB] text-[#D9773E] border border-[#FADCC8] font-bold">
              Borderline Candidate
            </button>
            <button onClick={() => loadPreset('honorRoll')} className="px-3 py-1.5 rounded-xl bg-[#EAF8F1] text-[#289E68] border border-[#CAEDDC] font-bold">
              Strong Candidate
            </button>
            <button onClick={() => { setInputs(DEFAULT_UCI_INPUTS); setResult(null); }} className="p-2 rounded-xl bg-[#F4F6FA] text-[#525E75]" title="Reset">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Input Column */}
        <div className="xl:col-span-7 sa-card p-6 space-y-5">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#5267F2]" />
            Input Features
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Record Reference ID</label>
              <input
                type="text"
                value={recordId}
                onChange={(e) => setRecordId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433] font-semibold"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Label / Name</label>
              <input
                type="text"
                value={recordName}
                onChange={(e) => setRecordName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433] font-semibold"
              />
            </div>
          </div>

          {isBuiltin ? (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7] space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-[#525E75]">Weekly Study Time</span>
                  <span className="font-bold text-[#5267F2]">
                    {inputs.studytime === 1 ? '< 2 hrs' : inputs.studytime === 2 ? '2–5 hrs' : inputs.studytime === 3 ? '5–10 hrs' : '> 10 hrs'}
                  </span>
                </div>
                <input type="range" min="1" max="4" step="1" value={inputs.studytime || 2} onChange={(e) => handleField('studytime', Number(e.target.value))} className="w-full accent-[#5267F2] cursor-pointer" />
              </div>

              <div className="p-3.5 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7] space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-[#525E75]">Prior Failures</span>
                  <span className="font-bold text-[#EE786A]">{inputs.failures || 0}</span>
                </div>
                <input type="range" min="0" max="3" step="1" value={inputs.failures || 0} onChange={(e) => handleField('failures', Number(e.target.value))} className="w-full accent-[#EE786A] cursor-pointer" />
              </div>

              <div className="p-3.5 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7] space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-[#525E75]">School Absences</span>
                  <span className="font-bold text-[#F5A479]">{inputs.absences || 0} days</span>
                </div>
                <input type="range" min="0" max="35" step="1" value={inputs.absences || 0} onChange={(e) => handleField('absences', Number(e.target.value))} className="w-full accent-[#F5A479] cursor-pointer" />
              </div>

              {mode === 'academic_stage' && (
                <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-[#EEF0FE]/60 border border-[#D4DBFB] text-xs">
                  <div>
                    <div className="flex justify-between mb-1"><span className="font-semibold">G1</span><strong>{inputs.G1 ?? 11}/20</strong></div>
                    <input type="range" min="0" max="20" value={inputs.G1 ?? 11} onChange={(e) => handleField('G1', Number(e.target.value))} className="w-full accent-[#5267F2]" />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1"><span className="font-semibold">G2</span><strong>{inputs.G2 ?? 11}/20</strong></div>
                    <input type="range" min="0" max="20" value={inputs.G2 ?? 11} onChange={(e) => handleField('G2', Number(e.target.value))} className="w-full accent-[#5267F2]" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Higher Ed Goal</label>
                  <select value={inputs.higher || 'yes'} onChange={(e) => handleField('higher', e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold">
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Family Support</label>
                  <select value={inputs.famsup || 'yes'} onChange={(e) => handleField('famsup', e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold">
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Mother Ed</label>
                  <select value={inputs.Medu ?? 2} onChange={(e) => handleField('Medu', Number(e.target.value))} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold">
                    {[0, 1, 2, 3, 4].map(v => <option key={v} value={v}>Level {v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Internet Home</label>
                  <select value={inputs.internet || 'yes'} onChange={(e) => handleField('internet', e.target.value)} className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold">
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
              </div>
            </div>
          ) : (
            /* Dynamic Input Grid Auto-Generated from Any Uploaded Dataset */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs max-h-[420px] overflow-y-auto pr-1">
              {dynamicSchema.map(field => (
                <div key={field.name} className="p-3 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7]">
                  <label className="block font-bold text-[#1D2433] mb-1.5">{field.name}</label>
                  {field.kind === 'numeric' ? (
                    <input
                      type="number"
                      step={field.step || 'any'}
                      value={inputs[field.name] ?? field.default}
                      onChange={(e) => handleField(field.name, Number(e.target.value))}
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#E5EAF3] font-semibold text-[#1D2433]"
                    />
                  ) : (
                    <select
                      value={inputs[field.name] ?? field.default}
                      onChange={(e) => handleField(field.name, e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#E5EAF3] font-semibold text-[#1D2433]"
                    >
                      {(field.options || []).map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FCEFEB] border border-[#F8D4CD] text-[#D95344] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            onClick={handlePredict}
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-75"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Predicting {targetCol}... Please wait</span>
              </>
            ) : (
              <>
                <Target className="w-4 h-4" />
                <span>Compute {targetCol} Prediction &amp; Feature Weights</span>
              </>
            )}
          </button>
        </div>

        {/* Result Column */}
        <div className="xl:col-span-5 space-y-5">
          {loading ? (
            <MLProgressLoader
              title={`Predicting ${targetCol}...`}
              subtitle={`Evaluating ${recordName || 'record'} using ${activeDataset} model`}
              steps={[
                'Validating input features',
                'Running preprocessing pipeline',
                'Predicting outcome & risk score',
                'Saving record to audit log'
              ]}
            />
          ) : result ? (
            <>
              <div className="sa-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#1D2433]">{result.student_name}</h3>
                    <p className="text-[11px] text-[#8A94A6] font-mono">{result.prediction_id} · {result.model_used}</p>
                  </div>
                  <RiskBadge level={result.risk_tier} />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="pastel-kpi-lavender rounded-xl p-4">
                    <p className="text-[10px] font-bold uppercase text-[#64748B]">Predicted {targetCol}</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                      {result.predicted_g3}
                      {isBuiltin && <span className="text-xs font-semibold text-[#8A94A6]"> / 20</span>}
                    </p>
                  </div>
                  <div className={`rounded-xl p-4 ${result.classification === 'Pass' ? 'pastel-kpi-mint' : 'pastel-kpi-coral'}`}>
                    <p className="text-[10px] font-bold uppercase text-[#64748B]">Classification Outcome</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                      {result.classification} <span className="text-xs font-semibold text-[#64748B]">({Math.round(result.fail_probability * 100)}% risk)</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Numeric Feature Contribution Bars (Zero AI narrative prose) */}
              <div className="sa-card p-5 space-y-3">
                <h4 className="text-sm font-bold text-[#1D2433] flex items-center gap-1.5">
                  <BarChart2 className="w-4 h-4 text-[#8574F7]" />
                  Model Feature Weights
                </h4>
                <div className="space-y-2.5">
                  {(result.xai_explanations || []).slice(0, 8).map((item, i) => {
                    const isPos = item.contribution >= 0;
                    const widthPct = Math.min(100, Math.max(12, Math.abs(item.contribution) * 35));
                    return (
                      <div key={i} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-[#1D2433]">{item.feature}</span>
                          <span className={`font-bold tabular-nums ${isPos ? 'text-[#289E68]' : 'text-[#D95344]'}`}>
                            {isPos ? `+${item.contribution}` : item.contribution}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#EFF2F8] overflow-hidden">
                          <div style={{ width: `${widthPct}%` }} className={`h-full rounded-full ${isPos ? 'bg-[#49C98E]' : 'bg-[#EE786A]'}`}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {Array.isArray(result.recommended_actions) && result.recommended_actions.length > 0 && (
                <div className="sa-card p-5 space-y-2.5">
                  <h4 className="text-sm font-bold text-[#1D2433] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#49C98E]" />
                    Action Checklist
                  </h4>
                  <ul className="space-y-2 text-xs text-[#525E75]">
                    {result.recommended_actions.map((act, i) => {
                      const isObj = act && typeof act === 'object';
                      return (
                        <li key={i} className="p-2.5 rounded-xl bg-[#EAF8F1]/60 border border-[#D3F1E2] flex items-center justify-between gap-2">
                          <span className="font-bold text-[#1D2433]">{isObj ? act.action : String(act)}</span>
                          {isObj && act.priority && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-[#5267F2]">
                              {act.priority}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#5267F2] pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Save className="w-3.5 h-3.5" />
                      Saved to prediction audit log
                    </span>
                    <button
                      type="button"
                      onClick={handleQuickCsvExport}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] font-bold"
                    >
                      <FileDown className="w-3 h-3" />
                      Export CSV Log
                    </button>
                  </div>
                  {exportMsg && (
                    <p className="text-[11px] text-[#289E68] font-semibold">{exportMsg}</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="sa-card p-8 text-center flex flex-col items-center justify-center min-h-[340px] space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-[#EEF0FE] flex items-center justify-center text-[#5267F2]">
                <Target className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-[#1D2433]">Ready to Predict</h4>
              <p className="text-xs text-[#8A94A6] max-w-xs">
                Adjust input fields and click Compute to evaluate predicted {targetCol} and feature weights.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
