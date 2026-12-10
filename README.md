# Brasserie Margouillat — site web

Site vitrine de la Brasserie Margouillat (bière **Bindelle**), avec un espace administrateur pour modifier le contenu au quotidien, sans toucher au code.

- **Stack** : Node.js (≥ 18), Express, EJS, rendu côté serveur
- **Données** : un fichier JSON (`data/db.json`), pas de base de données à installer
- **Langues** : français et anglais (sélecteur FR · EN)
- **Responsive** : menu plein écran sur mobile

## Démarrage

```bash
npm install
npm start
```

- Site : http://localhost:3000
- Administration : adresse secrète affichée dans la console au démarrage (par ex. http://localhost:3000/gestion-3f9a…). `/admin` n'existe pas : l'adresse est créée au hasard au premier lancement et enregistrée dans `data/.admin-path`, ou choisie avec la variable `ADMIN_PATH`.

Au premier lancement, le dossier `data/` est créé avec le contenu repris des étiquettes et des logos.

**Identifiants par défaut** : `admin` / `Margouillat2026!`. À la première connexion, l'administration exige de choisir un nouveau mot de passe avant de donner accès au reste.

## Pages publiques

| URL | Contenu |
|---|---|
| `/` | Accueil : bannière, bières mises en avant, brasserie, engagement Green-Forever, actualités |
| `/bieres`, `/bieres/:slug` | Catalogue et fiche technique (degré, volume, IBU, EBC, service, ingrédients, allergènes) |
| `/la-brasserie` | Histoire de la brasserie |
| `/nos-engagements` | Programme Green-Forever (3 % du chiffre d'affaires) |
| `/actualites` | Actualités |
| `/contact` | Coordonnées et formulaire de contact (les messages arrivent dans l'admin) |
| `/mentions-legales` | Mentions légales complètes (éditeur, hébergeur, propriété intellectuelle, RGPD, cookies, loi Évin), générées depuis Réglages → Mentions légales ; consultables sans passer la vérification d'âge |
| `/politique-de-confidentialite` | Politique de confidentialité RGPD : responsable du traitement, finalités et bases légales, durées de conservation, destinataires, transferts hors UE, sécurité, cookies (ancre `#cookies`), droits et réclamation CNIL ; consultable sans vérification d'âge. Mettre à jour `PRIVACY_UPDATED` dans `src/routes/public.js` à chaque modification |

RGPD : le formulaire de contact affiche une information sur l'usage des données, et les messages de plus de 3 ans sont supprimés automatiquement (au démarrage puis chaque jour). Aucun bandeau cookies n'est nécessaire : le site n'utilise que des cookies exemptés de consentement.

Fonctions prévues pour un site d'alcool en France : contrôle de l'âge légal à l'entrée par saisie de la date de naissance, vérifiée par le serveur et jamais enregistrée (désactivable), message sanitaire « L'abus d'alcool… » et pictogrammes (grossesse, -18 ans, conduite) sur toutes les pages.

## Administration

| Rubrique | Ce que l'on peut faire |
|---|---|
| **Tableau de bord** | Modifier le **message du jour** (bandeau en haut du site), voir les statistiques et les derniers messages |
| **Page d'accueil** | Surtitre, titre, texte, bouton, visuel |
| **Bières** | Ajouter, modifier, masquer ou supprimer une bière ; photo ; disponibilité (disponible, bientôt, rupture) ; mise en avant ; ordre d'affichage |
| **Actualités** | Créer, modifier ou supprimer ; brouillon ; **publication programmée** (une date future fait apparaître l'article automatiquement ce jour-là) |
| **Pages** | La Brasserie, Nos Engagements, Mentions légales |
| **Messages** | Messages reçus via le formulaire : répondre par e-mail, marquer lu/non lu, supprimer |
| **Réglages** | Coordonnées, horaires, réseaux sociaux, rubriques visibles, contrôle de l'âge |
| **Sauvegarde** | Télécharger tout le contenu au format JSON |

Chaque texte se saisit en **FR** et en **EN**. Si l'anglais est laissé vide, le français s'affiche à la place.

## Sécurité

- Mots de passe hachés (bcrypt), session régénérée à la connexion
- Blocage de 15 minutes après 5 échecs de connexion
- Jeton CSRF sur tous les formulaires
- Formulaire de contact : champ piège anti-robot et limite de 5 messages par heure et par IP
- Mot de passe par défaut à changer obligatoirement ; temps de réponse identique que l'identifiant existe ou non
- Envois d'images limités à JPG, PNG, WEBP et GIF, 5 Mo maximum, avec des noms de fichiers aléatoires ; le contenu réel du fichier est vérifié, et les fichiers envoyés ne peuvent jamais s'exécuter comme une page
- Les textes sont échappés à l'affichage ; les liens saisis doivent commencer par `/` ou `http(s)://` (les redirections vers un autre site sont bloquées)
- En-têtes de sécurité : Content-Security-Policy (aucun script extérieur ou intégré), Permissions-Policy, anti-iframe, HSTS derrière HTTPS

## Robustesse

- Les URL du CSS et du JavaScript contiennent une version : après une mise à jour, les visiteurs reçoivent toujours le nouveau style
- Si `data/db.json` est abîmé, le site repart automatiquement de la copie `db.json.bak` (le fichier abîmé est conservé à côté)
- Mémoire maîtrisée : sessions expirées, compteurs anti-spam et tentatives de connexion purgés régulièrement ; boîte de messages limitée aux 2 000 derniers
- Requêtes mal formées ou trop lourdes refusées proprement (400/413), délais de connexion bornés
- En production, lancez le site avec un gestionnaire de processus qui le relance automatiquement, par exemple : `pm2 start server.js --name margouillat`

## Mise en production

Le guide pas à pas (Render ou VPS, nom de domaine, HTTPS, sauvegardes, mises à jour) est dans [DEPLOIEMENT.md](DEPLOIEMENT.md).

Variables d'environnement :

| Variable | Rôle |
|---|---|
| `PORT` | Port d'écoute (3000 par défaut) |
| `DATA_DIR` | Dossier des données et des images envoyées (`./data` par défaut). **À sauvegarder.** |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Identifiants créés au premier lancement uniquement |
| `SESSION_SECRET` | Secret des sessions (généré automatiquement sinon) |
| `ADMIN_PATH` | Adresse secrète de l'administration, ex. `espace-brasseur-7k2p` (8 à 64 caractères : lettres, chiffres, tirets). Générée au hasard sinon. |
| `COOKIE_SECURE=1` | À activer derrière HTTPS |
| `TRUST_PROXY=1` | À activer derrière un proxy (Nginx, hébergeur PaaS) |

N'importe quel hébergeur Node.js avec un **disque persistant** convient : VPS avec PM2, Render, Railway, Fly.io, etc. Pensez à compléter les **mentions légales** (SIRET, hébergeur, directeur de la publication) dans Réglages → Mentions légales : le tableau de bord signale tant qu'il manque une information.

## Structure

```
server.js              point d'entrée
src/db.js              stockage JSON (écriture atomique + copie .bak)
src/seed.js            contenu initial
src/i18n.js            textes fixes FR/EN
src/content.js         requêtes partagées (bières visibles, actualités publiées)
src/middleware.js      langue, CSRF, authentification
src/routes/public.js   site public
src/routes/admin.js    administration
views/public/          gabarits du site
views/admin/           gabarits de l'administration
public/                CSS, JS, logos
```
