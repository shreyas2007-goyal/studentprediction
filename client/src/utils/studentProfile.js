const FEMALE_NAMES = [
  'Ananya Sharma', 'Diya Patel', 'Kavya Nair', 'Meera Iyer', 'Sana Khan',
  'Riya Verma', 'Aisha Siddiqui', 'Neha Kulkarni', 'Priya Menon', 'Ishita Das',
  'Tara Bose', 'Nandini Rao', 'Pooja Joshi', 'Shruti Desai', 'Aditi Kapoor',
  'Zoya Ali', 'Maya Sengupta', 'Kriti Malhotra', 'Sneha Bansal', 'Nidhi Chawla',
  'Elena Silva', 'Sofia Mendes', 'Clara Santos', 'Beatriz Costa'
];

const MALE_NAMES = [
  'Aarav Verma', 'Rohan Mehta', 'Kabir Gupta', 'Vikram Joshi', 'Arjun Rao',
  'Siddharth Nair', 'Karan Kapoor', 'Devansh Patel', 'Aditya Iyer', 'Nikhil Sharma',
  'Rehan Khan', 'Pranav Kulkarni', 'Varun Menon', 'Ishaan Bose', 'Rahul Desai',
  'Harsh Malhotra', 'Tushar Bansal', 'Gaurav Chawla', 'Sameer Ali', 'Manav Sengupta',
  'Lucas Silva', 'Matheus Santos', 'Gabriel Costa', 'Rafael Mendes'
];

const NEUTRAL_NAMES = [
  'Avery Lin', 'Jordan Reed', 'Samira Roy', 'Kiran Das',
  'Robin Sen', 'Taylor Brooks', 'Morgan Hayes', 'Noor Aziz'
];

function hashSeed(text) {
  let h = 2166136261;
  const str = String(text || '0');
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getFieldCI(row, candidates) {
  if (!row || typeof row !== 'object') return null;
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const lc = cand.toLowerCase();
    const matchedKey = keys.find(k => k.toLowerCase() === lc);
    if (matchedKey !== undefined && row[matchedKey] !== null && row[matchedKey] !== undefined) {
      const val = String(row[matchedKey]).trim();
      if (val && val.toLowerCase() !== 'nan' && val.toLowerCase() !== 'none') {
        return val;
      }
    }
  }
  return null;
}

/**
 * Resolves a human-readable student display name, ID, gender, and context subtitle
 * using actual columns from the active database row whenever present.
 */
export function resolveStudentProfile(row, index = 0, mlState = null) {
  const safeRow = row && typeof row === 'object' ? row : {};
  const isBuiltin = mlState?.is_builtin !== false;
  const datasetName = mlState?.active_dataset_name || 'Mathematics';

  // 1. Check real name columns in the active database row
  let dbName = getFieldCI(safeRow, [
    'student_name', 'full_name', 'fullname', 'name', 'learner_name', 'candidate_name', 'student'
  ]);
  if (!dbName) {
    const fn = getFieldCI(safeRow, ['first_name', 'firstname']);
    const ln = getFieldCI(safeRow, ['last_name', 'lastname', 'surname']);
    if (fn && ln) dbName = `${fn} ${ln}`;
    else if (fn) dbName = fn;
  }

  // 2. Check explicit ID column in database row
  const dbId = getFieldCI(safeRow, [
    'student_id', 'studentid', 'learner_id', 'candidate_id', 'roll_no', 'rollno', 'reg_no', 'id'
  ]);
  const defaultPrefix = isBuiltin ? (datasetName === 'Portuguese' ? 'POR' : 'MAT') : 'STU';
  const refId = dbId || `${defaultPrefix}-${String(index + 1).padStart(4, '0')}`;

  // 3. Detect gender from DB columns for matching portrait illustration & fallback name
  const rawSex = (getFieldCI(safeRow, ['sex', 'gender']) || '').toLowerCase();
  let gender = 'U';
  if (rawSex === 'f' || rawSex === 'female' || rawSex === 'girl' || rawSex === 'woman') {
    gender = 'F';
  } else if (rawSex === 'm' || rawSex === 'male' || rawSex === 'boy' || rawSex === 'man') {
    gender = 'M';
  }

  const seed = hashSeed(`${datasetName}:${refId}:${index}:${rawSex}`);
  let displayName = dbName;
  let isDerivedName = false;
  if (!displayName) {
    isDerivedName = true;
    if (gender === 'F') {
      displayName = FEMALE_NAMES[(seed + index) % FEMALE_NAMES.length];
    } else if (gender === 'M') {
      displayName = MALE_NAMES[(seed + index) % MALE_NAMES.length];
    } else {
      const pool = index % 2 === 0 ? FEMALE_NAMES : MALE_NAMES;
      displayName = pool[(seed + index) % pool.length] || NEUTRAL_NAMES[index % NEUTRAL_NAMES.length];
      gender = index % 2 === 0 ? 'F' : 'M';
    }
  }

  // 4. Context subtitle drawn directly from database attributes
  const age = getFieldCI(safeRow, ['age']);
  const school = getFieldCI(safeRow, ['school', 'institution', 'campus']);
  const track = getFieldCI(safeRow, [
    'group_track', 'department', 'major', 'topic', 'stageid', 'section', 'sectionid', 'reason'
  ]);

  let subtitle = '';
  if (isBuiltin) {
    const schoolLabel = school === 'MS' ? 'Mousinho da Silveira' : 'Gabriel Pereira School';
    subtitle = age ? `${schoolLabel} · Age ${age}` : schoolLabel;
  } else if (safeRow.Academic_Year) {
    subtitle = `Year ${safeRow.Academic_Year} · Sem ${safeRow.Current_Semester || 1}${track ? ` (${track})` : ''}`;
  } else if (track && age) {
    subtitle = `${track} · Age ${age}`;
  } else if (track) {
    subtitle = `${track} · ${datasetName}`;
  } else if (age) {
    subtitle = `${datasetName} · Age ${age}`;
  } else {
    subtitle = `${datasetName} (${mlState?.columns_list?.length || Object.keys(safeRow).length || 0} cols)`;
  }

  const initials = String(displayName)
    .split(/[\s_]+/)
    .filter(Boolean)
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'ST';

  return {
    displayName,
    refId,
    subtitle,
    gender,
    seed,
    initials,
    isDerivedName
  };
}
