const axios = require('axios');

const PYTHON_URL = process.env.PYTHON_API_URL || 'http://127.0.0.1:8501';

/**
 * Normalizes UI/DB risk level label cleanly to Mongoose enum-compatible values.
 */
function normalizeRiskTier(rawTier) {
  if (!rawTier) return 'Low Risk';
  if (rawTier.includes('High')) return 'High Risk (At-Risk)';
  if (rawTier.includes('Moderate')) return 'Moderate Risk';
  return 'Low Risk';
}

/**
 * Extracts and formats all 32 UCI student attributes with safe defaults.
 */
function sanitizeStudentFeatures(src = {}) {
  return {
    school: src.school || 'GP',
    sex: src.sex || 'F',
    age: Number(src.age) || 16,
    address: src.address || 'U',
    famsize: src.famsize || 'GT3',
    Pstatus: src.Pstatus || 'T',
    Medu: src.Medu !== undefined ? Number(src.Medu) : 2,
    Fedu: src.Fedu !== undefined ? Number(src.Fedu) : 2,
    Mjob: src.Mjob || 'other',
    Fjob: src.Fjob || 'other',
    reason: src.reason || 'course',
    guardian: src.guardian || 'mother',
    traveltime: Number(src.traveltime) || 1,
    studytime: Number(src.studytime) || 2,
    failures: src.failures !== undefined ? Number(src.failures) : 0,
    schoolsup: src.schoolsup || 'no',
    famsup: src.famsup || 'yes',
    paid: src.paid || 'no',
    activities: src.activities || 'yes',
    nursery: src.nursery || 'yes',
    higher: src.higher || 'yes',
    internet: src.internet || 'yes',
    romantic: src.romantic || 'no',
    famrel: Number(src.famrel) || 4,
    freetime: Number(src.freetime) || 3,
    goout: Number(src.goout) || 3,
    Dalc: Number(src.Dalc) || 1,
    Walc: Number(src.Walc) || 1,
    health: Number(src.health) || 4,
    absences: src.absences !== undefined ? Number(src.absences) : 4,
    G1: src.G1 !== undefined ? Number(src.G1) : 11,
    G2: src.G2 !== undefined ? Number(src.G2) : 11
  };
}

/**
 * Executes inference against Python Scikit-Learn FastAPI (/api/prediction/infer),
 * with deterministic fallback if the ML service is temporarily offline.
 */
async function runStudentInference({ student_id, student_name, mode = 'early_warning', inputs = {} }) {
  const sanitized = sanitizeStudentFeatures(inputs);

  try {
    const pyRes = await axios.post(`${PYTHON_URL}/api/prediction/infer`, {
      student_id,
      mode,
      features: sanitized
    }, { timeout: 8000 });

    const data = pyRes.data;
    const xai = Array.isArray(data.contributions)
      ? data.contributions.slice(0, 8).map(c => ({
          feature: c.feature,
          contribution: Number(Number(c.impact).toFixed(3)),
          direction: Number(c.impact) >= 0 ? 'positive' : 'negative',
          description: c.direction
        }))
      : [];

    return {
      predicted_g3: Number(data.predicted_grade),
      classification: data.predicted_pass ? 'Pass' : 'Fail',
      pass_probability: Number(Number(data.pass_probability).toFixed(3)),
      fail_probability: Number(Number(data.fail_probability).toFixed(3)),
      risk_tier: normalizeRiskTier(data.risk_category),
      model_used: data.model_used || 'Logistic Regression + OLS',
      narrative: data.narrative,
      limitations: data.limitations,
      recommended_actions: Array.isArray(data.recommendations) ? data.recommendations : [],
      xai_explanations: xai,
      source: 'python_ml_engine'
    };
  } catch (pyErr) {
    console.warn(`[ML Client Fallback] Python inference unreachable (${pyErr.message}), using deterministic fallback.`);
    const failures = sanitized.failures;
    const studytime = sanitized.studytime;
    const absences = sanitized.absences;

    const estG3 = mode === 'academic_stage'
      ? Math.max(0, Math.min(20, Math.round((sanitized.G1 * 0.4 + sanitized.G2 * 0.6) * 10) / 10))
      : Math.max(0, Math.min(20, Math.round((11.5 - failures * 2.8 + studytime * 0.7 - absences * 0.05) * 10) / 10));

    const failProb = estG3 < 10 || failures >= 2 ? 0.80 : (estG3 < 11.5 || failures === 1 ? 0.45 : 0.16);
    const risk = failProb >= 0.60 ? 'High Risk (At-Risk)' : (failProb >= 0.35 ? 'Moderate Risk' : 'Low Risk');

    return {
      predicted_g3: estG3,
      classification: estG3 >= 10 ? 'Pass' : 'Fail',
      pass_probability: Math.round((1 - failProb) * 100) / 100,
      fail_probability: Math.round(failProb * 100) / 100,
      risk_tier: risk,
      model_used: 'Deterministic Fallback',
      narrative: `Student ${student_name || student_id} was evaluated under ${mode === 'early_warning' ? 'Early Warning' : 'Academic Stage'} mode with expected grade ${estG3}/20.`,
      limitations: 'Prediction reflects correlation patterns in historical cohorts; verify with advisor observation.',
      recommended_actions: [
        'Schedule academic advisor check-in to review study plan',
        'Encourage structured tutoring sessions (target >= 5 hrs/week)',
        'Monitor school attendance consistently'
      ],
      xai_explanations: [
        { feature: 'failures', contribution: Number((-failures * 1.4).toFixed(2)), direction: failures > 0 ? 'negative' : 'positive', description: `Prior failures (${failures}) impact grade trajectory` },
        { feature: 'studytime', contribution: Number(((studytime - 2) * 0.8).toFixed(2)), direction: studytime >= 2 ? 'positive' : 'negative', description: `Weekly study time level (${studytime}/4)` },
        { feature: 'absences', contribution: Number((-absences * 0.08).toFixed(2)), direction: absences > 8 ? 'negative' : 'positive', description: `Recorded school absences (${absences} days)` }
      ],
      source: 'fallback_heuristic'
    };
  }
}

module.exports = {
  PYTHON_URL,
  normalizeRiskTier,
  sanitizeStudentFeatures,
  runStudentInference
};
