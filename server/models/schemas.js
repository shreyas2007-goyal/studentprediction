const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema({
  student_id: { type: String, required: true, unique: true },
  name: { type: String, default: 'Student' },
  school: { type: String, enum: ['GP', 'MS'], default: 'GP' },
  sex: { type: String, enum: ['F', 'M'], default: 'F' },
  age: { type: Number, default: 16 },
  address: { type: String, enum: ['U', 'R'], default: 'U' },
  famsize: { type: String, enum: ['LE3', 'GT3'], default: 'GT3' },
  Pstatus: { type: String, enum: ['T', 'A'], default: 'T' },
  Medu: { type: Number, default: 2 },
  Fedu: { type: Number, default: 2 },
  Mjob: { type: String, default: 'other' },
  Fjob: { type: String, default: 'other' },
  reason: { type: String, default: 'course' },
  guardian: { type: String, default: 'mother' },
  traveltime: { type: Number, default: 1 },
  studytime: { type: Number, default: 2 },
  failures: { type: Number, default: 0 },
  schoolsup: { type: String, enum: ['yes', 'no'], default: 'no' },
  famsup: { type: String, enum: ['yes', 'no'], default: 'yes' },
  paid: { type: String, enum: ['yes', 'no'], default: 'no' },
  activities: { type: String, enum: ['yes', 'no'], default: 'yes' },
  nursery: { type: String, enum: ['yes', 'no'], default: 'yes' },
  higher: { type: String, enum: ['yes', 'no'], default: 'yes' },
  internet: { type: String, enum: ['yes', 'no'], default: 'yes' },
  romantic: { type: String, enum: ['yes', 'no'], default: 'no' },
  famrel: { type: Number, default: 4 },
  freetime: { type: Number, default: 3 },
  goout: { type: Number, default: 3 },
  Dalc: { type: Number, default: 1 },
  Walc: { type: Number, default: 1 },
  health: { type: Number, default: 4 },
  absences: { type: Number, default: 4 },
  G1: { type: Number, default: 11 },
  G2: { type: Number, default: 11 },
  G3: { type: Number, default: 11 },
  cohort: { type: String, enum: ['Mathematics', 'Portuguese'], default: 'Mathematics' },
  risk_level: { type: String, enum: ['Low Risk', 'Moderate Risk', 'High Risk (At-Risk)'], default: 'Low Risk' },
  predicted_g3: { type: Number },
  createdAt: { type: Date, default: Date.now }
});

const predictionSchema = new mongoose.Schema({
  prediction_id: { type: String, required: true, unique: true },
  owner_user_id: { type: String, default: '', index: true },
  student_id: { type: String, default: 'ANON' },
  student_name: { type: String, default: 'Student' },
  mode: { type: String, enum: ['early_warning', 'academic_stage'], default: 'early_warning' },
  cohort: { type: String, default: 'Mathematics' },
  features: { type: Object, default: {} },
  predicted_g3: { type: Number, required: true },
  pass_probability: { type: Number, required: true },
  fail_probability: { type: Number, required: true },
  classification: { type: String, enum: ['Pass', 'Fail'], required: true },
  risk_tier: { type: String, enum: ['Low Risk', 'Moderate Risk', 'High Risk (At-Risk)'], required: true },
  xai_explanations: { type: Array, default: [] },
  narrative: { type: String },
  recommended_actions: { type: Array, default: [] },
  createdAt: { type: Date, default: Date.now }
});

const userSchema = new mongoose.Schema({
  user_id: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  role: { type: String, enum: ['student', 'faculty', 'admin'], default: 'student' },
  department: { type: String, default: 'Analytics' },
  authProvider: { type: String, enum: ['local', 'google', 'email', 'phone'], default: 'local' },
  googleId: { type: String, default: null },
  phone: { type: String, default: '' },
  avatar: { type: String, default: null },
  passwordHash: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

module.exports = {
  studentSchema,
  predictionSchema,
  userSchema
};
