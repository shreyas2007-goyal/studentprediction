const fs = require('fs');
const path = require('path');
const { connectDB } = require('./config/db');
const { Student, Prediction } = require('./models');

const FIRST_NAMES = ['Liam', 'Emma', 'Noah', 'Olivia', 'Ethan', 'Sophia', 'Lucas', 'Ava', 'Mason', 'Isabella', 'Leo', 'Mia', 'Oliver', 'Amelia', 'Elijah', 'Harper', 'Aiden', 'Evelyn', 'James', 'Abigail', 'Mateo', 'Emily', 'Daniel', 'Ella', 'Alexander', 'Elizabeth', 'Benjamin', 'Camila', 'Henry', 'Luna'];
const LAST_NAMES = ['Silva', 'Santos', 'Ferreira', 'Pereira', 'Oliveira', 'Costa', 'Rodrigues', 'Martins', 'Jesus', 'Sousa', 'Fernandes', 'Goncalves', 'Gomes', 'Lopes', 'Marques', 'Alves', 'Almeida', 'Ribeiro', 'Pinto', 'Carvalho'];

function getRandomName(index) {
  const first = FIRST_NAMES[index % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length];
  return `${first} ${last}`;
}

function parseCSV(filePath, cohortName) {
  if (!fs.existsSync(filePath)) {
    console.warn(`File not found: ${filePath}`);
    return [];
  }
  const content = fs.readFileSync(filePath, 'utf-8').trim();
  const lines = content.split(/\r?\n/);
  if (lines.length < 2) return [];

  // Detect delimiter (semicolon vs comma)
  const headerLine = lines[0];
  const delim = headerLine.includes(';') ? ';' : ',';
  const headers = headerLine.split(delim).map(h => h.replace(/^["']|["']$/g, '').trim());

  const records = [];
  for (let i = 1; i < lines.length; i++) {
    const row = lines[i];
    if (!row.trim()) continue;
    const parts = row.split(delim).map(p => p.replace(/^["']|["']$/g, '').trim());
    if (parts.length < headers.length) continue;

    const obj = { cohort: cohortName };
    headers.forEach((h, idx) => {
      const val = parts[idx];
      if (['age', 'Medu', 'Fedu', 'traveltime', 'studytime', 'failures', 'famrel', 'freetime', 'goout', 'Dalc', 'Walc', 'health', 'absences', 'G1', 'G2', 'G3'].includes(h)) {
        obj[h] = Number(val) || 0;
      } else {
        obj[h] = val;
      }
    });

    const prefix = cohortName === 'Mathematics' ? 'MAT' : 'POR';
    obj.student_id = `${prefix}-${String(i).padStart(4, '0')}`;
    obj.name = getRandomName(i);

    // Initial risk tier based on academic performance
    const isHighRisk = obj.G3 < 10 || obj.failures >= 2 || (obj.absences > 12 && obj.studytime <= 1);
    const isModerateRisk = !isHighRisk && (obj.G3 <= 11 || obj.failures === 1 || obj.absences > 8);
    obj.risk_level = isHighRisk ? 'High Risk (At-Risk)' : (isModerateRisk ? 'Moderate Risk' : 'Low Risk');
    obj.predicted_g3 = obj.G3;

    records.push(obj);
  }
  return records;
}

async function seed() {
  await connectDB();
  console.log('[Seed] Beginning student dataset ingestion...');

  const mathPath = path.join(__dirname, '..', 'data', 'student-mat.csv');
  const porPath = path.join(__dirname, '..', 'data', 'student-por.csv');

  const mathStudents = parseCSV(mathPath, 'Mathematics');
  const porStudents = parseCSV(porPath, 'Portuguese');

  console.log(`[Seed] Parsed ${mathStudents.length} Mathematics students and ${porStudents.length} Portuguese students.`);

  const all = [...mathStudents, ...porStudents];

  // Clear existing
  try {
    await Student.deleteMany({});
  } catch (e) { }

  // Batch insert
  const batchSize = 100;
  for (let i = 0; i < all.length; i += batchSize) {
    const chunk = all.slice(i, i + batchSize);
    await Student.insertMany(chunk);
  }

  // Create initial demo predictions for test audit
  try {
    await Prediction.deleteMany({});
    await Prediction.create({
      prediction_id: 'PRED-INIT-001',
      student_id: 'MAT-0003',
      student_name: 'Lucas Ferreira',
      mode: 'early_warning',
      cohort: 'Mathematics',
      features: { failures: 3, studytime: 1, absences: 10, Medu: 1 },
      predicted_g3: 6.8,
      pass_probability: 0.15,
      fail_probability: 0.85,
      classification: 'Fail',
      risk_tier: 'High Risk (At-Risk)',
      narrative: 'High probability of academic failure due to chronic course failure history (3 prior failures) and minimal study engagement.',
      recommended_actions: [
        'Immediate assignment of 1-on-1 peer tutor in foundational algebra',
        'Academic counseling to address time allocation'
      ],
      xai_explanations: [
        { feature: 'failures', contribution: -3.2, direction: 'negative', description: 'Past failures heavily penalize score' },
        { feature: 'studytime', contribution: -1.0, direction: 'negative', description: 'Study time under 2 hours per week' }
      ]
    });
  } catch (e) { }

  console.log(`✓ [Seed] Successfully seeded ${all.length} total students into database!`);
  process.exit(0);
}

seed().catch(err => {
  console.error('[Seed Error]', err);
  process.exit(1);
});
