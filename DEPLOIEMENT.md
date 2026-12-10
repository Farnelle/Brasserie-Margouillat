# Mettre le site en ligne

Ce guide explique comment rendre public le site de la Brasserie Margouillat. Deux solutions sont décrites :

- **Option A — Render** : la plus simple, aucun serveur à administrer (environ 7 $/mois + disque).
- **Option B — VPS** : la plus économique (quelques euros par mois), mais plus technique.

> **À savoir avant de choisir.** Le site enregistre son contenu dans `data/db.json` et les images envoyées dans `data/uploads/`. L'hébergeur doit donc offrir un **disque persistant** : sans lui, tout le contenu saisi dans l'administration serait effacé à chaque redémarrage. Le site doit aussi tourner en **une seule instance** (pas de mise à l'échelle automatique sur plusieurs serveurs).

---

## 1. Préparer le code

1. Enregistrer le code dans Git puis l'envoyer sur GitHub, dans un dépôt **privé** :

   ```bash
   git add .
   git commit -m "Site Brasserie Margouillat"
   git remote add origin https://github.com/<compte>/brasserie-margouillat.git
   git push -u origin main
   ```

2. Le dossier `data/` n'est **pas** envoyé sur GitHub (il est exclu par `.gitignore`), et c'est voulu : il contient le mot de passe administrateur chiffré, la clé des sessions et les messages reçus. En ligne, le site démarre avec le contenu par défaut. Pour reprendre le contenu déjà saisi en local, voir l'étape « Reprendre le contenu local » de chaque option.

### Variables d'environnement

| Variable | Valeur en production | Rôle |
|---|---|---|
| `PORT` | fournie par l'hébergeur, ou `3000` | Port d'écoute |
| `DATA_DIR` | dossier du disque persistant | Contenu et images envoyées. **À sauvegarder.** |
| `COOKIE_SECURE` | `1` | Cookies envoyés uniquement en HTTPS |
| `TRUST_PROXY` | `1` | Le site est derrière un proxy (Render, Nginx) |
| `ADMIN_USER` | facultatif (`admin` par défaut) | Identifiant créé au **premier** démarrage |
| `ADMIN_PASSWORD` | un mot de passe solide | Mot de passe créé au **premier** démarrage. Sans lui, le mot de passe par défaut `Margouillat2026!` est utilisé et devra être changé à la première connexion. |
| `SESSION_SECRET` | facultatif | Généré automatiquement dans `DATA_DIR` sinon |
| `ADMIN_PATH` | recommandé, ex. `espace-brasseur-7k2p` | Adresse secrète de l'administration (8 à 64 caractères : lettres, chiffres, tirets). `/admin` n'existe pas. Sans cette variable, une adresse aléatoire est créée au premier démarrage, enregistrée dans `DATA_DIR/.admin-path` et affichée dans le journal. **Ne la communiquez qu'aux personnes qui gèrent le site.** |

---

## 2. Option A — Render

1. Créer un compte sur [render.com](https://render.com), puis **New → Web Service** et connecter le dépôt GitHub.
2. Réglages du service :
   - **Region** : Frankfurt (au plus près de la France)
   - **Runtime** : Node
   - **Build command** : `npm ci`
   - **Start command** : `npm start`
   - **Instance type** : une offre payante (le disque persistant n'existe pas en gratuit ; vérifier les tarifs actuels)
3. **Disks → Add disk** : point de montage `/var/data`, taille 1 Go.
4. **Environment** : ajouter les variables

   ```
   DATA_DIR=/var/data
   COOKIE_SECURE=1
   TRUST_PROXY=1
   ADMIN_PASSWORD=<un mot de passe solide>
   ADMIN_PATH=<adresse secrète de l'administration>
   ```

   (`PORT` est fourni automatiquement par Render.)
5. Lancer le déploiement. Le site est disponible sur une adresse en `https://….onrender.com`.
6. **Nom de domaine** : **Settings → Custom Domains**, ajouter `brasserie-margouillat.fr` et `www.brasserie-margouillat.fr`, puis créer chez le registraire les enregistrements DNS indiqués par Render. Le HTTPS est automatique.

**Mises à jour** : chaque `git push` sur `main` redéploie le site automatiquement. Le contenu du disque est conservé.

**Reprendre le contenu local** : ouvrir l'onglet **Shell** du service et y recréer les fichiers, ou repartir du contenu par défaut et le ressaisir dans l'administration (le plus simple si peu de contenu a été saisi).

---

## 3. Option B — VPS (Ubuntu)

Un petit serveur (1 Go de RAM suffit) chez OVH, Hetzner, Scaleway… Les commandes ci-dessous se lancent en SSH sur le serveur.

### 3.1 Installer les outils

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx git
sudo npm install -g pm2

# Pare-feu : seulement SSH, HTTP et HTTPS
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

### 3.2 Installer le site

Le site tourne sous un utilisateur dédié, jamais en `root` :

```bash
sudo adduser --disabled-password --gecos "" margouillat
sudo mkdir -p /var/www/margouillat && sudo chown margouillat: /var/www/margouillat
sudo -iu margouillat

git clone https://github.com/<compte>/brasserie-margouillat.git /var/www/margouillat
cd /var/www/margouillat
npm ci --omit=dev
```

**Reprendre le contenu local** (facultatif), depuis votre PC :

```bash
scp -r data/ <utilisateur>@<ip-du-serveur>:/tmp/data
# puis sur le serveur :
sudo mv /tmp/data /var/www/margouillat/data && sudo chown -R margouillat: /var/www/margouillat/data
```

### 3.3 Lancer le site avec PM2

PM2 relance le site s'il s'arrête et au redémarrage du serveur. Créer `/var/www/margouillat/ecosystem.config.js` :

```js
module.exports = {
  apps: [{
    name: 'margouillat',
    script: 'server.js',
    instances: 1,            // une seule instance (sessions en mémoire, données dans un fichier)
    max_memory_restart: '300M',
    env: {
      NODE_ENV: 'production',
      PORT: 3000,
      COOKIE_SECURE: 1,
      TRUST_PROXY: 1,
      ADMIN_PASSWORD: '<un mot de passe solide>',
      ADMIN_PATH: '<adresse secrète de l\'administration>',
    },
  }],
};
```

```bash
pm2 start ecosystem.config.js
pm2 save
pm2 startup        # affiche une commande « sudo … » : la copier-coller et l'exécuter
```

### 3.4 Nginx et HTTPS

Créer `/etc/nginx/sites-available/margouillat` :

```nginx
server {
    listen 80;
    server_name brasserie-margouillat.fr www.brasserie-margouillat.fr;

    # Images envoyées depuis l'administration : 5 Mo maximum
    client_max_body_size 6m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/margouillat /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

# Certificat HTTPS gratuit (Let's Encrypt), renouvelé automatiquement
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d brasserie-margouillat.fr -d www.brasserie-margouillat.fr
```

**Nom de domaine** : chez le registraire (OVH, Gandi…), créer deux enregistrements DNS de type **A**, `@` et `www`, pointant vers l'adresse IP du serveur. Lancer `certbot` une fois que le domaine répond.

### 3.5 Sauvegarde automatique

Copie quotidienne du dossier `data/` à 3 h du matin, conservée 30 jours :

```bash
sudo mkdir -p /var/backups/margouillat
sudo crontab -e
```

Ajouter la ligne :

```
0 3 * * * tar czf /var/backups/margouillat/data-$(date +\%F).tar.gz -C /var/www/margouillat data && find /var/backups/margouillat -name 'data-*' -mtime +30 -delete
```

Pensez aussi à copier régulièrement ces sauvegardes **hors du serveur** (sur votre PC ou un stockage en ligne).

### 3.6 Mettre à jour le site

```bash
sudo -iu margouillat
cd /var/www/margouillat
git pull
npm ci --omit=dev
pm2 restart margouillat
```

Le contenu (`data/`) n'est jamais touché par une mise à jour.

### 3.7 En cas de problème

| Commande | Utilité |
|---|---|
| `pm2 status` | Le site tourne-t-il ? |
| `pm2 logs margouillat` | Journal du site (erreurs) |
| `sudo tail -f /var/log/nginx/error.log` | Erreurs Nginx (502 = le site ne répond pas) |
| `curl -I http://127.0.0.1:3000` | Le site répond-il en direct, sans Nginx ? |

Si `data/db.json` est abîmé, le site repart automatiquement de la copie `data/db.json.bak` et conserve le fichier abîmé à côté.

---

## 4. Une fois le site en ligne

- [ ] Se connecter à l'administration, `https://<domaine>/<ADMIN_PATH>` (adresse affichée dans le journal au démarrage si elle a été générée), et, si demandé, remplacer le mot de passe par défaut. Ajoutez cette adresse aux favoris.
- [ ] **Réglages → Mentions légales** : raison sociale, forme juridique, SIRET, directeur de la publication et **coordonnées réelles de l'hébergeur** (Render ou celui du VPS)
- [ ] **Réglages → Coordonnées** : renseigner l'e-mail de contact (obligatoire pour les demandes liées aux données personnelles)
- [ ] Le tableau de bord n'affiche plus l'alerte « Mentions légales incomplètes »
- [ ] Tester la vérification d'âge dans une fenêtre de navigation privée
- [ ] Envoyer un message via le formulaire de contact et vérifier qu'il arrive dans **Messages**
- [ ] Envoyer une image dans l'administration (vérifie la limite de taille de Nginx)
- [ ] Télécharger une première sauvegarde : bouton **💾 Télécharger une sauvegarde** du tableau de bord
