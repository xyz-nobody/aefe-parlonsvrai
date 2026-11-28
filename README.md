# AEFE — Parlons Vrai

Application indépendante destinée aux familles du réseau mondial d’enseignement français à l’étranger. React et Vite compilent l’interface française. Un Worker TypeScript sert les fichiers statiques et les routes JSON. D1 conserve les données textuelles. Le domaine de production est **aefe-parlonsvrai.org**.

Le code source du site et les scripts développés pour le projet sont publiés dans ce dépôt sous licence libre [AGPLv3](LICENSE). Tous les futurs scripts et outils du projet seront également publiés en open source. Les messages de commit sont rédigés en anglais.

## Développement local

Node 22.12 minimum, Node 24 recommandé. Python 3 est nécessaire pour les imports. Les tests d’intégration utilisent Workerd et écoutent sur un port local.

```sh
npm ci
cp .dev.vars.example .dev.vars
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run db:local
python3 scripts/import-directory.py data/annuaire-2026-2027.csv
python3 scripts/import-directory.py data/annuaire-2026-2027.csv --sql /tmp/aefe-directory.sql
npx wrangler d1 execute DB --config wrangler.local.toml --local --file /tmp/aefe-directory.sql
npm run dev
```

Générez trois secrets différents avec la commande Node. Renseignez `CONTACT_KEY` (64 caractères hexadécimaux, AES-256), `PHONE_INDEX_KEY` (au moins 32 caractères, HMAC) et `BOOTSTRAP_TOKEN` (au moins 32 caractères) dans `.dev.vars`. Ouvrez `http://localhost:8787`. Turnstile peut être omis dans l’environnement local. Pour les données fictives, exécutez séparément `npx wrangler d1 execute DB --config wrangler.local.toml --local --file demo/seed.sql`. En local, l’origine configurée doit correspondre exactement à celle utilisée dans le navigateur.

### Premier administrateur

1. Démarrez le Worker avec le secret d’initialisation. Chargez la même valeur dans la variable d’environnement du terminal via votre gestionnaire de secrets ou une saisie masquée. Par exemple, en Bash, utilisez `read -rs BOOTSTRAP_TOKEN; export BOOTSTRAP_TOKEN`.
2. Exécutez `node scripts/bootstrap.mjs`, ou exécutez `node scripts/bootstrap.mjs https://aefe-parlonsvrai.org` en production. Effectuez cette opération dans un terminal privé. Enregistrez la clé TOTP dans une application d’authentification et saisissez un code actuel. Enregistrez le mot de passe généré dans votre gestionnaire.
3. Utilisez `/connexion` avec mot de passe et TOTP, puis `/administration`. Attendez le code TOTP suivant si le code actuel a été utilisé pour une autre connexion.
4. Retirez `BOOTSTRAP_TOKEN` du Worker et du terminal. D1 interdit la création répétée d’un premier administrateur même si le secret demeure. Pour une perte simultanée des facteurs administrateur, prévoyez un canal de récupération Cloudflare sous contrôle de l’éditeur avec accès D1 séparé.

Sur une machine sans Node, exécutez `python3 scripts/bootstrap-admin.py --username mon-identifiant --worker-secrets /chemin/sauvegarde-worker.txt`. Le script crée ou réutilise le fichier privé `/tmp/admin-secrets.txt` et confirme la création après saisie du code TOTP. Sans `--worker-secrets`, il demande le jeton par saisie masquée. Copiez les identifiants dans un coffre durable.

