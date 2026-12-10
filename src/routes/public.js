const router = require('express').Router();
const db = require('../db');
const { checkCsrf, flash } = require('../middleware');
const { visibleBeers, publishedNews, visibleTabs } = require('../content');
const strings = require('../i18n');

const sectionOn = (key) => (req, res, next) =>
  db.get().settings.sections[key] === false ? next('router') : next();

// Redirection interne uniquement : « // » et « /\ » mèneraient vers un autre site
const safeRedirect = (r) => (typeof r === 'string' && /^\/(?![/\\])/.test(r) && !/[\s\\]/.test(r) ? r : '/');

router.get('/', (req, res) => {
  const d = db.get();
  const beers = visibleBeers();
  res.render('public/home', {
    home: d.home,
    beers: beers.filter((b) => b.featured).length ? beers.filter((b) => b.featured) : beers.slice(0, 3),
    news: publishedNews().slice(0, 3),
    brewery: d.pages.brewery,
    engagements: d.pages.engagements,
  });
});

router.get('/lang/:code', (req, res) => {
  const code = req.params.code === 'en' ? 'en' : 'fr';
  res.cookie('lang', code, { maxAge: 365 * 24 * 3600 * 1000, sameSite: 'lax' });
  res.redirect(safeRedirect(req.query.r));
});

// Vérification de l'âge à partir de la date de naissance.
// La date sert uniquement au calcul : elle n'est ni enregistrée ni journalisée.
const LEGAL_AGE = 18;

function ageFromBirthDate(day, month, year) {
  const d = parseInt(day, 10);
  const m = parseInt(month, 10);
  const y = parseInt(year, 10);
  const now = new Date();
  if (!/^\d{1,2}$/.test(String(day).trim()) || !/^\d{1,2}$/.test(String(month).trim()) || !/^\d{4}$/.test(String(year).trim())) return null;
  if (y < 1900 || y > now.getFullYear()) return null;
  const birth = new Date(y, m - 1, d);
  // Refuse les dates impossibles (31 février…) et les dates dans le futur
  if (birth.getFullYear() !== y || birth.getMonth() !== m - 1 || birth.getDate() !== d || birth > now) return null;
  let age = now.getFullYear() - y;
  if (now.getMonth() < m - 1 || (now.getMonth() === m - 1 && now.getDate() < d)) age -= 1;
  return age;
}

router.post('/verification-age', (req, res) => {
  const b = req.body;
  const back = safeRedirect(b.r);
  const age = ageFromBirthDate(b.day ?? '', b.month ?? '', b.year ?? '');
  if (age === null) return res.redirect(`${back}?age=invalide`);
  if (age < LEGAL_AGE) return res.redirect(`${back}?age=refuse`);
  res.cookie('age_ok', '1', { maxAge: 30 * 24 * 3600 * 1000, sameSite: 'lax', secure: process.env.COOKIE_SECURE === '1' });
  res.redirect(back);
});

router.get('/bieres', sectionOn('beers'), (req, res) => {
  res.render('public/beers', { title: res.locals.__('nav_beers'), beers: visibleBeers() });
});

router.get('/bieres/:slug', sectionOn('beers'), (req, res, next) => {
  const beer = visibleBeers().find((b) => b.slug === req.params.slug);
  if (!beer) return next();
  const others = visibleBeers().filter((b) => b.id !== beer.id).slice(0, 3);
  res.render('public/beer', { title: beer.name, beer, others });
});

router.get('/la-brasserie', sectionOn('brewery'), (req, res) => {
  const page = db.get().pages.brewery;
  res.render('public/page', { title: res.locals.t(page.title), page, pageKey: 'brewery' });
});

router.get('/le-mot-du-directeur', sectionOn('director'), (req, res) => {
  const page = db.get().pages.director;
  res.render('public/director', { title: res.locals.t(page.title), page });
});

router.get('/nos-engagements', sectionOn('engagements'), (req, res) => {
  const page = db.get().pages.engagements;
  res.render('public/page', { title: res.locals.t(page.title), page, pageKey: 'engagements' });
});

router.get('/mentions-legales', (req, res) => {
  const page = db.get().pages.legal;
  res.render('public/legal', { title: res.locals.t(page.title), page });
});

// Date à mettre à jour à chaque modification de la politique de confidentialité
const PRIVACY_UPDATED = '2026-12-10';
router.get('/politique-de-confidentialite', (req, res) => {
  res.render('public/privacy', { title: res.locals.__('privacy'), privacyUpdated: PRIVACY_UPDATED });
});

router.get('/actualites', sectionOn('news'), (req, res) => {
  res.render('public/news', { title: res.locals.__('nav_news'), news: publishedNews() });
});

router.get('/actualites/:id', sectionOn('news'), (req, res, next) => {
  const item = publishedNews().find((n) => n.id === req.params.id);
  if (!item) return next();
  res.render('public/news-item', { title: res.locals.t(item.title), item });
});

router.get('/contact', (req, res) => {
  res.render('public/contact', { title: res.locals.__('nav_contact'), form: {} });
});

// Limite simple anti-spam : 5 messages par heure et par IP
const contactHits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [ip, hits] of contactHits) if (hits.every((t) => now - t >= 3600 * 1000)) contactHits.delete(ip);
}, 15 * 60 * 1000).unref();
const MAX_MESSAGES = 2000; // au-delà, les plus anciens messages sont supprimés
router.post('/contact', checkCsrf, (req, res) => {
  const s = strings[req.lang];
  const b = req.body;
  if (b.website) return res.redirect('/contact'); // champ piège rempli par les robots

  const now = Date.now();
  const hits = (contactHits.get(req.ip) || []).filter((t) => now - t < 3600 * 1000);
  if (hits.length >= 5) {
    flash(req, 'error', s.msg_limit);
    return res.redirect('/contact');
  }

  const form = {
    name: String(b.name || '').trim().slice(0, 120),
    email: String(b.email || '').trim().slice(0, 160),
    subject: String(b.subject || '').trim().slice(0, 160),
    message: String(b.message || '').trim().slice(0, 5000),
  };
  if (!form.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email) || !form.message) {
    return res.status(400).render('public/contact', {
      title: res.locals.__('nav_contact'),
      form,
      flash: { type: 'error', msg: s.msg_invalid },
    });
  }

  hits.push(now);
  contactHits.set(req.ip, hits);
  db.update((d) => {
    d.messages.unshift({ id: db.newId(), ...form, date: new Date().toISOString(), read: false });
    if (d.messages.length > MAX_MESSAGES) d.messages.length = MAX_MESSAGES;
  });
  flash(req, 'success', s.msg_sent);
  res.redirect('/contact');
});

// Pages des onglets créés depuis l'administration (à garder en dernier)
router.get('/:slug', (req, res, next) => {
  const tab = visibleTabs().find((t) => t.slug === req.params.slug && !t.link);
  if (!tab) return next();
  res.render('public/tab', { title: res.locals.t(tab.title), tab });
});

module.exports = router;
