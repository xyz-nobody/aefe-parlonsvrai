# Couverture de l’annuaire

La liste principale couvre **640 lignes** issues des **36 pages** de l’annexe du Journal officiel du 30 juin 2026. Le fichier contient **638 entrées actives dans 141 pays ou territoires** et deux établissements fermés, conservés comme archives. L’import a accepté toutes les lignes. Le PDF a été téléchargé le 27 novembre 2026 depuis une copie hébergée par le réseau public GRETA-CFA après refus de la requête directe Légifrance. Empreinte SHA-256 : `11db90b10b47b7d71162fd880b031ab79f8662520693fd177afbf12105ba67e3`. [Arrêté du 19 juin 2026](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054341397) · [Copie du Journal officiel](https://wordpress.reseau-greta-cfa-pdl.fr/wp-content/uploads/2026/09/etab-ens-francais-homologues-etranger_arrete-19-juin-2026.pdf)

Le rapprochement exploite **225 lignes** des annexes 1 et 3 de l’arrêté AEFE du 31 juillet. Il attribue **63 statuts de gestion directe** et **134 statuts conventionnés** aux entrées actives avec concordance unique sur le nom ou alias, le pays et la ville. Le [rapport de rapprochement](../data/statuts-rapprochement.json) contient 26 lignes sans concordance unique, dont certains groupements et rattachements. Les statuts de 441 entrées actives restent à vérifier. Aucun statut partenaire n’est déduit de l’homologation. L’annexe 2, dédiée aux instituts de formation, est exclue et l’annexe 4 est à examiner individuellement. [Arrêté du 31 juillet 2026](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054618831) · [Statuts de gestion](https://www.education.gouv.fr/les-etablissements-d-enseignement-francais-l-etranger-8312)

La liste de l’arrêté couvre les homologations de la période, y compris les réserves indiquées. Les sites officiels et le détail de certains campus restent à recouper avec l’annuaire AEFE, qui exigeait JavaScript et cookies dans le contexte de collecte. Les implantations réunies sur une même ligne restent groupées avec les remarques de l’arrêté. Une clé d’import distingue les lignes distinctes et le CSV permet de définir des clés par campus. L’extraction Éduscol de la voie générale est livrée comme source complémentaire distincte (323 lignes, quatre pages, 122 pays et territoires). Ne fusionnez pas les deux jeux sans rapprochement. [Annuaire AEFE](https://aefe.gouv.fr/fr/etablissements) · [Éduscol, sources complémentaires](https://eduscol.education.gouv.fr/5127/l-homologation-principes-et-procedure)

## Reproduire ou compléter l’import

```sh
python3 -m pip install pdfplumber==0.11.11
python3 scripts/extract-jorf.py /tmp/aefe-homologation.csv
python3 scripts/match-statuses.py /tmp/aefe-homologation.csv data/statuts-2026-2027.csv data/homologation-2026-2027.csv --report data/statuts-rapprochement.json
python3 scripts/import-directory.py data/homologation-2026-2027.csv
```

L’écran d’import administratif propose une prévisualisation jusqu’à 60 lignes. Le script traite les jeux plus volumineux. Le CSV de remplacement ou d’enrichissement reprend `source_key,uai,name,country,city,campus,active,status,accreditation,levels,accreditation_note,status_source,aliases,grouping_name,website,school_year,source`. Champs obligatoires : `name,country,city,status,source`. Les statuts acceptés sont `direct,convention,partner,unknown`. Par défaut, le script affiche le rapport sans écrire en base. Corrigez les conflits avant génération SQL. Conservez la clé stable par implantation pour une mise à jour. Les corrections administratives verrouillent la ligne contre l’écrasement automatique. L’option `--archive-missing` désactive les anciens enregistrements de la source exacte après contrôle d’exhaustivité. Laissez cette option désactivée pour une extraction partielle.

## Sources juridiques et financières

- Article 7 du second protocole franco-marocain, publié par le décret n° 2010-857. Citation vérifiée dans le dossier parlementaire en ligne. [Décret](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000022512313) · [Dossier parlementaire](https://www.assemblee-nationale.fr/13/projets/pl0300.asp)
- Frais de scolarité EGD, ressources propres, SCSP et aides à la scolarité, rapport n° 3055, partie I.A.1 et compte financier 2025. [Assemblée nationale](https://www.assemblee-nationale.fr/dyn/opendata/RINFANR5L17B3055.html)
- Fonctionnement et intervention en exécution, tableau 19. Le poste « ressources propres » du tableau 19 affiche 648,52 M€, tandis que le rapport parlementaire présente 653,15 M€. Ces périmètres doivent être rapprochés avant comparaison. [Cour des comptes](https://www.ccomptes.fr/sites/default/files/2026-04/NEB-2026-Action-exterieure-Etat.pdf)
- Recettes de la rubrique sur les retenues et l’impôt des non-résidents, p. 17, et exécution de la ligne 1401, p. 26. Ces séries restent séparées. [DGFiP](https://www.economie.gouv.fr/files/files/directions_services/dgfip/Rapport/2024/ra_2024_cahierstat.pdf?v=1757500226) · [Direction du Budget](https://www.budget.gouv.fr/documentation/file-download/34339)
- Modalités de prélèvements sociaux selon la résidence, la situation et les revenus. [DGFiP](https://www.impots.gouv.fr/international-particulier/questions/je-suis-non-resident-suis-je-redevable-des-contributions)