Consultez le [guide administrateur](docs/administration.md#ouvrir-ladministration) pour ouvrir le tableau de bord, créer les comptes des associations et des observateurs et gérer les publications.

### Vérification

```sh
npm run check
npm run build
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
```

## Scripts Python de l’annuaire

Exécutez les commandes depuis la racine du dépôt. Les scripts de rapprochement et de génération SQL utilisent la bibliothèque standard de Python 3. Les deux extracteurs PDF nécessitent `pdfplumber` (`python3 -m pip install pdfplumber==0.11.11` dans un environnement virtuel).

| Script | Entrées | Résultat |
| --- | --- | --- |
| [`extract-jorf.py`](scripts/extract-jorf.py) | PDF de l’arrêté d’homologation, téléchargé par le script ou fourni via `--pdf` | CSV des établissements, villes, pays, UAI et classes homologuées |
| [`match-statuses.py`](scripts/match-statuses.py) | CSV d’homologation et CSV des annexes sur les statuts de gestion | CSV rapproché et rapport JSON facultatif via `--report` |
| [`import-aefe-directory.py`](scripts/import-aefe-directory.py) | Annuaire AEFE en ligne, HTML local via `--html` ou instantané CSV via `--aefe-csv`, CSV JORF et correspondances vérifiées via `--reviewed` | Instantané AEFE, annuaire fusionné et rapport JSON des écarts |
| [`extract-eduscol.py`](scripts/extract-eduscol.py) | PDF Éduscol des spécialités de la voie générale, téléchargé par le script ou fourni via `--pdf` | CSV complémentaire des établissements et UAI de cette liste |
| [`import-directory-legal.py`](scripts/import-directory-legal.py) | CSV des références juridiques vérifiées et CSV de l’annuaire | SQL de mise à jour des références D1 |
| [`import-directory.py`](scripts/import-directory.py) | CSV final de l’annuaire | Rapport de validation et, avec `--sql`, fichier SQL à exécuter avec Wrangler |

### Préparer l’import D1

L’instantané prêt à importer se trouve dans [`data/annuaire-2026-2027.csv`](data/annuaire-2026-2027.csv). La première commande prévisualise la couverture et les conflits. La seconde écrit le SQL localement. Le SQL conserve les clés des établissements et préserve les fiches verrouillées en administration lors d’une réimportation.

```sh
python3 scripts/import-directory.py data/annuaire-2026-2027.csv
python3 scripts/import-directory.py data/annuaire-2026-2027.csv --sql /tmp/aefe-directory.sql
```

### Reconstituer l’annuaire depuis les sources

```sh
python3 scripts/extract-jorf.py /tmp/aefe-jorf.csv
python3 scripts/match-statuses.py /tmp/aefe-jorf.csv data/statuts-2026-2027.csv /tmp/aefe-homologation.csv --report /tmp/aefe-statuts.json
python3 scripts/import-aefe-directory.py \
  --jorf /tmp/aefe-homologation.csv \
  --reviewed data/aefe-rapprochements-valides.csv \
  --snapshot /tmp/aefe-instantane.csv \
  --output /tmp/aefe-annuaire.csv \
  --report /tmp/aefe-rapprochement.json
python3 scripts/import-directory.py /tmp/aefe-annuaire.csv
```

Ajoutez `--aefe-csv data/aefe-annuaire-2026-2027.csv` à la commande de rapprochement pour rejouer le traitement sur l’instantané publié. Pour extraire le jeu complémentaire Éduscol, exécutez `python3 scripts/extract-eduscol.py /tmp/aefe-eduscol.csv`. Les sources officielles et les écarts connus sont décrits dans le [rapport de couverture](docs/sources.md).

### Références juridiques par pays

L’annuaire affiche les textes officiels et les dossiers parlementaires vérifiés avant la liste des villes du pays concerné. Le [CSV des références juridiques](data/annuaire-references-juridiques.csv) conserve le pays, le titre, la portée, les liens et la date de vérification. D1 est alimentée par les migrations. Consultez la [méthode de recherche et de mise à jour](docs/sources.md#références-juridiques-par-pays).

## Production sur Cloudflare

1. Rattachez la zone `aefe-parlonsvrai.org` au compte Cloudflare. La configuration `wrangler.toml` utilise la base D1 existante `aefe-parlonsvrai` avec le binding `DB`.
2. Configurez `CONTACT_KEY`, `PHONE_INDEX_KEY` et `BOOTSTRAP_TOKEN` avec `npx wrangler secret put NOM`. Utilisez un budget CPU Workers adapté au hachage PBKDF2 des connexions.
3. Appliquez les migrations avec `npx wrangler d1 migrations apply DB --remote`. Les chiffres financiers sont intégrés aux migrations. Après prévisualisation et génération du SQL de l’annuaire comme indiqué ci-dessus, chargez-le avec `npx wrangler d1 execute DB --remote --file /tmp/aefe-directory.sql`.
4. Exécutez `npm run deploy`, puis initialisez le premier administrateur. Renseignez l’identité de l’éditeur. Les liens publics de contact et le QR code pointent vers l’invitation officielle de la communauté WhatsApp. Vérifiez la notice de confidentialité et les parcours avec l’éditeur avant d’accepter de vrais dépôts.

La vérification des mots de passe utilise PBKDF2-SHA-256 à 600 000 itérations. Si Cloudflare renvoie `1102` pendant la connexion professionnelle ou l’initialisation de l’administrateur, consultez **Workers & Pages → aefe-parlonsvrai → Metrics** pour distinguer un dépassement CPU d’un dépassement mémoire. Le forfait Workers Free limite le CPU par requête à 10 ms. En cas de dépassement CPU, utilisez Workers Paid, avec un budget par requête suffisant. Le changement de forfait conserve les comptes et mots de passe. [Limites Cloudflare Workers](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

Pour un déploiement depuis GitHub avec Workers Builds, utilisez `npm run build` comme commande de build et `npx wrangler deploy` comme commande de déploiement. Le développement utilise `wrangler.local.toml` via `npm run dev`.

Cloudflare Workers Static Assets appelle le Worker en premier. Les routes `/api/*` ont leur propre routage. Le Worker définit les métadonnées des pages et les fiches publiques à partir des seules versions publiées. Les espaces privés portent `noindex`. Le HTML initial de l’accueil contient le titre, le texte de mission et les liens principaux. Le détail des fiches s’affiche via React.

### Sauvegarde, restauration et secrets

Pour une installation vide, générez les clés de chiffrement, d’indexation et d’initialisation avec `./scripts/worker-secrets.sh generate`. Le script enregistre ces trois secrets dans un fichier privé sous `/tmp` avant de les envoyer à Cloudflare. Copiez la sauvegarde dans un coffre durable. Pour recréer un Worker, déployez-le puis restaurez les mêmes valeurs avec `./scripts/worker-secrets.sh restore /chemin/sauvegarde.txt nom-du-worker`. Sans nom en argument, ces commandes ciblent `aefe-parlonsvrai`. Les paramètres AuthAction, Turnstile et Meta se configurent séparément. Si vous restaurez les données D1, restaurez leurs clés d’origine.


- Exportez D1 dans un emplacement chiffré séparé avec `npx wrangler d1 export DB --remote --output sauvegarde.sql`. Les récits et autres données privées restent présents dans les sauvegardes. Les clés de chiffrement suivent leur propre sauvegarde, avec droits séparés.
- Pour restaurer, utilisez une base isolée, importez le SQL, vérifiez les références, supprimez les sessions et révoquez les liens avant d’exposer l’instance. Évaluez aussi Time Travel D1 avec un exercice contrôlé. Répercutez ensuite les retraits enregistrés après la sauvegarde.
- Pour changer les clés de chiffrement et HMAC, suspendez les écritures, sauvegardez la base, déchiffrez avec l’ancienne clé, rechiffrez avec la nouvelle et recalculez les index HMAC sur les numéros normalisés. Vérifiez sur une copie, basculez ensuite les deux secrets et révoquez sessions et liens. La rotation nécessite un outil de migration dédié. Les secrets Meta et Turnstile se changent indépendamment.
- La tâche quotidienne nettoie jetons, sessions, limites et réservations anciennes, et efface les coordonnées de contacts non vérifiés arrivés à l’échéance de conservation. Une commande administrative avec confirmation explicite retire les publications et les consentements, révoque les accès et efface les coordonnées et les récits d’une fiche après validation de la demande. Des références administratives et données historiques minimisées restent en base. La purge des sauvegardes suit la politique de conservation de l’éditeur.


### Recensement des associations de parents au Maroc

Dans `/administration`, ajoutez une association via **Opérations → Association**. Dans **Rattachement association – établissement**, choisissez l’association et l’établissement, puis cochez **Actif** pour rendre le rattachement sélectionnable au dépôt. La rubrique **Dossiers et files → Rattachements** affiche les liens existants par nom.

Le script Python `scripts/import-associations-maroc.py` rapproche le CSV sourcé `data/associations-maroc.csv` de l’annuaire par clé d’établissement exacte. Avec la bibliothèque standard de Python 3, il affiche la couverture, les sources et les établissements sans entrée. Il lit les sources déjà vérifiées et consignées dans le CSV. Les liens nouveaux restent inactifs jusqu’à confirmation dans l’administration. Un nouvel import conserve les rattachements et décisions existants. L’annuaire doit être importé avant ce fichier.

```bash
python3 scripts/import-associations-maroc.py --sql /tmp/aefe-associations-maroc.sql
wrangler d1 execute DB --remote --config wrangler.toml --file /tmp/aefe-associations-maroc.sql
```

Couverture initiale : 17 rapprochements proposés pour 9 des 45 établissements que l’annuaire classe sous `Maroc`. Les 36 autres restent à documenter. Les candidatures sont identifiées dans le CSV. L’école Adrien Berchet est citée par des associations tangéroises et reste hors de cet import faute d’entrée distincte dans le CSV d’annuaire. La page éditoriale `/ape` conserve ses propres contenus.

## Connexion avec WhatsApp (AuthAction)

Le mode production exige AuthAction pour déposer, soutenir et ouvrir le suivi personnel. Les représentants d’associations et les observateurs utilisent un identifiant et un mot de passe. Le compte d’administration utilise également le TOTP. Configurez la connexion WhatsApp de l’application SPA dans AuthAction. Le Worker redirige vers la connexion hébergée AuthAction et échange le code de retour avec PKCE.

| Nom du paramètre Worker | Valeur |
| --- | --- |
| `AUTHACTION_DOMAIN` | Domaine de ton tenant, au format `mon-tenant.eu.authaction.com`, sans protocole ni barre oblique |
| `AUTHACTION_CLIENT_ID` | Client ID de l’application SPA React dans AuthAction |

Dans AuthAction, activez la connexion WhatsApp pour cette application et ajoutez exactement `https://aefe-parlonsvrai.org/api/auth/whatsapp/callback` dans **Allowed Callback URLs**. Pour les essais locaux, ajoutez séparément `http://localhost:8787/api/auth/whatsapp/callback` à l’application de test et renseignez `.dev.vars`. Utilisez `npx wrangler secret put AUTHACTION_CLIENT_ID` pour configurer le Worker. Appliquez `npx wrangler d1 migrations apply DB --remote` avant de déployer. Le parcours WhatsApp fonctionne sans Turnstile.

Le Worker contrôle la signature du jeton OpenID, son émetteur, son audience, sa durée et son nonce. Le tenant de production annonce les scopes `openid` et `profile` ainsi que la revendication `username`. AuthAction documente un nom d’utilisateur égal au numéro international pour les identités WhatsApp.

Avant d’activer `AUTHACTION_WHATSAPP_ONLY=true`, vérifiez que le tenant est dédié à WhatsApp : désactivez les autres connexions, y compris sur l’application SPA, et n’y provisionnez aucun compte avec un nom d’utilisateur téléphonique par un autre canal. Sur ce tenant dédié, le Worker peut utiliser le `username` signé. Sans ce réglage, seul un numéro marqué vérifié par UserInfo est accepté. Un essai réel doit confirmer la valeur renvoyée par le tenant. La référence `WA-IDENTITY-TELEPHONE` indique que le Worker n’a pas pu établir ce numéro.

Pour un nouveau parent, WhatsApp suffit à ouvrir son espace personnel. Une doléance publique peut recevoir un soutien après confirmation du numéro WhatsApp. Le compteur distingue les parents dont le lien avec le réseau a été vérifié. Pour une fiche parent existante déjà vérifiée, ouvrez d’abord l’ancien lien personnel et terminez la connexion WhatsApp dans le même navigateur pour rattacher l’accès. Les mandats, périmètres et consentements restent gérés dans D1.

[Connexion WhatsApp hébergée](https://docs.authaction.com/whatsapp-login/) · [AuthAction PKCE](https://docs.authaction.com/authentication/02-pkce/) · [Secrets du Worker](https://developers.cloudflare.com/workers/configuration/secrets/)

## Guides

- [Administration, WhatsApp et permissions](docs/administration.md)
- [Dictionnaire des démarches et des indicateurs](docs/kpi.md)
- [Couverture de l’annuaire et sources éditoriales](docs/sources.md)
- [Documentation Cloudflare Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Documentation D1](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- [Migrations D1](https://developers.cloudflare.com/d1/reference/migrations/)
- [Validation serveur Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
