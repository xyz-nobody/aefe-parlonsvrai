# Dictionnaire des démarches

| Champ | Signification et visibilité |
|---|---|
| From / Expéditeur | Nom déclaré de la personne ou du service qui a envoyé le message. Le parent peut indiquer une association qui le représente. Adresse obligatoire pour un email. Privé et chiffré. |
| To / Destinataires | Liste d’un à vingt destinataires déclarés. Adresses requises pour le canal email. Privé et chiffré. |
| CC / En copie | Liste facultative, jusqu’à vingt personnes ou services supplémentaires. Privé et chiffré. |
| Établissement | Implantation de l’annuaire, qui détermine ville, pays et droits. Le rattachement à une doléance du même parent et établissement est facultatif. |
| Nature et canal | Une demande de rendez-vous peut utiliser le canal email. Les deux dimensions se recoupent. |
| Envoi | Date civile de la sollicitation initiale. Une seule démarche par sollicitation telle que déclarée. |
| Journal | Chaque relance, accusé automatique, accusé simple et réponse de fond possède une date d’événement. Date de saisie enregistrée séparément. L’auteur peut corriger un événement. L’ancienne valeur reste dans l’historique administratif et la révision statistique doit être contrôlée à nouveau. |
| Appréciation écrite | Historique parent rattaché à chaque réponse. Pour les calculs, seule la dernière appréciation de la dernière réponse de fond est retenue, par date d’événement puis ordre de saisie. |
| Rendez-vous | État, dates proposée, prévue et effectivement tenue. L’acceptation, le refus et la tenue sont comptés séparément. Historique d’acceptation et de refus conservé sous forme de marqueurs. Avis post-rendez-vous séparé. |
| Révision | Les mises à jour du journal invalidant les statistiques augmentent le numéro de révision. L’administrateur valide le numéro qu’il a réellement relu. |
| Visibilité | Accord détaillé et accord statistique indépendants. La publication détaillée utilise une version approuvée et son instantané structuré. Le destinataire institutionnel est saisi en clair dans la version diffusée après expurgation. |

## Calcul

Cohorte filtrée par pays, ville, implantation, statut de gestion, nature, canal et période d’envoi initial. Le calcul retient les événements datés au plus tard du jour de calcul UTC, même s’ils sont postérieurs à la période d’envoi. Les données publiques exigent vérification, consentement statistique actif et validation de la révision actuelle. Les petits effectifs non nuls sont masqués sous un seuil configurable. Cette règle ne fournit pas de garantie formelle contre le recoupement de requêtes sur des cohortes qui se chevauchent.

- Total des démarches = nombre de sollicitations initiales distinctes.
- Démarches email et demandes de rendez-vous = comptages indépendants.
- Taux de réponse = démarches avec au moins une réponse de fond ÷ démarches de la cohorte.
- Sans réponse = démarches sans réponse de fond à la date de calcul. Un refus qui traite la demande peut être enregistré comme réponse de fond.
- Délai médian = médiane des écarts en jours civils entre l’envoi et la première réponse de fond parmi les démarches répondues.
- Ancienneté médiane = médiane des jours écoulés depuis l’envoi parmi les démarches sans réponse.
- Seuil de suivi = nombre de démarches sans réponse depuis au moins le nombre de jours configuré.
- Nombre de relances = somme des événements de relance.
- Satisfaction = avis satisfaisants sur la dernière réponse de fond ÷ derniers avis satisfaisants et non satisfaisants. Les réponses non évaluées sont comptées à part. Les démarches sans réponse n’entrent pas dans le dénominateur.
- Rendez-vous = demandes, acceptations, refus, tenues à la date de calcul. Plusieurs états historiques peuvent s’appliquer à une démarche. L’avis sur la tenue est compté à part.
- Un dénominateur nul donne « Non calculable ». Une cohorte sans réponse de fond ne produit aucun délai de réponse.

## Jeux de validation

Les tests unitaires vérifient le chevauchement nature/canal, l’exclusion des attentes du délai, la séparation des appréciations et les cohortes vides. Le scénario D1 crée cinq demandes de rendez-vous par email et enregistre un accusé, une relance et une première réponse de fond au troisième jour. Il attend cinq démarches, un taux de réponse de 20 %, un délai de trois jours, quatre demandes en attente et une relance. L’avis négatif donne 0 % de satisfaction parmi une réponse évaluée. L’ajout d’une nouvelle réponse invalide la révision publique et réinitialise l’appréciation courante dans la cohorte suivante.
