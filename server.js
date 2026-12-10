const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const db = require('./src/db');
const { locals } = require('./src/middleware');

// Une erreur imprévue ne doit jamais passer inaperçue. Après une exception non interceptée,
// l'état du processus n'est plus fiable : on journalise puis on quitte, et le gestionnaire
// de processus (PM2, hébergeur…) relance l'application.
process.on('unhandledRejection', (err) => console.error('Promesse rejetée non gérée :', err));
process.on('uncaughtException', (err) => {
  console.error('Erreur fatale :', err);
  process.exit(1);
});

db.load();
// Durée de conservation des messages : purge au démarrage puis une fois par jour
db.purgeOldMessages();
setInterval(() => db.purgeOldMessages(), 24 * 3600 * 1000).unref();

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
// Adresse secrète de l'administration : /admin n'existe pas (page 404 comme n'importe quelle adresse inconnue)
const ADMIN_PATH = db.adminPath();

app.set('view engine', 'ejs');
app.locals.adminBase = ADMIN_PATH;
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);

// Version des fichiers CSS/JS : leur URL change à chaque modification,
// ce qui oblige le navigateur à recharger la nouvelle version malgré le cache.
const assetVersions = {};
app.locals.asset = (url) => {
  if (!assetVersions[url]) {
    try {
      const content = fs.readFileSync(path.join(PUBLIC_DIR, url));
      assetVersions[url] = crypto.createHash('md5').update(content).digest('hex').slice(0, 10);
    } catch {
      return url;
    }
  }
  return `${url}?v=${assetVersions[url]}`;
};

// En-têtes de sécurité
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.set('Content-Security-Policy', CSP);
  if (process.env.COOKIE_SECURE === '1') res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.use(express.static(PUBLIC_DIR, { maxAge: '7d' }));
// Les fichiers envoyés ne peuvent jamais s'exécuter comme une page
app.use('/uploads', (req, res, next) => {
  res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
  next();
}, express.static(db.UPLOAD_DIR, { maxAge: '7d', dotfiles: 'deny' }));
app.use(express.urlencoded({ extended: true, limit: '1mb', parameterLimit: 500 }));

// Sessions en mémoire, purgées régulièrement pour que la mémoire ne grossisse pas indéfiniment
const sessionStore = new session.MemoryStore();
setInterval(() => sessionStore.all(() => {}), 15 * 60 * 1000).unref();

app.use(session({
  name: 'mg.sid',
  secret: db.sessionSecret(),
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === '1',
    maxAge: 8 * 60 * 60 * 1000,
  },
}));
app.use(locals);

app.use(ADMIN_PATH, require('./src/routes/admin'));
app.use('/', require('./src/routes/public'));

app.use((req, res) => res.status(404).render('public/404', { title: '404' }));
app.use((err, req, res, next) => {
  // Requête mal formée (corps trop gros, URL invalide…) : erreur du client, pas du serveur
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  if (res.headersSent) return next(err);
  res.status(status).type('text/plain').send(status >= 500 ? 'Erreur serveur' : 'Requête invalide');
});

const server = app.listen(PORT, () => {
  console.log(`Brasserie Margouillat : http://localhost:${PORT}`);
  console.log(`Administration      : http://localhost:${PORT}${ADMIN_PATH}`);
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Le port ${PORT} est déjà utilisé : le site tourne sans doute déjà. Arrêtez-le ou choisissez un autre port (PORT=3001).`);
  } else {
    console.error('Impossible de démarrer le serveur :', err);
  }
  process.exit(1);
});
// Délais de connexion : une connexion lente ou abandonnée ne bloque pas le serveur
server.requestTimeout = 60 * 1000;
server.headersTimeout = 20 * 1000;
