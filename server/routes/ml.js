const express = require('express');
const router = express.Router();
const axios = require('axios');

const PYTHON_URL = process.env.PYTHON_API_URL || 'http://127.0.0.1:8501';

// Helper to safely proxy to Python ML service
async function forwardToPython(req, res, path, method = 'get', data = null) {
  try {
    const config = {
      method,
      url: `${PYTHON_URL}${path}`,
      timeout: 10000,
      headers: { 'Content-Type': 'application/json' }
    };
    if (data) config.data = data;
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

// State & Datasets
router.get('/state', (req, res) => forwardToPython(req, res, '/api/state'));
router.get('/datasets', (req, res) => forwardToPython(req, res, '/api/datasets'));
router.post('/cohort/switch', (req, res) => forwardToPython(req, res, '/api/cohort/switch', 'post', req.body));

// EDA
router.get('/eda', (req, res) => forwardToPython(req, res, '/api/eda'));

// Regression
router.post('/regression/simple', (req, res) => forwardToPython(req, res, '/api/regression/simple', 'post', req.body));
router.post('/regression/multiple', (req, res) => forwardToPython(req, res, '/api/regression/multiple', 'post', req.body));

// Classification
router.post('/classification/train', (req, res) => forwardToPython(req, res, '/api/classification/train', 'post', req.body));

// Fairness
router.post('/fairness/audit', (req, res) => forwardToPython(req, res, '/api/fairness/audit', 'post', req.body));

// Clustering
router.post('/clustering/run', (req, res) => forwardToPython(req, res, '/api/clustering/run', 'post', req.body));

// Ensemble & CV
router.post('/ensemble/cv', (req, res) => forwardToPython(req, res, '/api/ensemble/cv', 'post', req.body));

// PDF & Excel Report Streaming
router.get('/export/pdf', async (req, res) => {
  try {
    const response = await axios({
      method: 'get',
      url: `${PYTHON_URL}/api/export/pdf`,
      responseType: 'stream',
      timeout: 15000
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="Student_Performance_Executive_Report.pdf"');
    response.data.pipe(res);
  } catch (err) {
    res.status(502).json({ success: false, error: 'Could not generate PDF: ' + err.message });
  }
});

router.get('/export/excel', async (req, res) => {
  try {
    const response = await axios({
      method: 'get',
      url: `${PYTHON_URL}/api/export/excel`,
      responseType: 'stream',
      timeout: 15000
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Student_Performance_Analysis.xlsx"');
    response.data.pipe(res);
  } catch (err) {
    res.status(502).json({ success: false, error: 'Could not generate Excel: ' + err.message });
  }
});

module.exports = router;
