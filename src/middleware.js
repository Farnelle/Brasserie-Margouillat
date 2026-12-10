const fs = require('fs');
const crypto = require('crypto');
const db = require('./db');
const strings = require('./i18n');
const { visibleTabs } = require('./content');

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* cookie mal formé : ignoré */
    }
  }
  return out;
}

function csrfToken(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  return req.session.csrf;
}

function checkCsrf(req, res, next) {
  // Le jeton reçu peut être n'importe quoi (tableau, caractères spéciaux…) : on compare des octets de même longueur
  const sent = Buffer.from(typeof (req.body && req.body._csrf) === 'string' ? req.body._csrf : '');
  const expected = Buffer.from(req.session.csrf || '');
  const ok = expected.length > 0 && sent.length === expected.length && crypto.timingSafeEqual(sent, expected);
  if (!ok) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(403).send('Session expirée, rechargez la page et réessayez.');
  }
  next();
}

// Variables et helpers disponibles dans toutes les vues
function locals(req, res, next) {
  req.cookies = parseCookies(req.headers.cookie);
  const lang = req.cookies.lang === 'en' ? 'en' : 'fr';
  req.lang = lang;

  res.locals.lang = lang;
  res.locals.site = db.get().settings;
  res.locals.tabs = visibleTabs();
  res.locals.currentPath = req.originalUrl.split('?')[0];
  res.locals.ageOk = req.cookies.age_ok === '1';
  res.locals.ageError = ['invalide', 'refuse'].includes(req.query.age) ? req.query.age : null;
  res.locals.t = (v) => (v && typeof v === 'object' ? v[lang] || v.fr || '' : v || '');
  res.locals.__ = (k) => strings[lang][k] || strings.fr[k] || k;
  res.locals.paragraphs = (text) => String(text || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  res.locals.fmtDate = (d) => {
    const date = new Date(d);
    if (isNaN(date)) return '';
    return date.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  res.locals.csrfToken = () => csrfToken(req);
  res.locals.flash = req.session.flash;
  delete req.session.flash;
  next();
}

function requireAuth(req, res, next) {
  const admin = req.session.adminId && db.get().admins.find((a) => a.id === req.session.adminId);
  if (!admin) return res.redirect(req.baseUrl + '/login');
  req.admin = admin;
  res.locals.admin = admin;
  // Tant que le mot de passe par défaut n'est pas changé, seule la page de changement est accessible
  if (admin.mustChangePassword && req.path !== '/password' && req.path !== '/logout') {
    if (req.method === 'GET') return res.redirect(req.baseUrl + '/password');
    return res.status(403).send('Changez d’abord le mot de passe par défaut.');
  }
  next();
}

function flash(req, type, msg) {
  req.session.flash = { type, msg };
}

module.exports = { locals, checkCsrf, requireAuth, flash };
