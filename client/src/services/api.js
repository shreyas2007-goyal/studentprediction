import axios from 'axios';

const API_BASE = '/api';

const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json'
  }
});

export const getStats = () => api.get('/stats').then(res => res.data);
export const getHealth = () => api.get('/health').then(res => res.data);

// Students
export const getStudents = (params) => api.get('/students', { params }).then(res => res.data);
export const getStudent = (id) => api.get(`/students/${id}`).then(res => res.data);
export const createStudent = (data) => api.post('/students', data).then(res => res.data);
export const updateStudent = (id, data) => api.put(`/students/${id}`, data).then(res => res.data);
export const deleteStudent = (id) => api.delete(`/students/${id}`).then(res => res.data);
export const predictStudent = (id, mode) => api.post(`/students/${id}/predict`, { mode }).then(res => res.data);

// Predictions
export const getPredictions = (params) => api.get('/predictions', { params }).then(res => res.data);
export const makePrediction = (data) => api.post('/predictions', data).then(res => res.data);
export const deletePrediction = (id) => api.delete(`/predictions/${id}`).then(res => res.data);

// ML Service Proxy
export const getMLState = () => api.get('/ml/state').then(res => res.data);
export const getMLDatasets = () => api.get('/ml/datasets').then(res => res.data);
export const switchCohort = (cohort) => api.post('/ml/cohort/switch', { cohort }).then(res => res.data);
export const getMLEda = () => api.get('/ml/eda').then(res => res.data);
export const runSimpleRegression = (feature) => api.post('/ml/regression/simple', { feature }).then(res => res.data);
export const runMultipleRegression = (features) => api.post('/ml/regression/multiple', { features }).then(res => res.data);
export const trainClassifiers = (params) => api.post('/ml/classification/train', params).then(res => res.data);
export const auditFairness = (protected_attribute) => api.post('/ml/fairness/audit', { protected_attribute }).then(res => res.data);
export const runClustering = (params) => api.post('/ml/clustering/run', params).then(res => res.data);
export const runEnsembleCV = (params) => api.post('/ml/ensemble/cv', params).then(res => res.data);

export default api;
