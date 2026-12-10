const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const router = require('express').Router();
const multer = require('multer');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { checkCsrf, requireAuth, flash } = require('../middleware');
const { slugify, todayStr, missingLegal } = require('../content');

// ---------- Helpers ----------
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const bi = (v, max = 10000) => ({ fr: str(v && v.fr, max), en: str(v && v.en, max) });
const on = (v) => v === 'on' || v === '1' || v === 'true';
// Seuls les liens internes (/…) ou http(s) sont acceptés.
// « // » et « /\ » sont refusés : les navigateurs les traitent comme un lien vers un autre site.
const safeLink = (v) => {
  const s = str(v, 300);
  if (/[\s\\]/.test(s)) return '';
  return /^(\/(?!\/)|https?:\/\/)/i.test(s) ? s : '';
};

const MIME_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const upload = multer({
  storage: multer.diskStorage({
    destination: db.UPLOAD_DIR,
    filename: (req, file, cb) =>
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${MIME_EXT[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 200, fieldSize: 200 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(MIME_EXT[file.mimetype])),
});

// Le type annoncé par le navigateur n'est pas fiable : on vérifie la signature réelle du fichier
const SIGNATURES = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/gif': (b) => b.subarray(0, 4).toString('latin1') === 'GIF8',
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};

function isRealImage(file) {
  try {
    const fd = fs.openSync(file.path, 'r');
    const head = Buffer.alloc(12);
    fs.readSync(fd, head, 0, 12, 0);
    fs.closeSync(fd);
    return SIGNATURES[file.mimetype](head);
  } catch {
    return false;
  }
}

// Formulaire multipart avec une image optionnelle (champ "image")
const withImage = (req, res, next) =>
  upload.single('image')(req, res, (err) => {
    if (!err && req.file && !isRealImage(req.file)) {
      fs.promises.unlink(req.file.path).catch(() => {});
      req.file = undefined;
      err = { code: 'NOT_AN_IMAGE' };
    }
    if (err) {
      const messages = {
        LIMIT_FILE_SIZE: 'Image trop lourde (5 Mo maximum).',
        NOT_AN_IMAGE: "Ce fichier n'est pas une image JPG, PNG, WEBP ou GIF valide.",
      };
      flash(req, 'error', messages[err.code] || "Échec de l'envoi du formulaire.");
      return res.redirect(req.originalUrl);
    }
    next();
  });

// En cas d'erreur de saisie, l'image envoyée avec le formulaire ne doit pas rester sur le disque
const dropUpload = (req) => {
  if (req.file) fs.promises.unlink(req.file.path).catch(() => {});
};

function removeUpload(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return;
  const file = path.join(db.UPLOAD_DIR, path.basename(url));
  fs.promises.unlink(file).catch(() => {});
}

// Renvoie la nouvelle URL d'image en tenant compte d'un envoi ou d'une suppression
function nextImage(current, req) {
  if (req.file) {
    removeUpload(current);
    return '/uploads/' + req.file.filename;
  }
  if (on(req.body.removeImage)) {
    removeUpload(current);
    return '';
  }
  return current || '';
}

// ---------- Connexion ----------
const attempts = new Map(); // ip -> { count, until }
// Purge des anciennes tentatives pour que la table ne grossisse pas indéfiniment
setInterval(() => {
  const now = Date.now();
  for (const [ip, a] of attempts) if (a.until < now && now - (a.last || 0) > 60 * 60 * 1000) attempts.delete(ip);
}, 15 * 60 * 1000).unref();
// Empreinte factice : la vérification prend le même temps que l'identifiant existe ou non
const DUMMY_HASH = bcrypt.hashSync('identifiant-inexistant', 10);

router.get('/login', (req, res) => {
  if (req.session.adminId) return res.redirect(req.baseUrl);
  res.render('admin/login', { error: null });
});

router.post('/login', checkCsrf, async (req, res, next) => {
  try {
    const a = attempts.get(req.ip) || { count: 0, until: 0 };
    if (a.until > Date.now()) {
      return res.status(429).render('admin/login', { error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
    }
    const admin = db.get().admins.find((x) => x.username === str(req.body.username, 60));
    const password = str(req.body.password, 200);
    const valid = await bcrypt.compare(password, admin ? admin.passwordHash : DUMMY_HASH);
    if (!admin || !valid) {
      a.count += 1;
      a.last = Date.now();
      if (a.count >= 5) Object.assign(a, { count: 0, until: Date.now() + 15 * 60 * 1000 });
      attempts.set(req.ip, a);
      return res.status(401).render('admin/login', { error: 'Identifiant ou mot de passe incorrect.' });
    }
    attempts.delete(req.ip);
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.adminId = admin.id;
      res.redirect(req.baseUrl + (admin.mustChangePassword ? '/password' : ''));
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', checkCsrf, (req, res) => {
  req.session.destroy(() => res.redirect(req.baseUrl + '/login'));
});

// ---------- Tout ce qui suit nécessite d'être connecté ----------
router.use(requireAuth);
router.use((req, res, next) => {
  res.locals.unread = db.get().messages.filter((m) => !m.read).length;
  res.locals.adminPath = req.path;
  next();
});

router.get('/', (req, res) => {
  const d = db.get();
  res.render('admin/dashboard', {
    stats: {
      beers: d.beers.length,
      beersVisible: d.beers.filter((b) => b.visible).length,
      news: d.news.length,
      newsScheduled: d.news.filter((n) => n.published && n.date > todayStr()).length,
      messages: d.messages.length,
    },
    lastMessages: d.messages.slice(0, 5),
    announcement: d.settings.announcement,
    missingLegal: missingLegal(),
  });
});

// Message du jour (bandeau en haut du site), modifiable depuis le tableau de bord
router.post('/announcement', checkCsrf, (req, res) => {
  db.update((d) => {
    d.settings.announcement = {
      enabled: on(req.body.enabled),
      text: bi(req.body.text, 300),
      link: safeLink(req.body.link),
    };
  });
  flash(req, 'success', 'Message du jour mis à jour.');
  res.redirect(req.baseUrl);
});

// ---------- Réglages généraux ----------
router.get('/settings', (req, res) => res.render('admin/settings', { s: db.get().settings }));

router.post('/settings', checkCsrf, (req, res) => {
  const b = req.body;
  db.update((d) => {
    const s = d.settings;
    Object.assign(s, {
      name: str(b.name, 120) || 'Brasserie Margouillat',
      tagline: bi(b.tagline, 200),
      metaDescription: bi(b.metaDescription, 300),
      phone: str(b.phone, 40),
      email: str(b.email, 160),
      address: str(b.address, 200),
      city: str(b.city, 120),
      hours: bi(b.hours, 1000),
      socials: {
        instagram: safeLink(b.socials && b.socials.instagram),
        facebook: safeLink(b.socials && b.socials.facebook),
        tiktok: safeLink(b.socials && b.socials.tiktok),
      },
      legal: {
        company: str(b.legal && b.legal.company, 160),
        legalForm: str(b.legal && b.legal.legalForm, 80),
        capital: str(b.legal && b.legal.capital, 40),
        rcs: str(b.legal && b.legal.rcs, 120),
        siret: str(b.legal && b.legal.siret, 40),
        vat: str(b.legal && b.legal.vat, 40),
        publisher: str(b.legal && b.legal.publisher, 120),
        licence: str(b.legal && b.legal.licence, 160),
        hostName: str(b.legal && b.legal.hostName, 160),
        hostAddress: str(b.legal && b.legal.hostAddress, 300),
        hostPhone: str(b.legal && b.legal.hostPhone, 40),
      },
      ageGate: on(b.ageGate),
      sections: {
        beers: on(b.sections && b.sections.beers),
        brewery: on(b.sections && b.sections.brewery),
        director: on(b.sections && b.sections.director),
        engagements: on(b.sections && b.sections.engagements),
        news: on(b.sections && b.sections.news),
      },
    });
  });
  flash(req, 'success', 'Réglages enregistrés.');
  res.redirect(req.baseUrl + '/settings');
});

// ---------- Page d'accueil ----------
router.get('/home', (req, res) => res.render('admin/home', { home: db.get().home }));

router.post('/home', withImage, checkCsrf, (req, res) => {
  const b = req.body;
  db.update((d) => {
    d.home = {
      kicker: bi(b.kicker, 200),
      title: bi(b.title, 200),
      text: bi(b.text, 2000),
      ctaLabel: bi(b.ctaLabel, 80),
      image: nextImage(d.home.image, req),
    };
  });
  flash(req, 'success', "Page d'accueil mise à jour.");
  res.redirect(req.baseUrl + '/home');
});

// ---------- Pages de contenu ----------
const PAGES = { brewery: 'La Brasserie', director: 'Le mot du directeur', engagements: 'Nos Engagements', legal: 'Mentions légales' };

router.get('/pages/:key', (req, res, next) => {
  if (!PAGES[req.params.key]) return next();
  res.render('admin/page', { key: req.params.key, label: PAGES[req.params.key], page: db.get().pages[req.params.key] });
});

router.post('/pages/:key', withImage, checkCsrf, (req, res, next) => {
  const key = req.params.key;
  if (!PAGES[key]) return next();
  const b = req.body;
  db.update((d) => {
    const page = d.pages[key];
    Object.assign(page, {
      title: bi(b.title, 200),
      subtitle: bi(b.subtitle, 300),
      body: bi(b.body, 20000),
      image: nextImage(page.image, req),
    });
    if (key === 'engagements') {
      page.highlight = str(b.highlight, 20);
      page.highlightText = bi(b.highlightText, 300);
    }
    if (key === 'director') {
      page.signName = str(b.signName, 120);
      page.signRole = bi(b.signRole, 200);
    }
  });
  flash(req, 'success', `Page « ${PAGES[key]} » mise à jour.`);
  res.redirect(req.baseUrl + '/pages/' + key);
});

// ---------- Bières ----------
const BEER_STATUS = ['available', 'soon', 'out'];

function beerFromBody(b) {
  return {
    name: str(b.name, 80),
    style: bi(b.style, 120),
    tagline: bi(b.tagline, 200),
    description: bi(b.description, 5000),
    abv: str(b.abv, 10),
    volume: str(b.volume, 30),
    ibu: str(b.ibu, 10),
    ebc: str(b.ebc, 10),
    temperature: str(b.temperature, 30),
    ingredients: bi(b.ingredients, 1000),
    allergens: bi(b.allergens, 500),
    price: str(b.price, 30),
    status: BEER_STATUS.includes(b.status) ? b.status : 'soon',
    visible: on(b.visible),
    featured: on(b.featured),
    order: parseInt(b.order, 10) || 0,
  };
}

function uniqueSlug(name, exceptId) {
  const base = slugify(name) || 'biere';
  let slug = base;
  for (let i = 2; db.get().beers.some((x) => x.slug === slug && x.id !== exceptId); i++) slug = `${base}-${i}`;
  return slug;
}

router.get('/beers', (req, res) => {
  const beers = [...db.get().beers].sort((a, b) => (a.order || 0) - (b.order || 0));
  res.render('admin/beers', { beers });
});

router.get('/beers/new', (req, res) => {
  res.render('admin/beer-form', { beer: { visible: true, status: 'soon', order: db.get().beers.length + 1 }, isNew: true });
});

router.post('/beers/new', withImage, checkCsrf, (req, res) => {
  const data = beerFromBody(req.body);
  if (!data.name) {
    dropUpload(req);
    flash(req, 'error', 'Le nom de la bière est obligatoire.');
    return res.redirect(req.baseUrl + '/beers/new');
  }
  const beer = { id: db.newId(), slug: uniqueSlug(data.name), ...data, image: nextImage('', req) };
  db.update((d) => d.beers.push(beer));
  flash(req, 'success', `Bière « ${beer.name} » créée.`);
  res.redirect(req.baseUrl + '/beers');
});

router.get('/beers/:id', (req, res, next) => {
  const beer = db.get().beers.find((b) => b.id === req.params.id);
  if (!beer) return next();
  res.render('admin/beer-form', { beer, isNew: false });
});

router.post('/beers/:id', withImage, checkCsrf, (req, res, next) => {
  const beer = db.get().beers.find((b) => b.id === req.params.id);
  if (!beer) return next();
  const data = beerFromBody(req.body);
  if (!data.name) {
    dropUpload(req);
    flash(req, 'error', 'Le nom de la bière est obligatoire.');
    return res.redirect(req.baseUrl + '/beers/' + beer.id);
  }
  db.update(() => {
    Object.assign(beer, data, { slug: uniqueSlug(data.name, beer.id), image: nextImage(beer.image, req) });
  });
  flash(req, 'success', `Bière « ${beer.name} » enregistrée.`);
  res.redirect(req.baseUrl + '/beers');
});

router.post('/beers/:id/toggle', checkCsrf, (req, res) => {
  const beer = db.get().beers.find((b) => b.id === req.params.id);
  if (beer) db.update(() => { beer.visible = !beer.visible; });
  res.redirect(req.baseUrl + '/beers');
});

router.post('/beers/:id/delete', checkCsrf, (req, res) => {
  const beer = db.get().beers.find((b) => b.id === req.params.id);
  if (beer) {
    removeUpload(beer.image);
    db.update((d) => { d.beers = d.beers.filter((b) => b.id !== beer.id); });
    flash(req, 'success', `Bière « ${beer.name} » supprimée.`);
  }
  res.redirect(req.baseUrl + '/beers');
});

// ---------- Actualités ----------
function newsFromBody(b) {
  return {
    title: bi(b.title, 200),
    excerpt: bi(b.excerpt, 500),
    body: bi(b.body, 20000),
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : todayStr(),
    published: on(b.published),
  };
}

router.get('/news', (req, res) => {
  const news = [...db.get().news].sort((a, b) => b.date.localeCompare(a.date));
  res.render('admin/news', { news, today: todayStr() });
});

router.get('/news/new', (req, res) => {
  res.render('admin/news-form', { item: { date: todayStr(), published: true }, isNew: true });
});

router.post('/news/new', withImage, checkCsrf, (req, res) => {
  const data = newsFromBody(req.body);
  if (!data.title.fr) {
    dropUpload(req);
    flash(req, 'error', 'Le titre (FR) est obligatoire.');
    return res.redirect(req.baseUrl + '/news/new');
  }
  db.update((d) => d.news.push({ id: db.newId(), ...data, image: nextImage('', req) }));
  flash(req, 'success', 'Actualité créée.');
  res.redirect(req.baseUrl + '/news');
});

router.get('/news/:id', (req, res, next) => {
  const item = db.get().news.find((n) => n.id === req.params.id);
  if (!item) return next();
  res.render('admin/news-form', { item, isNew: false });
});

router.post('/news/:id', withImage, checkCsrf, (req, res, next) => {
  const item = db.get().news.find((n) => n.id === req.params.id);
  if (!item) return next();
  const data = newsFromBody(req.body);
  if (!data.title.fr) {
    dropUpload(req);
    flash(req, 'error', 'Le titre (FR) est obligatoire.');
    return res.redirect(req.baseUrl + '/news/' + item.id);
  }
  db.update(() => Object.assign(item, data, { image: nextImage(item.image, req) }));
  flash(req, 'success', 'Actualité enregistrée.');
  res.redirect(req.baseUrl + '/news');
});

router.post('/news/:id/delete', checkCsrf, (req, res) => {
  const item = db.get().news.find((n) => n.id === req.params.id);
  if (item) {
    removeUpload(item.image);
    db.update((d) => { d.news = d.news.filter((n) => n.id !== item.id); });
    flash(req, 'success', 'Actualité supprimée.');
  }
  res.redirect(req.baseUrl + '/news');
});

// ---------- Onglets supplémentaires ----------
// Adresses déjà utilisées par le site : un onglet ne peut pas les prendre.
const RESERVED_SLUGS = ['bieres', 'la-brasserie', 'le-mot-du-directeur', 'nos-engagements', 'actualites', 'contact', 'mentions-legales', 'politique-de-confidentialite', 'admin', 'lang', 'uploads', 'css', 'js', 'img'];
const TAB_MENUS = ['main', 'about'];

function tabFromBody(b) {
  return {
    title: bi(b.title, 80),
    subtitle: bi(b.subtitle, 300),
    body: bi(b.body, 20000),
    slug: slugify(b.slug || (b.title && b.title.fr)),
    link: safeLink(b.link),
    menu: TAB_MENUS.includes(b.menu) ? b.menu : 'main',
    order: parseInt(b.order, 10) || 0,
    visible: on(b.visible),
  };
}

function tabError(data, id) {
  if (!data.title.fr) return 'Le nom de l’onglet (FR) est obligatoire.';
  if (!data.slug) return 'L’adresse de la page est invalide.';
  if (RESERVED_SLUGS.includes(data.slug) || '/' + data.slug === db.adminPath()) return `L’adresse « /${data.slug} » est déjà utilisée par le site.`;
  if (db.get().tabs.some((t) => t.slug === data.slug && t.id !== id)) return `Un autre onglet utilise déjà l’adresse « /${data.slug} ».`;
  return null;
}

router.get('/tabs', (req, res) => {
  const tabs = [...db.get().tabs].sort((a, b) => (a.order || 0) - (b.order || 0));
  res.render('admin/tabs', { tabs });
});

router.get('/tabs/new', (req, res) => {
  res.render('admin/tab-form', { tab: { visible: true, menu: 'main', order: db.get().tabs.length + 1 }, isNew: true });
});

router.post('/tabs/new', withImage, checkCsrf, (req, res) => {
  const data = tabFromBody(req.body);
  const error = tabError(data, null);
  if (error) {
    dropUpload(req);
    flash(req, 'error', error);
    return res.redirect(req.baseUrl + '/tabs/new');
  }
  db.update((d) => d.tabs.push({ id: db.newId(), ...data, image: nextImage('', req) }));
  flash(req, 'success', 'Onglet créé.');
  res.redirect(req.baseUrl + '/tabs');
});

router.get('/tabs/:id', (req, res, next) => {
  const tab = db.get().tabs.find((t) => t.id === req.params.id);
  if (!tab) return next();
  res.render('admin/tab-form', { tab, isNew: false });
});

router.post('/tabs/:id', withImage, checkCsrf, (req, res, next) => {
  const tab = db.get().tabs.find((t) => t.id === req.params.id);
  if (!tab) return next();
  const data = tabFromBody(req.body);
  const error = tabError(data, tab.id);
  if (error) {
    dropUpload(req);
    flash(req, 'error', error);
    return res.redirect(req.baseUrl + '/tabs/' + tab.id);
  }
  db.update(() => Object.assign(tab, data, { image: nextImage(tab.image, req) }));
  flash(req, 'success', 'Onglet enregistré.');
  res.redirect(req.baseUrl + '/tabs');
});

router.post('/tabs/:id/delete', checkCsrf, (req, res) => {
  const tab = db.get().tabs.find((t) => t.id === req.params.id);
  if (tab) {
    removeUpload(tab.image);
    db.update((d) => { d.tabs = d.tabs.filter((t) => t.id !== tab.id); });
    flash(req, 'success', 'Onglet supprimé.');
  }
  res.redirect(req.baseUrl + '/tabs');
});

// ---------- Messages reçus ----------
router.get('/messages', (req, res) => res.render('admin/messages', { messages: db.get().messages }));

router.post('/messages/:id/read', checkCsrf, (req, res) => {
  const m = db.get().messages.find((x) => x.id === req.params.id);
  if (m) db.update(() => { m.read = !m.read; });
  res.redirect(req.baseUrl + '/messages');
});

router.post('/messages/:id/delete', checkCsrf, (req, res) => {
  db.update((d) => { d.messages = d.messages.filter((x) => x.id !== req.params.id); });
  flash(req, 'success', 'Message supprimé.');
  res.redirect(req.baseUrl + '/messages');
});

// ---------- Compte ----------
router.get('/password', (req, res) => res.render('admin/password'));

router.post('/password', checkCsrf, async (req, res, next) => {
  try {
    const current = str(req.body.current, 200);
    const pwd = typeof req.body.next === 'string' ? req.body.next : '';
    const confirm = typeof req.body.confirm === 'string' ? req.body.confirm : '';
    if (!(await bcrypt.compare(current, req.admin.passwordHash))) {
      flash(req, 'error', 'Mot de passe actuel incorrect.');
    } else if (pwd.length < 10 || pwd.length > 200) {
      flash(req, 'error', 'Le nouveau mot de passe doit contenir entre 10 et 200 caractères.');
    } else if (pwd !== confirm) {
      flash(req, 'error', 'La confirmation ne correspond pas.');
    } else if (pwd === current || pwd === 'Margouillat2026!') {
      flash(req, 'error', 'Choisissez un mot de passe différent de l’actuel et du mot de passe par défaut.');
    } else {
      const hash = await bcrypt.hash(pwd, 10);
      db.update(() => {
        req.admin.passwordHash = hash;
        req.admin.mustChangePassword = false;
      });
      flash(req, 'success', 'Mot de passe modifié.');
      return res.redirect(req.baseUrl);
    }
    res.redirect(req.baseUrl + '/password');
  } catch (err) {
    next(err);
  }
});

// Sauvegarde du contenu (sans les comptes administrateurs)
router.get('/backup', (req, res) => {
  const { admins, ...content } = db.get();
  res.attachment(`margouillat-sauvegarde-${todayStr()}.json`);
  res.json(content);
});

module.exports = router;
