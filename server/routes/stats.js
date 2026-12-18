const express = require('express');
const router = express.Router();
const { Student, Prediction } = require('../models');
const { getStatus } = require('../config/db');
const axios = require('axios');

router.get('/', async (req, res) => {
  try {
    const totalStudents = await Student.countDocuments();
    const mathCount = await Student.countDocuments({ cohort: 'Mathematics' });
    const porCount = await Student.countDocuments({ cohort: 'Portuguese' });
    const highRiskCount = await Student.countDocuments({ risk_level: 'High Risk (At-Risk)' });
    const modRiskCount = await Student.countDocuments({ risk_level: 'Moderate Risk' });
    const lowRiskCount = await Student.countDocuments({ risk_level: 'Low Risk' });
    const totalPredictions = await Prediction.countDocuments();

    const pythonUrl = process.env.PYTHON_API_URL || 'http://127.0.0.1:8501';
    let pythonStatus = 'Offline';
    let activeCohort = 'Mathematics';
    let pythonState = null;
    try {
      const hdrs = {};
      if (req.headers.authorization) hdrs.Authorization = req.headers.authorization;
      if (req.headers['x-workspace-id']) hdrs['X-Workspace-Id'] = req.headers['x-workspace-id'];
      const pyRes = await axios.get(`${pythonUrl}/api/state`, { timeout: 2000, headers: hdrs });
      if (pyRes.status === 200) {
        pythonStatus = 'Online (Scikit-Learn)';
        pythonState = pyRes.data;
        activeCohort = pyRes.data?.active_dataset_name || pyRes.data?.cohort || 'Mathematics';
      }
    } catch (e) {
      pythonStatus = 'Standby / Offline';
    }

    res.json({
      success: true,
      data: {
        totalStudents,
        mathCount,
        porCount,
        highRiskCount,
        modRiskCount,
        lowRiskCount,
        totalPredictions,
        activeCohort,
        pythonState,
        dbStatus: getStatus(),
        pythonStatus
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
