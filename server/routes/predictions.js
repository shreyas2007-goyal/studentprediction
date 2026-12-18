const express = require('express');
const router = express.Router();
const { Prediction } = require('../models');
const { runStudentInference } = require('../utils/pythonMlClient');
const { isPortalAdminUser } = require('../middleware/auth');

// GET all predictions strictly scoped to authenticated owner (or all for admin)
router.get('/', async (req, res) => {
  try {
    const { risk_tier, mode, search, page = 1, limit = 50 } = req.query;
    const query = {};
    const admin = isPortalAdminUser(req.user);

    if (!admin) {
      query.owner_user_id = String(req.user?.user_id || '');
    }
    if (risk_tier) query.risk_tier = risk_tier;
    if (mode) query.mode = mode;

    const allItems = await Prediction.find(query).sort({ createdAt: -1 });
    let filtered = Array.isArray(allItems) ? allItems : [];

    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(p =>
        (p.student_name && p.student_name.toLowerCase().includes(q)) ||
        (p.student_id && p.student_id.toLowerCase().includes(q)) ||
        (p.prediction_id && p.prediction_id.toLowerCase().includes(q))
      );
    }

    const total = filtered.length;
    const pNum = Math.max(1, Number(page));
    const lim = Math.max(1, Number(limit));
    const paged = filtered.slice((pNum - 1) * lim, pNum * lim);

    res.json({
      success: true,
      count: paged.length,
      total,
      page: pNum,
      pages: Math.max(1, Math.ceil(total / lim)),
      data: paged
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST new custom prediction via Python ML Engine
router.post('/', async (req, res) => {
  try {
    const {
      mode = 'early_warning',
      cohort = 'Mathematics',
      student_id = 'REC-001',
      student_name = 'Custom Record',
      inputs = {},
      isCustomDataset = false
    } = req.body;

    const mlResult = await runStudentInference({
      student_id,
      student_name,
      mode,
      inputs,
      isCustomDataset,
      authHeader: req.headers.authorization || null,
      workspaceId: req.headers['x-workspace-id'] || null
    });

    const predictionDoc = await Prediction.create({
      prediction_id: 'PRED-' + Date.now(),
      owner_user_id: String(req.user?.user_id || ''),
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
      model_used: mlResult.model_used,
      narrative: mlResult.narrative,
      limitations: mlResult.limitations,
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

// DELETE prediction by ID (strictly owned by caller unless admin)
router.delete('/:id', async (req, res) => {
  try {
    const admin = isPortalAdminUser(req.user);
    if (!admin) {
      const target = await Prediction.findById(req.params.id);
      if (!target || String(target.owner_user_id || '') !== String(req.user?.user_id || '')) {
        return res.status(404).json({ success: false, error: 'Prediction not found' });
      }
    }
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
