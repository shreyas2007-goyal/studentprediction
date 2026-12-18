const express = require('express');
const router = express.Router();
const { Student, Prediction } = require('../models');
const { runStudentInference, sanitizeStudentFeatures } = require('../utils/pythonMlClient');

// GET all students with search & filter
router.get('/', async (req, res) => {
  try {
    const { search, cohort, risk_level, school, page = 1, limit = 50 } = req.query;
    const query = {};

    if (cohort) query.cohort = cohort;
    if (risk_level) query.risk_level = risk_level;
    if (school) query.school = school;

    const allMatched = await Student.find(query).sort({ student_id: 1 });
    let filtered = Array.isArray(allMatched) ? allMatched : [];

    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(s =>
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.student_id && s.student_id.toLowerCase().includes(q))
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

// GET student by ID
router.get('/:id', async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }
    res.json({ success: true, data: student });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST new student
router.post('/', async (req, res) => {
  try {
    const payload = req.body;
    if (!payload.student_id) {
      payload.student_id = 'STU-' + Math.floor(1000 + Math.random() * 9000);
    }
    const student = await Student.create(payload);
    res.status(201).json({ success: true, data: student });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// PUT update student
router.put('/:id', async (req, res) => {
  try {
    const updated = await Student.findByIdAndUpdate(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// DELETE student
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await Student.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }
    res.json({ success: true, data: deleted });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST run prediction for an existing student
router.post('/:id/predict', async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }

    const mode = req.body.mode || 'early_warning';
    const features = sanitizeStudentFeatures(student);
    const mlResult = await runStudentInference({
      student_id: student.student_id,
      student_name: student.name,
      mode,
      inputs: features,
      authHeader: req.headers.authorization || null,
      workspaceId: req.headers['x-workspace-id'] || null
    });

    const predRecord = await Prediction.create({
      prediction_id: 'PRED-' + Date.now(),
      student_id: student.student_id,
      student_name: student.name,
      mode,
      cohort: student.cohort,
      features,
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

    await Student.findByIdAndUpdate(student._id || student.student_id, {
      risk_level: mlResult.risk_tier,
      predicted_g3: mlResult.predicted_g3
    });

    res.json({
      success: true,
      prediction: predRecord
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
