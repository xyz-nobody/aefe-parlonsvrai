# AEFE — Parlons Vrai

Application indépendante destinée aux familles du réseau mondial d’enseignement français à l’étranger. React et Vite compilent l’interface française. Un Worker TypeScript sert les fichiers statiques et les routes JSON. D1 conserve les données textuelles. Le domaine de production est **aefe-parlonsvrai.org**.

## Développement local

Node 22.12 minimum, Node 24 recommandé. Python 3 est nécessaire pour les imports. Les tests d’intégration utilisent Workerd et écoutent sur un port local.

```sh
npm ci
cp .dev.vars.example .dev.vars
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run db:local
python3 scripts/import-directory.py data/homologation-2026-2027.csv
python3 scripts/import-directory.py data/homologation-2026-2027.csv --sql /tmp/aefe-directory.sql
npx wrangler d1 execute DB --local --file /tmp/aefe-directory.sql
npm run dev
```

Générez trois secrets différents avec la commande Node. Renseignez `CONTACT_KEY` (64 caractères hexadécimaux, AES-256), `PHONE_INDEX_KEY` (au moins 32 caractères, HMAC) et `BOOTSTRAP_TOKEN` (au moins 32 caractères) dans `.dev.vars`. Ouvrez `http://localhost:8787`. Turnstile peut être omis dans l’environnement local. Pour les données fictives, exécutez séparément `npx wrangler d1 execute DB --local --file demo/seed.sql`. En local, l’origine configurée doit correspondre exactement à celle utilisée dans le navigateur.

### Premier administrateur

1. Démarrez le Worker avec le secret d’initialisation. Chargez la même valeur dans la variable d’environnement du terminal via votre gestionnaire de secrets ou une saisie masquée. Par exemple, en Bash, utilisez `read -rs BOOTSTRAP_TOKEN; export BOOTSTRAP_TOKEN`.
2. Exécutez `node scripts/bootstrap.mjs`, ou passez l’origine HTTPS de préproduction/production. Effectuez cette opération dans un terminal privé. Enregistrez la clé TOTP dans une application d’authentification et saisissez un code actuel. Enregistrez le mot de passe généré dans votre gestionnaire.
3. Utilisez `/connexion` avec mot de passe et TOTP, puis `/administration`. Attendez le code TOTP suivant si le code actuel a été utilisé pour une autre connexion.
4. Retirez `BOOTSTRAP_TOKEN` du Worker et du terminal. D1 interdit la création répétée d’un premier administrateur même si le secret demeure. Pour une perte simultanée des facteurs administrateur, prévoyez un canal de récupération Cloudflare sous contrôle de l’éditeur avec accès D1 séparé.

### Vérification

```sh
npm run check
npm run build
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
```

## Préproduction et production sur Cloudflare

1. Rattachez la zone DNS au compte Cloudflare. Créez deux D1 distinctes via `npx wrangler d1 create aefe-parlonsvrai-staging` et `npx wrangler d1 create aefe-parlonsvrai`. Remplacez les UUID d’exemple dans `wrangler.toml`. Le sous-domaine de préproduction proposé est `preprod.aefe-parlonsvrai.org`.
2. Configurez des clés de chiffrement, d’index et d’initialisation séparées via `npx wrangler secret put NOM --env staging` puis pour `production`. Ajoutez les clés Turnstile des widgets associés à chaque nom d’hôte. Le site vérifie côté Worker le jeton et son nom d’hôte.
3. Appliquez les migrations via `npx wrangler d1 migrations apply DB --remote --env staging` et vérifiez les parcours en préproduction avec des données de test. Les sept lignes financières vérifiées sont intégrées à une migration. L’annuaire se charge séparément après prévisualisation.
4. Exécutez `npm run build` et `npx wrangler deploy --env staging`. Vérifiez réception des cookies HTTPS, anti-robot, lien en conversation privée et publication. Utilisez un plan Workers et un budget CPU adaptés au hachage PBKDF2 de connexion, puis confirmez les temps d’exécution en préproduction.
5. Appliquez les migrations D1 sur `production`, chargez l’annuaire validé par `npx wrangler d1 execute DB --remote --env production --file /tmp/aefe-directory.sql`, puis utilisez `npm run deploy`. Dans l’administration, renseignez l’identité et le contact de l’éditeur, le numéro WhatsApp et l’URL d’invitation. Vérifiez les mentions légales et la notice de confidentialité avec l’éditeur avant d’accepter de vrais dépôts.

Cloudflare Workers Static Assets appelle le Worker en premier. Les routes `/api/*` ont leur propre routage. Le Worker définit les métadonnées des pages et les fiches publiques à partir des seules versions publiées. Les espaces privés portent `noindex`. Le HTML initial de l’accueil contient le titre, le texte de mission et les liens principaux. Le détail des fiches s’affiche via React.

### Sauvegarde, restauration et secrets

- Exportez D1 dans un emplacement chiffré séparé avec `npx wrangler d1 export DB --remote --env staging --output sauvegarde.sql` (adaptez l’environnement). Les récits et autres données privées restent présents dans les sauvegardes. Les clés de chiffrement suivent leur propre sauvegarde, avec droits séparés.
- Pour restaurer, utilisez une base isolée, importez le SQL, vérifiez les références, supprimez les sessions et révoquez les liens avant d’exposer l’instance. Évaluez aussi Time Travel D1 avec un exercice contrôlé. Répercutez ensuite les retraits enregistrés après la sauvegarde.
- Pour changer les clés de chiffrement et HMAC, suspendez les écritures, sauvegardez la base, déchiffrez avec l’ancienne clé, rechiffrez avec la nouvelle et recalculez les index HMAC sur les numéros normalisés. Vérifiez sur une copie, basculez ensuite les deux secrets et révoquez sessions et liens. La rotation nécessite un outil de migration dédié. Les secrets Meta et Turnstile se changent indépendamment.
- La tâche quotidienne nettoie jetons, sessions, limites et réservations anciennes, et efface les coordonnées de contacts non vérifiés arrivés à l’échéance de conservation. Une commande administrative avec confirmation explicite retire les publications et les consentements, révoque les accès et efface les coordonnées et les récits d’une fiche après validation de la demande. Des références administratives et données historiques minimisées restent en base. La purge des sauvegardes suit la politique de conservation de l’éditeur.

## Guides

- [Administration, WhatsApp et permissions](docs/administration.md)
- [Dictionnaire des démarches et des indicateurs](docs/kpi.md)
- [Couverture de l’annuaire et sources éditoriales](docs/sources.md)
- [Documentation Cloudflare Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Documentation D1](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- [Migrations D1](https://developers.cloudflare.com/d1/reference/migrations/)
- [Validation serveur Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
