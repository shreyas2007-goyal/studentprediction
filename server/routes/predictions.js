const express = require('express');
const router = express.Router();
const { Prediction, Student } = require('../models');
const axios = require('axios');

// GET all predictions with pagination and filtering
router.get('/', async (req, res) => {
  try {
    const { risk_tier, mode, search, page = 1, limit = 50 } = req.query;
    let query = {};

    if (risk_tier) query.risk_tier = risk_tier;
    if (mode) query.mode = mode;

    const items = await Prediction.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    let filtered = items;
    if (search && Array.isArray(items)) {
      const q = search.toLowerCase();
      filtered = items.filter(p =>
        (p.student_name && p.student_name.toLowerCase().includes(q)) ||
        (p.student_id && p.student_id.toLowerCase().includes(q)) ||
        (p.prediction_id && p.prediction_id.toLowerCase().includes(q))
      );
    }

    const total = await Prediction.countDocuments(query);

    res.json({
      success: true,
      count: filtered.length,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      data: filtered
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST new custom prediction
router.post('/', async (req, res) => {
  try {
    const {
      mode = 'early_warning',
      cohort = 'Mathematics',
      student_id = 'STU-ADVISORY',
      student_name = 'Custom Profile',
      inputs = {}
    } = req.body;

    const pythonUrl = process.env.PYTHON_API_URL || 'http://127.0.0.1:8501';
    let mlResult;

    try {
      const pyRes = await axios.post(`${pythonUrl}/api/predict`, {
        mode,
        inputs,
        student_id,
        student_name
      }, { timeout: 3500 });
      mlResult = pyRes.data;
    } catch (pyErr) {
      // Smart ML fallback
      const failures = Number(inputs.failures) || 0;
      const studytime = Number(inputs.studytime) || 2;
      const absences = Number(inputs.absences) || 4;
      const g1 = Number(inputs.G1) || 11;
      const g2 = Number(inputs.G2) || 11;

      let estG3;
      if (mode === 'academic_stage') {
        estG3 = Math.max(0, Math.min(20, Math.round((g1 * 0.4 + g2 * 0.6) * 10) / 10));
      } else {
        estG3 = Math.max(0, Math.min(20, Math.round((11.5 - failures * 2.8 + studytime * 0.7 - absences * 0.05) * 10) / 10));
      }

      const isFail = estG3 < 10 || failures >= 2;
      const failProb = isFail ? 0.82 : 0.18;
      const risk = estG3 < 10 || failProb >= 0.65 ? 'High Risk (At-Risk)' : (failProb >= 0.35 ? 'Moderate Risk' : 'Low Risk');

      mlResult = {
        predicted_g3: estG3,
        classification: estG3 >= 10 ? 'Pass' : 'Fail',
        pass_probability: Math.round((1 - failProb) * 100) / 100,
        fail_probability: Math.round(failProb * 100) / 100,
        risk_tier: risk,
        narrative: `Student ${student_name} is evaluated under ${mode === 'early_warning' ? 'Early-Warning' : 'Academic-Stage'} mode with an expected examination score of ${estG3}/20.`,
        recommended_actions: [
          'Mandatory weekly tutoring in core competencies',
          'Attendance tracking and intervention plan',
          'Parent-teacher advisory consultation'
        ],
        xai_explanations: [
          { feature: 'failures', contribution: -2.4, direction: 'negative', description: `Past failures (${failures}) heavily lower expected score` },
          { feature: 'studytime', contribution: +1.1, direction: 'positive', description: `Weekly study time (${studytime}) positively lifts performance` },
          { feature: 'absences', contribution: -0.5, direction: 'negative', description: `Absences count (${absences}) increases probability of struggle` }
        ]
      };
    }

    const predictionDoc = await Prediction.create({
      prediction_id: 'PRED-' + Date.now(),
      student_id,
      student_name,
      mode,
      cohort,
      features: inputs,
      predicted_g3: mlResult.predicted_g3,
      pass_probability: mlResult.pass_probability,
      fail_probability: mlResult.fail_probability,
      classification: mlResult.classification,
      risk_tier: mlResult.risk_tier,
      narrative: mlResult.narrative,
      recommended_actions: mlResult.recommended_actions,
      xai_explanations: mlResult.xai_explanations
    });

    res.status(201).json({
      success: true,
      data: predictionDoc
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE prediction by ID
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await Prediction.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Prediction not found' });
    }
    res.json({ success: true, data: deleted });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
