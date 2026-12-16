import React, { useState } from 'react';
import {
  BrainCircuit,
  Sliders,
  Sparkles,
  CheckCircle2,
  RotateCcw,
  Save,
  ShieldAlert
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import { DonutRingChart } from '../components/Charts';
import { makePrediction } from '../services/api';

const DEFAULT_INPUTS = {
  school: 'GP',
  sex: 'F',
  age: 16,
  address: 'U',
  famsize: 'GT3',
  Pstatus: 'T',
  Medu: 2,
  Fedu: 2,
  Mjob: 'other',
  Fjob: 'other',
  reason: 'course',
  guardian: 'mother',
  traveltime: 1,
  studytime: 2,
  failures: 0,
  schoolsup: 'no',
  famsup: 'yes',
  paid: 'no',
  activities: 'yes',
  nursery: 'yes',
  higher: 'yes',
  internet: 'yes',
  romantic: 'no',
  famrel: 4,
  freetime: 3,
  goout: 3,
  Dalc: 1,
  Walc: 1,
  health: 4,
  absences: 4,
  G1: 11,
  G2: 11
};

const PERSONAS = {
  highRisk: {
    name: 'Carlos Mendez (High Risk)',
    id: 'STU-CR-01',
    inputs: {
      ...DEFAULT_INPUTS,
      studytime: 1,
      failures: 3,
      absences: 18,
      higher: 'no',
      famsup: 'no',
      Walc: 4,
      G1: 6,
      G2: 5
    }
  },
  borderline: {
    name: 'Ana Ribeiro (Borderline)',
    id: 'STU-AR-02',
    inputs: {
      ...DEFAULT_INPUTS,
      studytime: 2,
      failures: 1,
      absences: 8,
      higher: 'yes',
      G1: 9,
      G2: 10
    }
  },
  honorRoll: {
    name: 'Beatriz Costa (Honor Roll)',
    id: 'STU-BC-03',
    inputs: {
      ...DEFAULT_INPUTS,
      studytime: 4,
      failures: 0,
      absences: 1,
      Medu: 4,
      Fedu: 4,
      higher: 'yes',
      G1: 16,
      G2: 17
    }
  }
};

export default function Predictor({ activeCohort, onPredictionSaved }) {
  const [mode, setMode] = useState('early_warning');
  const [inputs, setInputs] = useState(DEFAULT_INPUTS);
  const [studentName, setStudentName] = useState('Jane Doe');
  const [studentId, setStudentId] = useState('STU-7001');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const loadPersona = (key) => {
    const p = PERSONAS[key];
    setStudentName(p.name);
    setStudentId(p.id);
    setInputs(p.inputs);
    setResult(null);
  };

  const handleInputChange = (field, value) => {
    setInputs(prev => ({ ...prev, [field]: value }));
  };

  const handlePredict = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const res = await makePrediction({
        mode,
        cohort: activeCohort,
        student_id: studentId,
        student_name: studentName,
        inputs
      });
      if (res?.success) {
        setResult(res.data);
        if (onPredictionSaved) onPredictionSaved();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Mode Switcher */}
      <div className="sa-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <BrainCircuit className="w-5 h-5 text-[#5267F2]" />
            End-to-End Student Risk Predictor & Explainable AI
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Real Scikit-Learn inference engine with strict target-leakage controls.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-xs">
          <button
            type="button"
            onClick={() => setMode('early_warning')}
            className={`px-3.5 py-2 rounded-lg font-bold transition-all ${
              mode === 'early_warning'
                ? 'bg-[#5267F2] text-white shadow-sm'
                : 'text-[#64748B] hover:text-[#1D2433]'
            }`}
          >
            Early Warning Mode (No G1/G2)
          </button>
          <button
            type="button"
            onClick={() => setMode('academic_stage')}
            className={`px-3.5 py-2 rounded-lg font-bold transition-all ${
              mode === 'academic_stage'
                ? 'bg-[#5267F2] text-white shadow-sm'
                : 'text-[#64748B] hover:text-[#1D2433]'
            }`}
          >
            Academic Stage Mode (With G1/G2)
          </button>
        </div>
      </div>

      {/* Persona Loader Bar */}
      <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#1D2433]">
          <Sparkles className="w-4 h-4 text-[#8574F7]" />
          Quick-Load Benchmark Personas:
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => loadPersona('highRisk')}
            className="px-3 py-1.5 rounded-xl bg-[#FCEFEB] hover:bg-[#F9DFD8] text-[#D95344] border border-[#F8D4CD] text-xs font-bold transition-all"
          >
            High Risk Candidate
          </button>
          <button
            onClick={() => loadPersona('borderline')}
            className="px-3 py-1.5 rounded-xl bg-[#FDF2EB] hover:bg-[#FBE3D3] text-[#D9773E] border border-[#FADCC8] text-xs font-bold transition-all"
          >
            Borderline At-Risk
          </button>
          <button
            onClick={() => loadPersona('honorRoll')}
            className="px-3 py-1.5 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] text-xs font-bold transition-all"
          >
            Honor Roll Scholar
          </button>
          <button
            onClick={() => { setInputs(DEFAULT_INPUTS); setResult(null); }}
            className="p-2 rounded-xl bg-[#F4F6FA] hover:bg-[#E5EAF3] text-[#525E75] transition-all"
            title="Reset parameters"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split: Form Left (7 cols), Prediction + XAI Right (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 sa-card p-6 space-y-5">
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#5267F2]" />
            Student Academic & Behavioral Inputs
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Student ID</label>
              <input
                type="text"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433] font-semibold focus:outline-none focus:border-[#5267F2]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Student Full Name</label>
              <input
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433] font-semibold focus:outline-none focus:border-[#5267F2]"
              />
            </div>
          </div>

          {/* Sliders */}
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7] space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#525E75]">Weekly Study Time</span>
                <span className="font-bold text-[#5267F2]">
                  {inputs.studytime === 1 ? '< 2 hrs' : inputs.studytime === 2 ? '2 - 5 hrs' : inputs.studytime === 3 ? '5 - 10 hrs' : '> 10 hrs'}
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="4"
                step="1"
                value={inputs.studytime}
                onChange={(e) => handleInputChange('studytime', Number(e.target.value))}
                className="w-full accent-[#5267F2] cursor-pointer"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7] space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#525E75]">Prior Course Failures</span>
                <span className={`font-bold ${inputs.failures > 0 ? 'text-[#EE786A]' : 'text-[#49C98E]'}`}>
                  {inputs.failures} {inputs.failures === 1 ? 'failure' : 'failures'}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="3"
                step="1"
                value={inputs.failures}
                onChange={(e) => handleInputChange('failures', Number(e.target.value))}
                className="w-full accent-[#EE786A] cursor-pointer"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7] space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#525E75]">Recorded School Absences</span>
                <span className="font-bold text-[#F5A479]">{inputs.absences} days</span>
              </div>
              <input
                type="range"
                min="0"
                max="35"
                step="1"
                value={inputs.absences}
                onChange={(e) => handleInputChange('absences', Number(e.target.value))}
                className="w-full accent-[#F5A479] cursor-pointer"
              />
            </div>

            {mode === 'academic_stage' && (
              <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-[#EEF0FE]/60 border border-[#D4DBFB]">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-[#4A5EE5]">Midterm G1</span>
                    <span className="font-bold text-[#1D2433] tabular-nums">{inputs.G1}/20</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="20"
                    step="1"
                    value={inputs.G1}
                    onChange={(e) => handleInputChange('G1', Number(e.target.value))}
                    className="w-full accent-[#5267F2] cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-[#4A5EE5]">Midterm G2</span>
                    <span className="font-bold text-[#1D2433] tabular-nums">{inputs.G2}/20</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="20"
                    step="1"
                    value={inputs.G2}
                    onChange={(e) => handleInputChange('G2', Number(e.target.value))}
                    className="w-full accent-[#5267F2] cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Socioeconomic Selectors */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Higher Ed Goal</label>
              <select
                value={inputs.higher}
                onChange={(e) => handleInputChange('higher', e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Family Support</label>
              <select
                value={inputs.famsup}
                onChange={(e) => handleInputChange('famsup', e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Mother Ed</label>
              <select
                value={inputs.Medu}
                onChange={(e) => handleInputChange('Medu', Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
              >
                <option value={0}>0 (None)</option>
                <option value={1}>1 (4th Grade)</option>
                <option value={2}>2 (5th–9th)</option>
                <option value={3}>3 (Secondary)</option>
                <option value={4}>4 (Higher Ed)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#525E75] mb-1">Internet Home</label>
              <select
                value={inputs.internet}
                onChange={(e) => handleInputChange('internet', e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
          </div>

          <button
            onClick={handlePredict}
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <BrainCircuit className="w-4 h-4" />
            {loading ? 'Running Scikit-Learn Models...' : 'Compute Grade Forecast & Explainability'}
          </button>
        </div>

        {/* Prediction Results & XAI Column */}
        <div className="xl:col-span-5 space-y-5">
          {result ? (
            <>
              {/* Outcome Donut + Metrics */}
              <div className="sa-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#1D2433]">{result.student_name}</h3>
                    <p className="text-[11px] text-[#8A94A6] font-mono">{result.prediction_id} · {result.model_used || 'Logistic + OLS'}</p>
                  </div>
                  <RiskBadge level={result.risk_tier} />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="pastel-kpi-lavender rounded-xl p-4">
                    <p className="text-[10px] font-bold uppercase text-[#64748B]">Predicted Grade (G3)</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                      {result.predicted_g3} <span className="text-xs font-semibold text-[#8A94A6]">/ 20</span>
                    </p>
                  </div>
                  <div className={`rounded-xl p-4 ${result.classification === 'Pass' ? 'pastel-kpi-mint' : 'pastel-kpi-coral'}`}>
                    <p className="text-[10px] font-bold uppercase text-[#64748B]">Pass / Fail Status</p>
                    <p className="text-2xl font-extrabold text-[#1D2433] mt-1 tabular-nums">
                      {result.classification} <span className="text-xs font-semibold text-[#64748B]">({Math.round(result.fail_probability * 100)}% risk)</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* XAI Contributions Waterfall Bars */}
              <div className="sa-card p-5 space-y-3">
                <h4 className="text-sm font-bold text-[#1D2433] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#8574F7]" />
                  Explainable AI (XAI) Factor Weights
                </h4>
                <div className="space-y-2.5">
                  {(result.xai_explanations || []).slice(0, 6).map((item, i) => {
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
                          <div
                            style={{ width: `${widthPct}%` }}
                            className={`h-full rounded-full ${isPos ? 'bg-[#49C98E]' : 'bg-[#EE786A]'}`}
                          ></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {result.narrative && (
                  <p className="text-xs text-[#525E75] bg-[#F7F9FC] p-3 rounded-xl border border-[#EDF1F7] leading-relaxed mt-2">
                    {String(result.narrative).replace(/\*\*/g, '')}
                  </p>
                )}
              </div>

              {/* Pedagogical Actions */}
              <div className="sa-card p-5 space-y-3">
                <h4 className="text-sm font-bold text-[#1D2433] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#49C98E]" />
                  Recommended Academic Interventions
                </h4>
                <ul className="space-y-2 text-xs text-[#525E75]">
                  {(result.recommended_actions || []).map((act, i) => {
                    const isObj = act && typeof act === 'object';
                    const title = isObj ? act.action : String(act);
                    const details = isObj ? act.details : null;
                    const priority = isObj ? act.priority : null;
                    return (
                      <li key={i} className="p-3 rounded-xl bg-[#EAF8F1]/60 border border-[#D3F1E2] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#1D2433] flex items-center gap-1.5">
                            <span className="text-[#289E68]">•</span>
                            {title}
                          </span>
                          {priority && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              priority === 'Urgent' || priority === 'High'
                                ? 'bg-[#FCEFEB] text-[#D95344]'
                                : 'bg-[#EEF0FE] text-[#5267F2]'
                            }`}>
                              {priority}
                            </span>
                          )}
                        </div>
                        {details && <p className="text-[11px] text-[#525E75] pl-3.5 leading-snug">{details}</p>}
                      </li>
                    );
                  })}
                </ul>
                <div className="flex items-center gap-2 text-[11px] font-semibold text-[#5267F2] pt-1">
                  <Save className="w-3.5 h-3.5" />
                  Audit record saved to SQLite & Document Store
                </div>
              </div>
            </>
          ) : (
            <div className="sa-card p-8 text-center flex flex-col items-center justify-center min-h-[380px] space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-[#EEF0FE] flex items-center justify-center text-[#5267F2]">
                <BrainCircuit className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-[#1D2433]">Predictor Standby</h4>
              <p className="text-xs text-[#8A94A6] max-w-xs leading-relaxed">
                Select a benchmark persona or configure attributes on the left, then click Compute to run the regression and classification models.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
