const express = require('express');
const router = express.Router();
const axios = require('axios');
const multer = require('multer');
const { PYTHON_URL } = require('../utils/pythonMlClient');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 } // 25 MB limit
});

// Helper to safely proxy JSON requests to Python ML FastAPI service
async function forwardToPython(req, res, path, method = 'get', data = null) {
  try {
    const config = {
      method,
      url: `${PYTHON_URL}${path}`,
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' }
    };
    if (data !== null) config.data = data;
    const response = await axios(config);
    return res.json({ success: true, data: response.data });
  } catch (err) {
    console.error(`Error forwarding to ${path}:`, err.message);
    return res.status(err.response?.status || 502).json({
      success: false,
      error: err.response?.data?.message || err.response?.data?.detail || `ML Service error: ${err.message}`,
      details: err.response?.data || null
    });
  }
}

// State & Multi-Dataset Management
router.get('/state', (req, res) => forwardToPython(req, res, '/api/state'));
router.get('/dashboard-summary', (req, res) => forwardToPython(req, res, '/api/analytics/dashboard_summary'));
router.get('/datasets/list', (req, res) => forwardToPython(req, res, '/api/dataset/list'));
router.get('/dataset/records', (req, res) => {
  const qs = new URLSearchParams(req.query).toString();
  return forwardToPython(req, res, `/api/dataset/records?${qs}`);
});

router.get('/datasets', async (req, res) => {
  try {
    const [detailsRes, compareRes] = await Promise.all([
      axios.get(`${PYTHON_URL}/api/dataset/details`, { timeout: 10000 }),
      axios.get(`${PYTHON_URL}/api/dataset/compare`, { timeout: 10000 })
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
  const id = req.body.dataset_id || req.body.cohort || req.body.dataset_name || 'Mathematics';
  return forwardToPython(req, res, '/api/dataset/switch', 'post', { dataset_id: id, dataset_name: id });
});

router.post('/dataset/configure', (req, res) => forwardToPython(req, res, '/api/dataset/configure', 'post', req.body || {}));
router.delete('/dataset/:id', (req, res) => forwardToPython(req, res, `/api/dataset/${encodeURIComponent(req.params.id)}`, 'delete'));

// Multi-format file upload (.csv, .txt, .xlsx, .xls, .docx)
router.post('/dataset/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file attached.' });
    }
    const formData = new FormData();
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'application/octet-stream' });
    formData.append('file', blob, req.file.originalname);
    if (req.body.dataset_name) formData.append('dataset_name', req.body.dataset_name);
    if (req.body.sheet_name) formData.append('sheet_name', req.body.sheet_name);

    const pyResp = await fetch(`${PYTHON_URL}/api/dataset/upload`, {
      method: 'POST',
      body: formData
    });
    const jsonBody = await pyResp.json();
    if (!pyResp.ok || jsonBody.status === 'error') {
      return res.status(pyResp.status >= 400 ? pyResp.status : 400).json({
        success: false,
        error: jsonBody.message || 'Upload failed'
      });
    }
    return res.json({ success: true, data: jsonBody });
  } catch (err) {
    console.error('Upload proxy failed:', err.message);
    return res.status(502).json({ success: false, error: err.message });
  }
});

// Data Cleaning & Reset
router.post('/cleaning/run', (req, res) => forwardToPython(req, res, '/api/cleaning/run', 'post', req.body || {}));
router.post('/cleaning/reset', (req, res) => forwardToPython(req, res, '/api/cleaning/reset', 'post', {}));

// One-Click Train All Models
router.post('/train-all', (req, res) => forwardToPython(req, res, '/api/train-all', 'post', req.body || {}));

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

// Report & CSV Downloads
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
  streamDownload(res, '/api/export/pdf', 'application/pdf', 'Performance_Report.pdf')
);
router.get('/export/excel', (req, res) =>
  streamDownload(res, '/api/export/excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Performance_Analysis.xlsx')
);
router.get('/export/cleaned-csv', (req, res) =>
  streamDownload(res, '/api/export/cleaned_csv', 'text/csv', 'cleaned_dataset.csv')
);
router.get('/export/history-csv', (req, res) =>
  streamDownload(res, '/api/export/history_csv', 'text/csv', 'prediction_history.csv')
);

module.exports = router;
