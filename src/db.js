// Stockage JSON simple : un seul fichier data/db.json, écrit de façon atomique.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const SECRET_FILE = path.join(DATA_DIR, '.session-secret');

let state = null;

function load() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    state = readJson(DB_FILE);
    if (!state) {
      // Fichier abîmé (coupure pendant une écriture, modification à la main…) : on repart de la copie de secours
      console.error(`${DB_FILE} est illisible, utilisation de la copie de secours ${DB_FILE}.bak`);
      state = readJson(DB_FILE + '.bak');
      if (!state) throw new Error(`Base de données illisible : ${DB_FILE} (et pas de copie de secours valide)`);
      fs.copyFileSync(DB_FILE, `${DB_FILE}.corrompu-${Date.now()}`);
      fs.copyFileSync(DB_FILE + '.bak', DB_FILE);
    }
    migrate();
  } else {
    state = require('./seed')();
    save();
    console.log('Base initialisée avec le contenu par défaut.');
  }
  return state;
}

function readJson(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' && data.settings ? data : null;
  } catch {
    return null;
  }
}

// Ajoute aux bases existantes les rubriques apparues depuis leur création,
// et complète ce qui manquerait pour qu'aucune page ne plante.
function migrate() {
  const defaults = require('./seed')();
  let changed = false;
  for (const key of ['beers', 'news', 'messages', 'admins', 'tabs']) {
    if (!Array.isArray(state[key])) {
      state[key] = key === 'admins' ? defaults.admins : [];
      changed = true;
    }
  }
  for (const key of ['home', 'pages']) {
    if (!state[key] || typeof state[key] !== 'object') {
      state[key] = defaults[key];
      changed = true;
    }
  }
  for (const key of Object.keys(defaults.pages)) {
    if (!state.pages[key]) {
      state.pages[key] = defaults.pages[key];
      changed = true;
    }
  }
  if (!state.settings.sections) state.settings.sections = {};
  if (!state.settings.legal) {
    state.settings.legal = defaults.settings.legal;
    // L'ancien texte provisoire des mentions légales est remplacé par la page générée
    const legal = state.pages.legal;
    if (legal && legal.body && /À compléter depuis l'administration/.test(legal.body.fr || '')) {
      legal.body = { fr: '', en: '' };
    }
    changed = true;
  }
  for (const key of Object.keys(defaults.settings.sections)) {
    if (state.settings.sections[key] === undefined) {
      state.settings.sections[key] = true;
      changed = true;
    }
  }
  if (changed) save();
}

function save() {
  state.settings.updatedAt = new Date().toISOString();
  if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, DB_FILE + '.bak');
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function get() {
  return state;
}

function update(fn) {
  fn(state);
  save();
}

function sessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (!fs.existsSync(SECRET_FILE)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString('hex'));
  }
  return fs.readFileSync(SECRET_FILE, 'utf8').trim();
}

// Adresse secrète de l'administration (au lieu de /admin, que les robots testent en premier).
// ADMIN_PATH permet de la choisir ; sinon une adresse aléatoire est créée une fois puis conservée.
const ADMIN_PATH_FILE = path.join(DATA_DIR, '.admin-path');
const validAdminPath = (p) => /^\/[a-z0-9-]{8,64}$/i.test(p) && p.toLowerCase() !== '/admin';

function adminPath() {
  // Espaces, guillemets et « / » copiés par erreur autour de la valeur sont retirés
  const raw = process.env.ADMIN_PATH;
  const cleaned = raw && raw.trim().replace(/^["']+|["']+$/g, '').trim().replace(/^\/+|\/+$/g, '');
  if (cleaned) {
    const fromEnv = '/' + cleaned;
    if (validAdminPath(fromEnv)) return fromEnv;
    // Valeur invalide : on le signale sans bloquer le démarrage, et on utilise une adresse aléatoire
    console.error(`ADMIN_PATH ignoré car invalide (valeur reçue : ${JSON.stringify(raw)}). `
      + 'Attendu : 8 à 64 caractères parmi a-z, 0-9 et « - », différent de « admin ». '
      + 'Adresse aléatoire utilisée à la place (voir « Administration » ci-dessous).');
  }
  if (fs.existsSync(ADMIN_PATH_FILE)) {
    const saved = fs.readFileSync(ADMIN_PATH_FILE, 'utf8').trim();
    if (validAdminPath(saved)) return saved;
  }
  const generated = '/gestion-' + crypto.randomBytes(8).toString('hex');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(ADMIN_PATH_FILE, generated);
  return generated;
}

// RGPD : les messages du formulaire de contact sont supprimés 3 ans après leur envoi
// (durée annoncée dans la politique de confidentialité).
const MESSAGE_RETENTION_MS = 3 * 365.25 * 24 * 3600 * 1000;

function purgeOldMessages() {
  if (!state || !Array.isArray(state.messages)) return 0;
  const limit = Date.now() - MESSAGE_RETENTION_MS;
  const kept = state.messages.filter((m) => {
    const t = Date.parse(m.date);
    return isNaN(t) || t >= limit;
  });
  const removed = state.messages.length - kept.length;
  if (removed) {
    state.messages = kept;
    save();
    console.log(`${removed} message(s) de plus de 3 ans supprimé(s) (durée de conservation RGPD).`);
  }
  return removed;
}

const newId = () => crypto.randomBytes(6).toString('hex');

module.exports = { load, save, get, update, purgeOldMessages, sessionSecret, adminPath, newId, UPLOAD_DIR, DATA_DIR };
