# AEFE — Parlons Vrai

Application indépendante destinée aux familles du réseau mondial d’enseignement français à l’étranger. React et Vite compilent l’interface française. Un Worker TypeScript sert les fichiers statiques et les routes JSON. D1 conserve les données textuelles. Le domaine de production est **aefe-parlonsvrai.org**.

Le code source du site est sous licence [AGPLv3](LICENSE). Nous publierons en open source tous les outils que nous développerons dans le cadre de ce projet.

## Développement local

Node 22.12 minimum, Node 24 recommandé. Python 3 est nécessaire pour les imports. Les tests d’intégration utilisent Workerd et écoutent sur un port local.

```sh
npm ci
cp .dev.vars.example .dev.vars
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run db:local
python3 scripts/import-directory.py data/homologation-2026-2027.csv
python3 scripts/import-directory.py data/homologation-2026-2027.csv --sql /tmp/aefe-directory.sql
npx wrangler d1 execute DB --config wrangler.local.toml --local --file /tmp/aefe-directory.sql
npm run dev
```

Générez trois secrets différents avec la commande Node. Renseignez `CONTACT_KEY` (64 caractères hexadécimaux, AES-256), `PHONE_INDEX_KEY` (au moins 32 caractères, HMAC) et `BOOTSTRAP_TOKEN` (au moins 32 caractères) dans `.dev.vars`. Ouvrez `http://localhost:8787`. Turnstile peut être omis dans l’environnement local. Pour les données fictives, exécutez séparément `npx wrangler d1 execute DB --config wrangler.local.toml --local --file demo/seed.sql`. En local, l’origine configurée doit correspondre exactement à celle utilisée dans le navigateur.

### Premier administrateur

1. Démarrez le Worker avec le secret d’initialisation. Chargez la même valeur dans la variable d’environnement du terminal via votre gestionnaire de secrets ou une saisie masquée. Par exemple, en Bash, utilisez `read -rs BOOTSTRAP_TOKEN; export BOOTSTRAP_TOKEN`.
2. Exécutez `node scripts/bootstrap.mjs`, ou exécutez `node scripts/bootstrap.mjs https://aefe-parlonsvrai.org` en production. Effectuez cette opération dans un terminal privé. Enregistrez la clé TOTP dans une application d’authentification et saisissez un code actuel. Enregistrez le mot de passe généré dans votre gestionnaire.
3. Utilisez `/connexion` avec mot de passe et TOTP, puis `/administration`. Attendez le code TOTP suivant si le code actuel a été utilisé pour une autre connexion.
4. Retirez `BOOTSTRAP_TOKEN` du Worker et du terminal. D1 interdit la création répétée d’un premier administrateur même si le secret demeure. Pour une perte simultanée des facteurs administrateur, prévoyez un canal de récupération Cloudflare sous contrôle de l’éditeur avec accès D1 séparé.

### Vérification

```sh
npm run check
npm run build
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
```

## Production sur Cloudflare

1. Rattachez la zone `aefe-parlonsvrai.org` au compte Cloudflare. La configuration `wrangler.toml` utilise la base D1 existante `aefe-parlonsvrai` avec le binding `DB`.
2. Configurez `CONTACT_KEY`, `PHONE_INDEX_KEY`, `BOOTSTRAP_TOKEN`, `TURNSTILE_SITE_KEY` et `TURNSTILE_SECRET` avec `npx wrangler secret put NOM`. Associez le widget Turnstile à `aefe-parlonsvrai.org`. Utilisez un budget CPU Workers adapté au hachage PBKDF2 des connexions.
3. Appliquez les migrations avec `npx wrangler d1 migrations apply DB --remote`. Les chiffres financiers sont intégrés aux migrations. Après prévisualisation et génération du SQL de l’annuaire comme indiqué ci-dessus, chargez-le avec `npx wrangler d1 execute DB --remote --file /tmp/aefe-directory.sql`.
4. Exécutez `npm run deploy`, puis initialisez le premier administrateur. Renseignez l’identité de l’éditeur. Les liens publics de contact et le QR code pointent vers l’invitation officielle de la communauté WhatsApp. Vérifiez la notice de confidentialité et les parcours avec l’éditeur avant d’accepter de vrais dépôts.

Pour un déploiement depuis GitHub avec Workers Builds, utilisez `npm run build` comme commande de build et `npx wrangler deploy` comme commande de déploiement. Le développement utilise `wrangler.local.toml` via `npm run dev`.

Cloudflare Workers Static Assets appelle le Worker en premier. Les routes `/api/*` ont leur propre routage. Le Worker définit les métadonnées des pages et les fiches publiques à partir des seules versions publiées. Les espaces privés portent `noindex`. Le HTML initial de l’accueil contient le titre, le texte de mission et les liens principaux. Le détail des fiches s’affiche via React.

### Sauvegarde, restauration et secrets

- Exportez D1 dans un emplacement chiffré séparé avec `npx wrangler d1 export DB --remote --output sauvegarde.sql`. Les récits et autres données privées restent présents dans les sauvegardes. Les clés de chiffrement suivent leur propre sauvegarde, avec droits séparés.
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
