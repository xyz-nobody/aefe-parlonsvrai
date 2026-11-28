# Administration et permissions

## Ouvrir l’administration

1. Si aucun administrateur n’existe, suivez [Premier administrateur](../README.md#premier-administrateur). Le script initialise un identifiant, un mot de passe et un code à usage unique via une application TOTP.
2. Ouvrez `/connexion` et dépliez **Connexion administrateur**. Saisissez l’identifiant, le mot de passe et le code TOTP en cours.
3. Après connexion, vous arrivez dans `/administration`. Le lien **Gérer mon compte** donne accès au changement de mot de passe.

## Créer un accès professionnel

Dans **Opérations → Créer un compte individuel**, choisissez **Représentant d’association** ou **Observateur** et conservez l’identifiant du compte affiché après création.

- **Représentant d’association**. Créez ou sélectionnez l’association, activez son **Rattachement association – établissement**, puis choisissez l’établissement ou le pays dans **Créer un compte individuel**. Pour ajouter des droits ultérieurement, utilisez **Mandat d’association**. Répétez le mandat pour chaque établissement concerné. **Mandat d’association par pays** ouvre aussi la lecture et la participation aux vérifications dans le pays indiqué, selon les accords des parents. Il n’accorde pas les droits de publication ou de position d’un mandat d’établissement.
- **Observateur**. Utilisez **Habilitation observateur** pour consigner la vérification et préciser la catégorie, les périmètres et l’échéance éventuelle. Saisissez un périmètre par ligne, par exemple `country:Maroc` ou `school:<identifiant de l’établissement>`.
- **Connexion du titulaire**. Transmettez-lui son identifiant et son mot de passe temporaire en privé. Il utilise le formulaire **Associations et observateurs** sur `/connexion` et renouvelle son mot de passe avant d’ouvrir `/espace`. Pour un compte auparavant connecté par WhatsApp, utilisez **Compte, suspension et récupération** pour générer un mot de passe temporaire.

Pour un parent, le dépôt et le suivi passent par la connexion WhatsApp de la plateforme. L’équipe vérifie ensuite la qualité et le lien déclarés.

## Mettre une doléance en ligne

Dans **Administration → Doléances**, ouvrez la demande et consultez les coordonnées privées et le dossier original. Choisissez une méthode de vérification parmi **Appel**, **Écrit sur WhatsApp**, **Adhérent d’une APE** ou **Connu par une APE**. Si le parent l’a autorisé, ouvrez l’accès au texte original pour qu’une APE habilitée puisse contribuer à la vérification. Elle transmet son constat depuis **Doléances → Doléances à vérifier**. L’administration conserve la décision de recevabilité.

Dans **Suivi interne**, changez l’étape et ajoutez les actions datées. Les APE et observateurs ont un onglet du même nom qui affiche l’état et les actions validées des dossiers dont ils peuvent lire le récit partagé, même sans publication publique. Le parent retrouve aussi ces actions dans son suivi.

Lors du dépôt, le parent est informé que confirmer l’envoi donnera aux destinataires privés cochés accès à son prénom, son nom et son numéro WhatsApp. Ces accès peuvent être ajustés séparément dans son suivi. Pour une nouvelle version publique, seul le prénom approuvé par l’auteur peut être affiché. Les champs sur l’enfant et les compléments restent dans le dossier privé de l’auteur et de l’administration. Le public reçoit la version expurgée et aucun champ de contact.

Le partage privé reprend mot pour mot le sujet, le récit et la demande de l’auteur. L’auteur autorise cette lecture depuis le dépôt ou son suivi. L’administration contrôle le texte avant d’ouvrir l’accès. Si le texte comporte des données inutiles, laissez le partage fermé et demandez à l’auteur de déposer un texte corrigé. Les anciennes versions de partage rédigées par l’équipe ne sont plus diffusées. Le parent peut autoriser le partage de son texte depuis son suivi.

Pour effacer une seule doléance, ouvrez **Effacer cette doléance** puis saisissez `EFFACER`. La même opération est proposée à l’auteur dans son suivi. Elle retire le dossier, ses versions, ses soutiens et sa chronologie. Les démarches liées sont détachées et conservées. Les sauvegardes suivent leur politique de conservation.

Si le parent autorise la publication lors du dépôt, le texte exact confirmé à l’envoi devient la version à valider. Après vérification du dossier et contrôle du texte, l’administration peut publier cette version. Le suivi parent affiche son état. Les versions anciennes non approuvées restent privées. Si le parent a aussi autorisé le partage avec l’association, un représentant muni d’un mandat actif pour cet établissement peut relire la version dans **Versions à relire et à publier**, puis choisir **Valider et publier**. Le nom de l’association apparaît alors sur la fiche publique et dans la liste des doléances.

Depuis la fiche dans l’espace professionnel, le bouton **Soutenir au nom de…** rend publique la position de l’association mandatée. La validation de la publication et le soutien sont deux décisions distinctes. Les propositions avec commentaire continuent à passer par la modération. Depuis une doléance accessible dans son établissement, une APE peut aussi **Consigner une réponse de l’administration** avec la date et le service répondant. L’équipe la valide dans **Suivi interne** avant qu’elle ne rejoigne la chronologie.

## Matrice des permissions

| Acteur | Lecture | Écriture |
|---|---|---|
| Visiteur | Annuaire, versions publiques validées, positions approuvées, KPI de données validées et consenties | Déposer, demander un soutien à vérifier, signaler un contenu |
| Parent vérifié | Ses dossiers, coordonnées d’échanges, versions à relire et soutiens | Déposer, compléter, autoriser ou retirer les partages, approuver sa version publique, tenir son journal et exprimer ou retirer son soutien |
| Association | Public et récit original autorisé et contrôlé, avec mandat actif et accord du parent. Pour les doléances, un mandat de l’établissement ou du pays est requis. Les accords individuels existants et les démarches gardent leur périmètre local. | Valider et publier une version approuvée sous mandat et consentement, soutenir une doléance publique, proposer des positions et actions |
| Journaliste, élu, fonctionnaire | Public et récit original autorisé et contrôlé, si qualité vérifiée, habilitation active, périmètre et consentement à la catégorie correspondants | Gérer sa session et son mot de passe |
| Administration | Originaux, échanges, versions, consentements et audit | Vérifier, modérer, publier sous condition, administrer la configuration et les accès |

Les lectures privées appliquent les règles SQL sur le binding D1 principal. Le Worker n’utilise aucun signet de réplica ou cache de droits. Les sessions et liens sont opaques et seuls leurs condensats sont stockés. Les coordonnées du parent et des échanges sont chiffrées avec AES-GCM. Un HMAC distinct permet de retrouver les fiches liées au même numéro lors de la vérification. Un parent peut détenir plusieurs numéros et un numéro peut être partagé. Le contrôle par WhatsApp réduit les doublons et doit être complété par une vérification humaine.

## Connexion avec WhatsApp

Le Worker utilise AuthAction pour confirmer le contrôle du numéro WhatsApp. La qualité de parent et le lien avec l’établissement restent vérifiés séparément. Le parent peut suivre sa demande dès la connexion. Le bouton de soutien enregistre directement le soutien après confirmation WhatsApp. Le total public distingue les personnes dont le lien parental a été vérifié. Les anciennes demandes passées par la file de vérification peuvent toujours y être traitées. Les documents publics restent soumis au consentement explicite et à la modération.

Consultez le [README](../README.md#connexion-avec-whatsapp-authaction) pour les paramètres WhatsApp du Worker.

## Vérifier en conversation privée

1. Ouvrez la file des doléances ou des soutiens, relevez l’identifiant parent et ouvrez sa fiche privée. Utilisez « Ouvrir la conversation privée » pour ouvrir WhatsApp. Le lien ouvre la conversation et l’équipe choisit d’envoyer son message.
2. Demandez au destinataire de confirmer le dépôt avec sa référence. Attendez sa confirmation avant d’aborder son récit. Vérifiez son lien avec l’établissement par un canal de confiance ou consultez un justificatif minimal expurgé. Consignez séparément contact, qualité de parent, recevabilité, méthode et décision. L’historique enregistre date et administrateur.
3. Si l’outil signale un numéro déjà vérifié, vérifiez en privé la continuité de l’identité. Confirmez l’identifiant de la fiche connue seulement si le rapprochement est justifié. Chaque nouveau dépôt anonyme crée initialement une fiche distincte, sans session ni récupération de l’historique.
4. Pour un ancien suivi à rattacher ou une récupération assistée, sur la fiche vérifiée, utilisez « Lien personnel ou révocation » et l’action de création. Transmettez l’URL uniquement dans la conversation privée. Le secret est dans le fragment. Un aperçu GET reçoit la page de confirmation. Le clic de confirmation lance un échange POST atomique et redirige vers le suivi, avec session HttpOnly. La validité par défaut est de 30 minutes, puis la session dure au maximum sept jours.
5. Révoquez les liens et sessions en cas de perte d’appareil ou de doute. Un changement de numéro requiert une nouvelle vérification par l’équipe. N’envoyez aucun secret dans le groupe.
6. Pour une correction ou un retrait reçu via la communauté, poursuivez en privé, validez la demande de la personne concernée, retirez la publication ou la contribution statistique puis consignez la décision. L’administration peut suspendre l’accès et révoquer les sessions immédiatement. La commande d’effacement exige une référence parent et la saisie explicite d’EFFACER. Elle retire les données des vues publiques et professionnelles. Les références d’audit et certaines dates restent conservées selon la politique de l’éditeur. Une correction du journal passe par l’auteur et un nouveau contrôle de révision.

## Modération et comptes

Contrôlez le texte original avant d’ouvrir le partage privé. Pour une doléance destinée au public, relisez le texte confirmé à l’envoi avant de le publier. Laissez le dossier privé si le texte révèle des données personnelles inutiles. Pour une démarche, chaque version publique reste soumise à l’accord de son auteur dans le suivi. Une version partagée validée est visible uniquement selon les consentements actifs. Les états de suivi, de publication et de vérification sont indépendants.

Pour les professionnels, créez un compte individuel et attribuez-lui ses droits. Pour un observateur, vérifiez identité, organisme, fonction et pertinence par un canal indépendant. Consignez méthode et résultat, puis définissez catégorie, périmètre et échéance. Pour un représentant, activez le rattachement association–établissement avant le mandat. Une suspension ou un reset révoque les sessions. Les exports privés de masse sont désactivés.

## Automatisation Meta optionnelle

Le parcours manuel fonctionne sans compte Meta Business. Les contacts publics passent par l’invitation de la communauté WhatsApp. Le site utilise le lien défini dans `src/common.tsx` et le QR code dans `public/whatsapp-community-qr.svg`. Mettez les deux à jour ensemble en cas de renouvellement de l’invitation. Les références privées et les justificatifs se traitent en message direct avec l’équipe. Le module automatisé demande un accord explicite enregistré avec sa méthode et utilise exclusivement un modèle approuvé sans variables, y compris dans la fenêtre de service, afin de respecter les contraintes de messagerie. Il ne transmet ni récit ni lien d’accès. Renseignez `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_PHONE_ID`, `META_GRAPH_VERSION`, `META_TEMPLATE` et `META_TEMPLATE_LANGUAGE`. Abonnez-vous aux statuts WhatsApp sur `/api/whatsapp/webhook`.

Le Worker vérifie le HMAC SHA-256 du corps, déduplique les statuts et distingue demande acceptée, échec, résultat non confirmé et statuts ultérieurs. Pour une demande au résultat non confirmé, contrôlez la console Meta avant d’autoriser un nouvel essai. L’invitation communautaire utilise le lien de partage WhatsApp. Meta documente une limite de huit participants pour ses groupes programmatiques. [Webhooks Meta](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/) · [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/) · [Groups API](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/)
