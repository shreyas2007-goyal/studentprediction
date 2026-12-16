import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json'
  }
});

// Core State & Telemetry
export const getStats = () => api.get('/stats').then(res => res.data);
export const getHealth = () => api.get('/health').then(res => res.data);

// Students (MongoDB / Document Store + ML Inference)
export const getStudents = (params) => api.get('/students', { params }).then(res => res.data);
export const getStudent = (id) => api.get(`/students/${id}`).then(res => res.data);
export const createStudent = (data) => api.post('/students', data).then(res => res.data);
export const updateStudent = (id, data) => api.put(`/students/${id}`, data).then(res => res.data);
export const deleteStudent = (id) => api.delete(`/students/${id}`).then(res => res.data);
export const predictStudent = (id, mode = 'early_warning') => api.post(`/students/${id}/predict`, { mode }).then(res => res.data);

// Prediction History
export const getPredictions = (params) => api.get('/predictions', { params }).then(res => res.data);
export const makePrediction = (data) => api.post('/predictions', data).then(res => res.data);
export const deletePrediction = (id) => api.delete(`/predictions/${id}`).then(res => res.data);

// Python ML Service Proxy Endpoints
export const getMLState = () => api.get('/ml/state').then(res => res.data);
export const getDashboardSummary = () => api.get('/ml/dashboard-summary').then(res => res.data);
export const getMLDatasets = () => api.get('/ml/datasets').then(res => res.data);
export const switchCohort = (cohort) => api.post('/ml/cohort/switch', { cohort }).then(res => res.data);
export const runDataCleaning = (params) => api.post('/ml/cleaning/run', params || {}).then(res => res.data);
export const getMLEda = () => api.get('/ml/eda').then(res => res.data);
export const runSimpleRegression = (params) => api.post('/ml/regression/simple', params).then(res => res.data);
export const runMultipleRegression = (params) => api.post('/ml/regression/multiple', params).then(res => res.data);
export const trainClassifiers = (params) => api.post('/ml/classification/train', params).then(res => res.data);
export const auditFairness = (demographic_col) => api.post('/ml/fairness/audit', { demographic_col }).then(res => res.data);
export const runClustering = (params) => api.post('/ml/clustering/run', params).then(res => res.data);
export const runEnsembleCV = (params) => api.post('/ml/ensemble/cv', params).then(res => res.data);

export default api;
