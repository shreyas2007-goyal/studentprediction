import React, { useState } from 'react';
import {
  BrainCircuit,
  Sliders,
  Sparkles,
  AlertOctagon,
  CheckCircle,
  HelpCircle,
  Save,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  RotateCcw
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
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
  const [mode, setMode] = useState('early_warning'); // 'early_warning' | 'academic_stage'
  const [inputs, setInputs] = useState(DEFAULT_INPUTS);
  const [studentName, setStudentName] = useState('Jane Doe');
  const [studentId, setStudentId] = useState('STU-7001');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const loadPersona = (key) => {
    const p = PERSONAS[key];
    setStudentName(p.name);
    setStudentId(p.id);
    setInputs(p.inputs);
    setResult(null);
    setSavedSuccess(false);
  };

  const handleInputChange = (field, value) => {
    setInputs(prev => ({ ...prev, [field]: value }));
    setSavedSuccess(false);
  };

  const handlePredict = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setSavedSuccess(false);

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
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* Title & Mode Switch */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <BrainCircuit className="w-6 h-6 text-cyan-400" />
            Student Performance & Risk Predictor
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Dual temporal inference with Explainable AI (XAI) feature attribution.
          </p>
        </div>

        {/* Temporal Mode Switch */}
        <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-900 border border-white/10 text-xs">
          <button
            type="button"
            onClick={() => setMode('early_warning')}
            className={`px-4 py-2 rounded-xl font-semibold transition-all ${
              mode === 'early_warning'
                ? 'bg-cyan-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🛡️ Early Warning Mode (No G1/G2)
          </button>
          <button
            type="button"
            onClick={() => setMode('academic_stage')}
            className={`px-4 py-2 rounded-xl font-semibold transition-all ${
              mode === 'academic_stage'
                ? 'bg-cyan-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📝 Academic Stage Mode (With G1/G2)
          </button>
        </div>
      </div>

      {/* Preset Personas Bar */}
      <div className="p-4 rounded-2xl glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
          <Sparkles className="w-4 h-4 text-cyan-400" />
          Load Benchmark Personas:
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => loadPersona('highRisk')}
            className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium transition-all"
          >
            🚨 High Risk (Dropout Alert)
          </button>
          <button
            onClick={() => loadPersona('borderline')}
            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-medium transition-all"
          >
            ⚠️ Borderline At-Risk
          </button>
          <button
            onClick={() => loadPersona('honorRoll')}
            className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition-all"
          >
            🌟 Honor Roll Exemplar
          </button>
          <button
            onClick={() => { setInputs(DEFAULT_INPUTS); setResult(null); }}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white transition-all"
            title="Reset to defaults"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Input Form Column (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-6 rounded-3xl glass-panel space-y-6">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              Student Academic & Behavioral Profile
            </h3>

            {/* Student ID & Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Student Identifier</label>
                <input
                  type="text"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-mono focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Student Full Name</label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Core Academic Indicators */}
            <div className="space-y-4 pt-2">
              <p className="text-xs font-bold uppercase tracking-wider text-cyan-400">Core Academic Factors</p>

              {/* Study Time */}
              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-white/5 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Weekly Study Time:</span>
                  <span className="text-cyan-400 font-bold font-mono">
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
                  className="w-full accent-cyan-500 cursor-pointer"
                />
              </div>

              {/* Past Failures */}
              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-white/5 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Prior Subject Failures:</span>
                  <span className={`font-bold font-mono ${inputs.failures > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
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
                  className="w-full accent-rose-500 cursor-pointer"
                />
              </div>

              {/* Absences */}
              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-white/5 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">School Absences:</span>
                  <span className="text-amber-400 font-bold font-mono">{inputs.absences} days</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="35"
                  step="1"
                  value={inputs.absences}
                  onChange={(e) => handleInputChange('absences', Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              {/* If Academic Stage Mode: Show G1 and G2 */}
              {mode === 'academic_stage' && (
                <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-cyan-950/20 border border-cyan-500/30">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-cyan-200">First Period (G1):</span>
                      <span className="font-mono font-bold text-white">{inputs.G1}/20</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="20"
                      step="1"
                      value={inputs.G1}
                      onChange={(e) => handleInputChange('G1', Number(e.target.value))}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-cyan-200">Second Period (G2):</span>
                      <span className="font-mono font-bold text-white">{inputs.G2}/20</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="20"
                      step="1"
                      value={inputs.G2}
                      onChange={(e) => handleInputChange('G2', Number(e.target.value))}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Demographic & Socioeconomic Selectors */}
            <div className="space-y-3 pt-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Socioeconomic Factors</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Higher Ed Desire</label>
                  <select
                    value={inputs.higher}
                    onChange={(e) => handleInputChange('higher', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Internet Access</label>
                  <select
                    value={inputs.internet}
                    onChange={(e) => handleInputChange('internet', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Mother Education</label>
                  <select
                    value={inputs.Medu}
                    onChange={(e) => handleInputChange('Medu', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                  >
                    <option value={0}>0 (None)</option>
                    <option value={1}>1 (Primary 4th)</option>
                    <option value={2}>2 (5th-9th)</option>
                    <option value={3}>3 (Secondary)</option>
                    <option value={4}>4 (Higher)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Weekend Alcohol</label>
                  <select
                    value={inputs.Walc}
                    onChange={(e) => handleInputChange('Walc', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                  >
                    <option value={1}>1 (Very Low)</option>
                    <option value={2}>2 (Low)</option>
                    <option value={3}>3 (Medium)</option>
                    <option value={4}>4 (High)</option>
                    <option value={5}>5 (Very High)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Submit Action Button */}
            <button
              onClick={handlePredict}
              disabled={loading}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-sm tracking-wide transition-all shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <span className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></span>
                  Executing Inference Models...
                </>
              ) : (
                <>
                  <BrainCircuit className="w-4 h-4" />
                  Compute Dual Prediction & Explainability
                </>
              )}
            </button>
          </div>
        </div>

        {/* Prediction Output Column (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {result ? (
            <div className="p-6 rounded-3xl glass-panel space-y-6 border border-cyan-500/30">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-white">Inference Outcome</h3>
                  <p className="text-xs text-slate-400">{result.student_name} ({result.student_id})</p>
                </div>
                <RiskBadge level={result.risk_tier} />
              </div>

              {/* Main Score & Classification Cards */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10">
                  <p className="text-[11px] text-slate-400 uppercase font-semibold">Predicted Grade (G3)</p>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-cyan-400 font-mono">
                      {result.predicted_g3}
                    </span>
                    <span className="text-xs text-slate-500 font-mono">/ 20</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {result.predicted_g3 >= 10 ? 'Predicted to Pass' : 'Predicted to Fail'}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10">
                  <p className="text-[11px] text-slate-400 uppercase font-semibold">Failure Risk</p>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className={`text-3xl font-extrabold font-mono ${result.fail_probability >= 0.5 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {Math.round(result.fail_probability * 100)}%
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Classification: <strong className="text-white">{result.classification}</strong>
                  </p>
                </div>
              </div>

              {/* XAI Feature Contributions */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  Explainable AI (XAI) Attribution
                </p>
                <div className="space-y-2">
                  {result.xai_explanations?.map((item, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-900/60 border border-white/5 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white capitalize">{item.feature}</span>
                        <span className={`font-mono font-bold ${item.contribution >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {item.contribution > 0 ? `+${item.contribution}` : item.contribution} pts
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">{item.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pedagogical Interventions */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                  Recommended Interventions
                </p>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  {result.recommended_actions?.map((act, i) => (
                    <li key={i} className="flex items-start gap-2 p-2 rounded-lg bg-emerald-500/5 border border-emerald-500/10">
                      <span className="text-emerald-400 font-bold">•</span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Persistence Status */}
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-xs text-cyan-300 flex items-center gap-2">
                <Save className="w-4 h-4 text-cyan-400" />
                <span>Automatically saved to MongoDB & SQLite audit trails.</span>
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[400px] p-8 rounded-3xl glass-panel border border-dashed border-white/10 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                <BrainCircuit className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-white">Prediction Standby</h4>
              <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                Adjust student attributes on the left or click one of the benchmark personas, then click Compute to view continuous grade forecasts, failure risk, and XAI feature attributions.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
