const express = require('express');
const router = express.Router();
const axios = require('axios');
const { PYTHON_URL } = require('../utils/pythonMlClient');

// Helper to safely proxy requests to Python ML FastAPI service
async function forwardToPython(req, res, path, method = 'get', data = null) {
  try {
    const config = {
      method,
      url: `${PYTHON_URL}${path}`,
      timeout: 15000,
      headers: { 'Content-Type': 'application/json' }
    };
    if (data !== null) config.data = data;
    const response = await axios(config);
    return res.json({ success: true, data: response.data });
  } catch (err) {
    console.error(`Error forwarding to ${path}:`, err.message);
    return res.status(err.response?.status || 502).json({
      success: false,
      error: `Python ML Service error: ${err.message}`,
      details: err.response?.data || null
    });
  }
}

// State & Dashboard Analytics Summary
router.get('/state', (req, res) => forwardToPython(req, res, '/api/state'));
router.get('/dashboard-summary', (req, res) => forwardToPython(req, res, '/api/analytics/dashboard_summary'));

// Datasets & Math vs Portuguese Comparison
router.get('/datasets', async (req, res) => {
  try {
    const [detailsRes, compareRes] = await Promise.all([
      axios.get(`${PYTHON_URL}/api/dataset/details`, { timeout: 8000 }),
      axios.get(`${PYTHON_URL}/api/dataset/compare`, { timeout: 8000 })
    ]);
    return res.json({
      success: true,
      data: {
        ...detailsRes.data,
        comparison_table: compareRes.data.comparison_table
      }
    });
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
});

router.post('/cohort/switch', (req, res) => {
  const datasetName = req.body.cohort || req.body.dataset_name || 'Mathematics';
  return forwardToPython(req, res, '/api/dataset/switch', 'post', { dataset_name: datasetName });
});

// Data Cleaning & Preprocessing
router.post('/cleaning/run', (req, res) => forwardToPython(req, res, '/api/cleaning/run', 'post', req.body || {}));

// EDA Overview
router.get('/eda', (req, res) => forwardToPython(req, res, '/api/eda/overview'));

// Regression
router.post('/regression/simple', (req, res) => forwardToPython(req, res, '/api/regression/simple', 'post', req.body || {}));
router.post('/regression/multiple', (req, res) => forwardToPython(req, res, '/api/regression/multiple', 'post', req.body || {}));

// Classification
router.post('/classification/train', (req, res) => forwardToPython(req, res, '/api/classification/train', 'post', req.body || {}));

// Bias & Fairness Audit
router.post('/fairness/audit', (req, res) => {
  const demographicCol = req.body.demographic_col || req.body.protected_attribute || 'sex';
  return forwardToPython(req, res, '/api/fairness/audit', 'post', { demographic_col: demographicCol });
});

// Clustering
router.post('/clustering/run', (req, res) => forwardToPython(req, res, '/api/clustering/run', 'post', req.body || {}));

// Ensemble & Stratified K-Fold CV
router.post('/ensemble/cv', (req, res) => forwardToPython(req, res, '/api/ensemble/cv', 'post', req.body || {}));

// Report Streaming (PDF, Excel, Cleaned CSV, History CSV)
async function streamDownload(res, pythonPath, contentType, filename) {
  try {
    const response = await axios({
      method: 'get',
      url: `${PYTHON_URL}${pythonPath}`,
      responseType: 'stream',
      timeout: 20000
    });
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    response.data.pipe(res);
  } catch (err) {
    res.status(502).json({ success: false, error: `Could not export ${filename}: ${err.message}` });
  }
}

router.get('/export/pdf', (req, res) =>
  streamDownload(res, '/api/export/pdf', 'application/pdf', 'Student_Performance_Executive_Report.pdf')
);
router.get('/export/excel', (req, res) =>
  streamDownload(res, '/api/export/excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Student_Performance_Analysis.xlsx')
);
router.get('/export/cleaned-csv', (req, res) =>
  streamDownload(res, '/api/export/cleaned_csv', 'text/csv', 'cleaned_student_dataset.csv')
);
router.get('/export/history-csv', (req, res) =>
  streamDownload(res, '/api/export/history_csv', 'text/csv', 'prediction_audit_history.csv')
);

module.exports = router;
