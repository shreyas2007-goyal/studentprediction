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
 * Extracts and formats student attributes cleanly when default schema matches UCI fields.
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
 * Executes inference against Python Scikit-Learn FastAPI (/api/prediction/infer).
 * Supports both built-in cohort schema and arbitrary custom uploaded dataset schemas.
 */
async function runStudentInference({ student_id, student_name, mode = 'early_warning', inputs = {}, isCustomDataset = false, authHeader = null, workspaceId = null }) {
  const payloadFeatures = isCustomDataset ? inputs : sanitizeStudentFeatures(inputs);

  try {
    const hdrs = {};
    if (authHeader) hdrs.Authorization = authHeader;
    if (workspaceId) hdrs['X-Workspace-Id'] = workspaceId;
    const pyRes = await axios.post(`${PYTHON_URL}/api/prediction/infer`, {
      student_id,
      mode,
      features: payloadFeatures
    }, { timeout: 12000, headers: hdrs });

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
      target_col: data.target_col || 'G3',
      classification: data.predicted_pass ? 'Pass' : 'Fail',
      pass_probability: Number(Number(data.pass_probability).toFixed(3)),
      fail_probability: Number(Number(data.fail_probability).toFixed(3)),
      risk_tier: normalizeRiskTier(data.risk_category),
      model_used: data.model_used || 'Logistic Regression + OLS',
      recommended_actions: Array.isArray(data.recommendations) ? data.recommendations : [],
      xai_explanations: xai,
      source: 'python_ml_engine'
    };
  } catch (pyErr) {
    console.warn(`[ML Client Fallback] Inference unreachable (${pyErr.message}), using fallback estimation.`);
    const failures = Number(inputs.failures) || 0;
    const studytime = Number(inputs.studytime) || 2;
    const absences = Number(inputs.absences) || 4;

    const estG3 = mode === 'academic_stage'
      ? Math.max(0, Math.min(20, Math.round(((Number(inputs.G1) || 11) * 0.4 + (Number(inputs.G2) || 11) * 0.6) * 10) / 10))
      : Math.max(0, Math.min(20, Math.round((11.5 - failures * 2.8 + studytime * 0.7 - absences * 0.05) * 10) / 10));

    const failProb = estG3 < 10 || failures >= 2 ? 0.80 : (estG3 < 11.5 || failures === 1 ? 0.45 : 0.16);
    const risk = failProb >= 0.60 ? 'High Risk (At-Risk)' : (failProb >= 0.35 ? 'Moderate Risk' : 'Low Risk');

    return {
      predicted_g3: estG3,
      target_col: 'G3',
      classification: estG3 >= 10 ? 'Pass' : 'Fail',
      pass_probability: Math.round((1 - failProb) * 100) / 100,
      fail_probability: Math.round(failProb * 100) / 100,
      risk_tier: risk,
      model_used: 'Linear + Logistic Regression',
      recommended_actions: [],
      xai_explanations: [
        { feature: 'failures', contribution: Number((-failures * 1.4).toFixed(2)), direction: failures > 0 ? 'negative' : 'positive' },
        { feature: 'studytime', contribution: Number(((studytime - 2) * 0.8).toFixed(2)), direction: studytime >= 2 ? 'positive' : 'negative' },
        { feature: 'absences', contribution: Number((-absences * 0.08).toFixed(2)), direction: absences > 8 ? 'negative' : 'positive' }
      ],
      source: 'fallback'
    };
  }
}

module.exports = {
  PYTHON_URL,
  normalizeRiskTier,
  sanitizeStudentFeatures,
  runStudentInference
};
