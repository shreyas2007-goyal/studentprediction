const express = require('express');
const axios = require('axios');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();
const PYTHON_URL = process.env.PYTHON_API_URL || 'http://127.0.0.1:8501';

function buildForwardHeaders(req) {
  const fwd = {};
  if (req.headers.authorization) fwd.Authorization = req.headers.authorization;
  if (req.headers['user-agent']) fwd['User-Agent'] = req.headers['user-agent'];
  const realIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip;
  if (realIp) fwd['X-Forwarded-For'] = String(realIp);
  if (req.headers['x-sp-session-id']) fwd['x-sp-session-id'] = req.headers['x-sp-session-id'];
  if (req.headers['x-sp-visitor-id']) fwd['x-sp-visitor-id'] = req.headers['x-sp-visitor-id'];
  if (req.headers['accept-language']) fwd['Accept-Language'] = req.headers['accept-language'];
  return fwd;
}

router.post('/track', async (req, res) => {
  try {
    const pyRes = await axios.post(`${PYTHON_URL}/api/telemetry/track`, req.body || {}, {
      headers: buildForwardHeaders(req),
      timeout: 5000
    });
    return res.status(pyRes.status).json(pyRes.data);
  } catch (err) {
    return res.json({ success: true, data: { recorded: false } });
  }
});

router.get('/summary', requireAdmin, async (req, res) => {
  try {
    const pyRes = await axios.get(`${PYTHON_URL}/api/telemetry/summary`, {
      params: req.query,
      headers: buildForwardHeaders(req),
      timeout: 10000
    });
    return res.status(pyRes.status).json(pyRes.data);
  } catch (err) {
    const status = err.response?.status || 500;
    return res.status(status).json(err.response?.data || { success: false, error: 'Failed to load telemetry summary.' });
  }
});

router.get('/export', requireAdmin, async (req, res) => {
  try {
    const pyRes = await axios.get(`${PYTHON_URL}/api/telemetry/export`, {
      params: req.query,
      headers: buildForwardHeaders(req),
      responseType: 'arraybuffer',
      timeout: 15000
    });
    res.setHeader('Content-Type', 'text/csv');
    if (pyRes.headers['content-disposition']) {
      res.setHeader('Content-Disposition', pyRes.headers['content-disposition']);
    }
    return res.send(Buffer.from(pyRes.data));
  } catch (err) {
    return res.status(err.response?.status || 500).json({ success: false, error: 'Export failed.' });
  }
});

router.post('/send-digest', requireAdmin, async (req, res) => {
  try {
    const pyRes = await axios.post(`${PYTHON_URL}/api/telemetry/send-digest`, req.body || {}, {
      headers: buildForwardHeaders(req),
      timeout: 25000
    });
    return res.status(pyRes.status).json(pyRes.data);
  } catch (err) {
    const status = err.response?.status || 500;
    return res.status(status).json(err.response?.data || { success: false, error: 'Failed to dispatch digest report.' });
  }
});

router.delete('/logs', requireAdmin, async (req, res) => {
  try {
    const pyRes = await axios.delete(`${PYTHON_URL}/api/telemetry/logs`, {
      params: req.query,
      headers: buildForwardHeaders(req),
      timeout: 10000
    });
    return res.status(pyRes.status).json(pyRes.data);
  } catch (err) {
    return res.status(err.response?.status || 500).json({ success: false, error: 'Clear failed.' });
  }
});

module.exports = router;
