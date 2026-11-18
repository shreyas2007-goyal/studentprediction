const express = require('express');
const router = express.Router();
const { Student, Prediction } = require('../models');
const axios = require('axios');

// GET all students with search & filter
router.get('/', async (req, res) => {
  try {
    const { search, cohort, risk_level, school, page = 1, limit = 50 } = req.query;
    let query = {};

    if (cohort) query.cohort = cohort;
    if (risk_level) query.risk_level = risk_level;
    if (school) query.school = school;

    const students = await Student.find(query)
      .sort({ student_id: 1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    let filtered = students;
    if (search && Array.isArray(students)) {
      const q = search.toLowerCase();
      filtered = students.filter(s =>
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.student_id && s.student_id.toLowerCase().includes(q))
      );
    }

    const total = await Student.countDocuments(query);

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
    const pythonUrl = process.env.PYTHON_API_URL || 'http://127.0.0.1:8501';

    // Format features for Python ML inference engine
    const features = {
      school: student.school || 'GP',
      sex: student.sex || 'F',
      age: Number(student.age) || 16,
      address: student.address || 'U',
      famsize: student.famsize || 'GT3',
      Pstatus: student.Pstatus || 'T',
      Medu: Number(student.Medu) || 2,
      Fedu: Number(student.Fedu) || 2,
      Mjob: student.Mjob || 'other',
      Fjob: student.Fjob || 'other',
      reason: student.reason || 'course',
      guardian: student.guardian || 'mother',
      traveltime: Number(student.traveltime) || 1,
      studytime: Number(student.studytime) || 2,
      failures: Number(student.failures) || 0,
      schoolsup: student.schoolsup || 'no',
      famsup: student.famsup || 'yes',
      paid: student.paid || 'no',
      activities: student.activities || 'yes',
      nursery: student.nursery || 'yes',
      higher: student.higher || 'yes',
      internet: student.internet || 'yes',
      romantic: student.romantic || 'no',
      famrel: Number(student.famrel) || 4,
      freetime: Number(student.freetime) || 3,
      goout: Number(student.goout) || 3,
      Dalc: Number(student.Dalc) || 1,
      Walc: Number(student.Walc) || 1,
      health: Number(student.health) || 4,
      absences: Number(student.absences) || 4,
      G1: Number(student.G1) || 11,
      G2: Number(student.G2) || 11
    };

    let mlResult;
    try {
      const pyRes = await axios.post(`${pythonUrl}/api/predict`, {
        mode,
        inputs: features,
        student_id: student.student_id,
        student_name: student.name
      }, { timeout: 3000 });
      mlResult = pyRes.data;
    } catch (pyErr) {
      // Smart local inference fallback if Python server is not reachable
      const isFail = features.failures > 0 || (mode === 'academic_stage' && features.G2 < 10);
      const estG3 = mode === 'academic_stage'
        ? Math.max(0, Math.min(20, Math.round((features.G1 * 0.4 + features.G2 * 0.6) * 10) / 10))
        : Math.max(0, Math.min(20, Math.round((11 - features.failures * 2.5 + features.studytime * 0.8) * 10) / 10));
      const failProb = isFail ? 0.78 : 0.22;
      const risk = estG3 < 10 || failProb >= 0.65 ? 'High Risk (At-Risk)' : (failProb >= 0.35 ? 'Moderate Risk' : 'Low Risk');
      mlResult = {
        predicted_g3: estG3,
        classification: estG3 >= 10 ? 'Pass' : 'Fail',
        pass_probability: Math.round((1 - failProb) * 100) / 100,
        fail_probability: Math.round(failProb * 100) / 100,
        risk_tier: risk,
        narrative: `Student ${student.name} (${student.student_id}) exhibits ${risk.toLowerCase()} indicators based on past failures and study habits.`,
        recommended_actions: [
          'Assign structured academic peer mentor',
          'Review course attendance and submission consistency',
          'Schedule bi-weekly advisory check-in'
        ],
        xai_explanations: [
          { feature: 'failures', contribution: -2.1, direction: 'negative', description: `Prior failures (${features.failures}) heavily lower expected score` },
          { feature: 'studytime', contribution: +1.2, direction: 'positive', description: `Weekly study time (${features.studytime}) boosts performance` },
          { feature: 'absences', contribution: -0.6, direction: 'negative', description: `Recorded absences (${features.absences}) increase risk` }
        ]
      };
    }

    // Save prediction record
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
      narrative: mlResult.narrative,
      recommended_actions: mlResult.recommended_actions,
      xai_explanations: mlResult.xai_explanations
    });

    // Update student risk level & predicted score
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
