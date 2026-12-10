const db = require('./db');

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const visibleBeers = () =>
  db.get().beers.filter((b) => b.visible).sort((a, b) => (a.order || 0) - (b.order || 0));

// Une actualité datée dans le futur reste cachée jusqu'à ce jour-là (publication programmée).
const publishedNews = () =>
  db.get().news
    .filter((n) => n.published && n.date <= todayStr())
    .sort((a, b) => b.date.localeCompare(a.date));

const visibleTabs = () =>
  (db.get().tabs || []).filter((t) => t.visible).sort((a, b) => (a.order || 0) - (b.order || 0));

// Mentions légales obligatoires encore vides (affichées dans le tableau de bord)
const LEGAL_REQUIRED = {
  company: 'raison sociale',
  legalForm: 'forme juridique',
  siret: 'SIRET',
  publisher: 'directeur de la publication',
  hostName: "nom de l'hébergeur",
  hostAddress: "adresse de l'hébergeur",
  hostPhone: "téléphone de l'hébergeur",
};
const missingLegal = () => {
  const s = db.get().settings;
  const legal = s.legal || {};
  const missing = Object.keys(LEGAL_REQUIRED).filter((k) => !legal[k]).map((k) => LEGAL_REQUIRED[k]);
  if (!s.email) missing.push('e-mail de contact');
  return missing;
};

const slugify = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

module.exports = { todayStr, visibleBeers, publishedNews, visibleTabs, missingLegal, slugify };
