---
sidebar_position: 4
title: Référence des commandes CLI
description: Référence des commandes de la CLI Durable Workflow, des modes de sortie stables, options communes et comportements d'échec.
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - référence des commandes dw
  - sortie CLI
  - passerelle webhook
  - commande de workflow
---

# Référence des commandes CLI {#cli-command-reference}

Cette page documente les commandes v2 de `dw` comme un contrat destiné aux
opérateurs et à l'automatisation. Utilisez le [guide CLI](/docs/polyglot/cli)
pour l'installation et les profils, et cette page pour relier scripts, tâches
CI, procédures d'exploitation ou agents IA à la forme exacte des commandes.

Toutes les commandes adossées au serveur ciblent la version `2` du protocole
du plan de contrôle du serveur autonome. La CLI valide les manifestes de
protocole publiés par le serveur avant de se fier aux champs canoniques des
requêtes et réponses.

## Options globales {#global-options}

Les commandes adossées au serveur acceptent ces options sauf indication contraire.

| Option | Signification |
| --- | --- |
| `--server`, `-s` | URL de base du serveur. Remplace les profils et variables d'environnement pour cette invocation. |
| `--namespace` | Espace de noms cible. Remplace celui du profil. |
| `--token` | Jeton Bearer pour cette invocation. Préférez les profils avec `--token-env` pour l'automatisation enregistrée. |
| `--env` | Profil d'environnement CLI nommé. Un nom inconnu provoque un échec sans repli. |
| `--output=table\|json\|jsonl` | Contrat de sortie. `table` est lisible par un humain, `json` est un document JSON unique et `jsonl` un objet JSON par ligne pour les commandes de listage. |
| `--json` | Alias local de sortie JSON pour les commandes qui l'exposent. |

Les commandes acceptant des charges utiles de l'appelant partagent un contrat d'entrée :

| Option | Signification |
| --- | --- |
| `--input`, `-i` | Document d'entrée en ligne. |
| `--input-file` | Lire l'entrée depuis un fichier, ou `-` pour stdin. Incompatible avec `--input`. |
| `--input-encoding=json\|raw\|base64` | Décoder l'entrée en JSON, transmettre du texte brut comme un argument ou décoder base64 comme un argument. `json` par défaut. |

L'entrée JSON des démarrages de workflows, signaux, requêtes de lecture, mises
à jour, planifications et finalisations d'activités représente le tableau
d'arguments positionnels v2. Les entrées raw et base64 deviennent un seul
argument positionnel pour que le serveur reçoive toujours le tableau `input` canonique.

## Connexion et diagnostics {#connection-and-diagnostics}

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw --version` | Afficher l'identité du build CLI. Quand `DW_ENV` ou `DURABLE_WORKFLOW_SERVER_URL` sélectionne une cible, effectuer aussi une courte sonde de compatibilité. | `-V`, `--version` |
| `dw server:health` | Vérifier la santé du serveur et l'accessibilité de l'authentification. | options globales, `--json` |
| `dw server:info` | Afficher la version du serveur, les manifestes de topologie des rôles et de protocole, le contrat de requête, le protocole worker, les informations de flotte et les métadonnées de compatibilité. | options globales, `--json` |
| `dw doctor` | Expliquer l'état résolu profil/serveur/jeton/TLS, les avertissements de compatibilité distante et les étapes suivantes. | options globales, `--json` |
| `dw debug workflow <workflow-id>` | Capturer les diagnostics d'une exécution bloquée : état, tâches en attente, informations de file, échecs et métadonnées de compatibilité. | `--run-id`, options globales, `--json` |
| `dw server:start-dev` | Exécuter un Server de développement local intégré à `dw`, avec SQLite embarqué. Ne nécessite ni PHP, ni Docker, ni installation séparée du Server. | `--port` (`8080` par défaut ; `0` choisit un port libre), `--host` (boucle locale uniquement, `127.0.0.1` par défaut), `--data-dir`, `--token-file`, `--token`, `--db=sqlite` |
| `dw scaffold worker`, `dw scaffold client` | Écrire un [script bash ou Python qui n'a pas besoin de SDK](#scaffold). | `--lang=bash\|python`, `--kind=activity\|workflow`, `--type`, `--queue`, `--out`, `--force` |
| `dw watch workflow <workflow-id>` | Interroger un workflow jusqu'à un état terminal ou à la limite d'interrogations configurée. | `--run-id`, `--interval`, `--max-polls`, options globales |
| `dw upgrade` | Remplacer le binaire autonome `dw` en cours par une version plus récente ou épinglée. Refuse de réécrire les installations Composer vendor et Homebrew cellar. | `--tag`, `--dry-run`, `--force`, `--output=table\|json` |

Utilisez `server:info` pour valider la forme du contrat, `doctor` pour
expliquer pourquoi une CLI ne peut pas joindre un serveur et `debug workflow`
quand le support nécessite une capture d'exécution lisible par machine.

### Server de développement local {#local-development-server}

`dw server:start-dev` exécute un Durable Workflow Server et une base SQLite
embarquée, compilés dans `dw`. Lancez-le depuis n'importe quel répertoire ; PHP,
Docker, Redis, une installation séparée du Server et les téléchargements de
runtime ne sont pas nécessaires. Il crée son schéma et l'espace de noms
`default`, et exécute ses propres temporisateurs et tâches de maintenance. Vos
workers SDK exécutent toujours séparément le code des workflows et des
activités. Réservez-le au développement local ; pour tout usage partagé,
exécutez un Server publié.

```bash
dw server:start-dev
dw server:start-dev --port=9000 --data-dir=./workflow-data
```

| Option | Par défaut | Comportement |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Adresse d'écoute. Seules `127.0.0.1`, `::1` et `localhost` sont acceptées. |
| `--port`, `-p` | `8080` | Port d'écoute. `--port=0` choisit un port libre. |
| `--data-dir` | `dev-server` à côté du fichier de configuration de la CLI | Répertoire contenant la base SQLite et le stockage des payloads. |
| `--token-file` | aucun | Lit un jeton bearer personnalisé depuis un fichier privé, ou depuis l'entrée standard redirigée avec `--token-file=-`. |
| `--token` | `dev-token` | Jeton bearer personnalisé sur la ligne de commande. Les autres utilisateurs locaux peuvent le lire dans la liste des processus ; préférez `--token-file`. |
| `--db` | `sqlite` | Pilote de base de données embarqué. `sqlite` est la seule valeur. |

Au démarrage, la commande affiche l'adresse sur laquelle elle écoute, par
exemple `Durable Workflow development Server listening on http://127.0.0.1:8080`,
ainsi que le répertoire de données. Avec `--port=0`, cette ligne indique le port
choisi. Avec le jeton par défaut, elle affiche aussi une commande `dw env:set`
prête à lancer pour cette adresse. Connectez-vous depuis un autre terminal :

```bash
dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default
dw doctor
```

Les données sont conservées d'une exécution à l'autre. Avec l'emplacement par
défaut des profils, le répertoire de données est `~/.config/dw/dev-server` ; il
suit `XDG_CONFIG_HOME` et `DW_CONFIG_HOME` comme le fichier de profils. Un seul
Server de développement peut utiliser un répertoire de données à la fois. Un
répertoire de données issu d'un `dw` plus ancien est mis à niveau sur place au
premier démarrage, et celui écrit par un `dw` plus récent est refusé. Ctrl+C ou
SIGTERM arrête le Server et conserve les données.

L'authentification est toujours active. Le jeton par défaut est `dev-token`. Un
jeton personnalisé fourni par `--token` ou `--token-file` n'est jamais affiché,
et les erreurs nomment le fichier de jeton sans son contenu. Créez le fichier de
jeton avec des droits réservés à son propriétaire :

```bash
(umask 077; printf '%s\n' "$DEV_TOKEN" > ./dev.token)
dw server:start-dev --port=0 --token-file=./dev.token
printf '%s\n' "$DEV_TOKEN" | dw server:start-dev --token-file=-
```

Le fichier de jeton contient uniquement le jeton sur une ligne, en texte UTF-8 ;
une fin de ligne finale est ignorée. Écrivez la forme pour l'entrée standard
`--token-file=-`, car `--token-file -` est lu comme une valeur manquante.

La commande refuse de démarrer, avec le code de sortie 2, lorsque :

- `--host` n'est pas une adresse de boucle locale, ou `--db` n'est pas `sqlite` ;
- `--token` et `--token-file` sont fournis ensemble, ou le jeton est vide ;
- `--token-file=-` est utilisé alors que l'entrée standard est un terminal, qui
  afficherait le jeton ;
- le fichier de jeton n'est pas un fichier ordinaire ou, sous Unix, appartient à
  un autre utilisateur ou a un bit de permission de groupe ou pour les autres
  (utilisez `chmod 600`) ;
- le fichier de jeton n'est pas en UTF-8 valide, commence par une marque d'ordre
  des octets, dépasse 4096 octets, ou contient plus d'une ligne ou des espaces
  autour du jeton.

Les problèmes de jeton sont refusés avant la création de tout répertoire de
données ou de toute base. La commande refuse aussi un répertoire de données
utilisé par un autre Server de développement, ou partagé, lié ou remplacé. Les
[notes de version de la CLI 2.15.0](https://github.com/durable-workflow/cli/releases/tag/2.15.0)
listent toutes les règles du fichier de jeton.

Les versions de `dw` antérieures à 2.9.0 ont un `server:start-dev` différent : il
exécute `php artisan serve` dans un projet Laravel existant et configuré, et
nécessite PHP dans `PATH`. Mettez `dw` à jour à l'aide du
[guide de la CLI](/docs/polyglot/cli) pour utiliser le Server de développement
décrit ici.

Pour un Durable Workflow Server autonome utilisant les images publiées,
suivez le [démarrage rapide du mode service](/docs/quickstart).

### Informations serveur et topologie des rôles {#server-info-and-role-topology}

`dw server:info` est l'interface CLI de `GET /api/cluster/info`. En mode table,
elle comporte une section `Topology:` résumant le contrat de topologie des
rôles publié par le serveur pour le nœud répondant :

- `Supported Shapes` et `Current Shape` identifient les formes de déploiement
  valides et celle actuellement servie par ce nœud.
- `Current Process Class` et `Current Roles` nomment sa classe de processus
  et son groupe de rôles.
- `Matching Role`, `Matching Partitions` et `Matching Backpressure` exposent
  la forme du rôle d'appariement, la responsabilité du réveil, le mode de
  distribution et les primitives de partition déterminant la prise en charge
  du travail prêt.
- `Matching Discovery Limits` résume le contrat numérique figé du rôle
  d'appariement : `poll_batch_cap`, `availability_ceiling_seconds`,
  `wake_signal_ttl_seconds`, `workflow_task_lease_seconds` et
  `activity_task_lease_seconds`. Les opérateurs peuvent ainsi vérifier le
  déploiement sans rechercher dans les sources du paquet.
- `Current Write Boundaries` énumère les surfaces d'écriture durable
  actuellement détenues par les rôles de ce nœud.
- `Scaling Boundaries` et `Failure Domains` indiquent le facteur de charge ou
  le premier signal de panne attendu pour chaque rôle.

Utilisez `--output=json` si les scripts nécessitent le manifeste brut.
`topology.schema` et `topology.version` fixent sa révision contractuelle pour
détecter les dérives de forme ; `topology.execution_mode` indique le mode de
distribution du nœud répondant. Les champs machine stables résident sous
`topology`, dont `supported_shapes`, `current_shape`, `current_process_class`,
`current_roles`, `matching_role`, `role_catalog`, `authority_boundaries`,
`authority_surfaces`, `supported_topologies`, `scaling_boundaries` et
`failure_domains`. Le bloc `topology.matching_role` publie aussi
`partition_primitives` et `backpressure_model` pour vérifier sans analyser de
prose les axes de routage utilisés par le nœud pour découvrir les tâches
prêtes. `topology.matching_role.discovery_limits` expose le contrat numérique
figé : `poll_batch_cap`, `availability_ceiling_seconds`,
`wake_signal_ttl_seconds`, `workflow_task_lease_seconds` et
`activity_task_lease_seconds`. Les scripts peuvent ainsi fixer les valeurs du
rôle d'appariement du paquet workflow sans extraire une section destinée aux humains.

```bash
dw server:info --output=json \
  | jq '.topology | {current_shape, current_process_class, current_roles, matching_role, scaling_boundaries, failure_domains}'
```

Consultez la [topologie des rôles de Server](/docs/polyglot/server-role-topology)
pour la signification de ces champs.

### Informations serveur et santé de la coordination {#server-info-and-coordination-health}

`dw server:info` publie aussi le verdict de sûreté du déploiement sur tous les
espaces de noms, sans nécessiter d'interface de santé distincte. En mode table,
la CLI affiche une section `Coordination Health:` sous `Topology:`. Avec
`--output=json`, les mêmes données résident sous `coordination_health`, avec
ces champs machine stables :

- `coordination_health.schema` et `coordination_health.version` fixent la
  révision contractuelle du manifeste.
- `coordination_health.namespace_scope` indique si le verdict couvre un espace
  de noms ou toute la flotte.
- `coordination_health.status` et `coordination_health.http_status` indiquent
  le verdict global et le contrôle HTTP appliqué à la disponibilité.
- `coordination_health.generated_at` enregistre l'instant de l'instantané.
- `coordination_health.categories` résume les nombres par catégorie (comme
  `correctness`, `safety`, `routing`).
- `coordination_health.warning_checks` et `coordination_health.error_checks`
  énumèrent les contrôles ayant fait passer le verdict à avertissement ou
  erreur, pour adapter les scripts aux interfaces défaillantes.
- `coordination_health.checks[]` est le tableau des détails par contrôle.
  Chaque entrée fixe `name`, `status`, `category` et `message`, utilisables
  pour expliquer un verdict dégradé. L'inventaire figé inclut toujours
  `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths`, les contrôles de projection/planificateur et
  `activity_path`. Ce dernier est l'équivalent côté activité de
  `task_transport` : il expose les exécutions d'activités dont le délai
  schedule-to-start, start-to-close, schedule-to-close ou de heartbeat a été
  dépassé sans application de la limite, ainsi que le retard persistant de
  nouvelles tentatives d'activité. Renommer `activity_path` change le protocole.

```bash
dw server:info --output=json \
  | jq '.coordination_health | {status, http_status, namespace_scope, warning_checks, error_checks}'
```

Consultez la [référence de l'API Server](/docs/polyglot/server-api-reference)
pour le contrat de disponibilité sous-jacent.

### Mise à jour de la CLI {#self-upgrade}

`dw upgrade` télécharge l'artefact de la plateforme depuis la version GitHub
`durable-workflow/cli`, le vérifie avec son `SHA256SUMS` et remplace le binaire
en cours uniquement si la somme correspond. Utilisez `--tag` pour épingler une
étiquette précise, `--dry-run` pour résoudre la version cible et afficher les
URL des artefacts sans téléchargement, et `--force` pour retélécharger et
remplacer même si les versions actuelle et cible correspondent.

La commande refuse de réécrire les installations gérées par un autre outil.
La sortie JSON fournit un champ `status` stable pour automatiser sans analyser
de prose :

| `status` | Signification |
| --- | --- |
| `upgraded` | Binaire remplacé par `target_version`. |
| `noop` | `current_version` correspond déjà à `target_version` ; `--force` contourne ce cas. |
| `dry-run` | `--dry-run` a résolu `target_version`, `asset_url` et `checksum_url` sans téléchargement. |
| `refused` | L'installation n'est pas un binaire de version autonome (Composer vendor ou Homebrew cellar), ou la plateforme n'a pas d'artefact publié. |
| `permission-denied` | Le répertoire d'installation n'est pas accessible en écriture ; la charge utile inclut un `hint` proposant la prochaine étape. |
| `error` | Échec de récupération du catalogue des versions, somme de contrôle différente ou erreur du système de fichiers. |

En cas de refus, `installation.kind` identifie l'outil responsable
(`composer-vendor`, `homebrew`, `binary` ou `unknown`) et `reason` nomme celui à
utiliser. Seul un PHAR 2.x, exécutant son propre code 2.x, signale `phar`. Pour une automatisation publique sans sources, réinstallez une
version épinglée via `https://durable-workflow.com/install.sh` ; pour Homebrew
géré par le tap, utilisez `brew upgrade durable-workflow/tap/dw`.

## Profils d'environnement {#environment-profiles}

Les profils résident dans `~/.config/dw/config.json`, ou dans
`$XDG_CONFIG_HOME/dw/config.json` si cette variable est définie. Définissez
`DW_CONFIG_HOME` pour isoler un répertoire de profils de test ou de CI.

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw env:set <name>` | Créer ou mettre à jour un profil nommé. | `--server`, `--namespace`, `--token-env`, `--token`, `--tls-verify=true\|false`, `--profile-output=table\|json\|jsonl`, `--make-default`, `--json` |
| `dw env:list` | Lister les profils avec les jetons littéraux expurgés par défaut. | `--show-token`, `--json`, `--output=jsonl` |
| `dw env:show [name]` | Afficher un profil, le profil actuel par défaut. | `--show-token`, `--json` |
| `dw env:use <name>` | Définir le profil par défaut. Un nom inconnu provoque un échec. | `--json` |
| `dw env:delete <name>` | Supprimer un profil. | `--json` |

Préférez `--token-env=NAME` en production pour conserver les secrets dans
l'environnement du runtime plutôt que dans le fichier de profil.

## Commandes de workflow {#workflow-commands}

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw workflow:start` | Démarrer un workflow via le plan de contrôle. | `--type`, `--workflow-id`, `--business-key`, `--task-queue`, `--duplicate-policy`, `--memo`, `--search-attr key=value`, `--execution-timeout`, `--run-timeout`, `--wait`, options d'entrée, `--json` |
| `dw workflow:list` | Lister les instances de workflow. | `--type`, `--status`, `--query`, `--limit`, options globales de sortie |
| `dw workflow:describe <workflow-id>` | Décrire l'exécution actuelle ou sélectionnée. | `--run-id`, `--follow`, `--json` |
| `dw workflow:list-runs <workflow-id>` | Lister les exécutions d'une instance de workflow. | `--json` |
| `dw workflow:show-run <workflow-id> <run-id>` | Afficher une exécution. | `--follow`, `--json` |
| `dw workflow:history <workflow-id> <run-id>` | Lire les événements de l'historique d'une exécution. | `--follow`, `--page-size`, `--json` |
| `dw workflow:history-export <workflow-id> <run-id>` | Exporter le bundle de l'historique d'exécution. Les payloads externes restent des références. | `--output-file`, options globales |
| `dw workflow:history-archive <workflow-id> <run-id> <directory>` | Écrire une archive autonome vérifiée d'une exécution fermée, y compris les octets de chaque payload externe (Server native). | `--hold-ttl`, `--json`, options globales |
| `dw workflow:history-archive-check <directory>` | Vérifier une archive d'historique à partir de ses seuls fichiers. | `--json` |
| `dw workflow:signal <workflow-id> <signal-name>` | Envoyer un signal. | `--request-id`, `--run-id`, options d'entrée, `--json` |
| `dw workflow:query <workflow-id> <query-name>` | Exécuter une requête de lecture de workflow. | `--run-id`, options d'entrée, `--json` |
| `dw workflow:update <workflow-id> <update-name>` | Soumettre ou exécuter une mise à jour de workflow. | `--wait=accepted\|completed`, `--request-id`, `--run-id`, options d'entrée, `--json` |
| `dw workflow:update-outcome <workflow-id> <update-id>` | Lire le résultat conservé d'une mise à jour sans la soumettre de nouveau. | `--wait=accepted\|completed`, `--wait-timeout`, `--json` |
| `dw workflow:cancel [workflow-id]` | Fermer un workflow ou un lot sélectionné comme annulé ; aucun nettoyage du code de workflow n'est exécuté. | `--reason`, `--run-id`, `--all-matching`, `--type`, `--status`, `--limit`, `--yes`, `--json` |
| `dw workflow:terminate <workflow-id>` | Forcer la terminaison d'un workflow. | `--reason`, `--run-id`, `--json` |
| `dw workflow:repair <workflow-id>` | Demander au serveur de réparer une exécution bloquée ou réessayable. | `--json` |
| `dw workflow:redrive <workflow-id> <run-id>` | Poursuivre une exécution échouée dans une nouvelle exécution qui réutilise ses étapes terminées. Voir [Faire un redrive d’une exécution échouée](../failures-and-recovery.md#redrive). | `--request-id`, `--json` |
| `dw workflow:archive <workflow-id>` | Archiver une exécution fermée. | `--reason`, `--json` |

Exemples :

```bash
dw workflow:start \
  --type=App\\Workflows\\ProcessOrder \
  --workflow-id=order-123 \
  --task-queue=payments \
  --input='["order-123"]' \
  --json

dw workflow:update order-123 approve --wait=completed --input='["manager"]'
dw workflow:cancel --all-matching='WorkflowType = "ImportJob"' --limit=25 --yes
```

`workflow:start`, `workflow:signal`, `workflow:query` et `workflow:update`
valident les champs canoniques avec le contrat de requête publié par le
serveur. Les anciens alias non canoniques sont rejetés avant l'envoi.

### Réessayer un signal ou une mise à jour {#retry-a-signal-or-update}

`workflow:signal` et `workflow:update` envoient une clé de commande dans la
propriété `request_id` du corps : la valeur de `--request-id`, ou une clé
`cli-signal-…` ou `cli-update-…` générée pour chaque invocation. La CLI envoie
chaque commande une seule fois et ne la renvoie jamais. Après une perte de
réponse, la clé utilisée est affichée et figure dans la propriété `request_id`
de l'enveloppe d'erreur JSON. Répétez la même commande avec les mêmes
`--request-id`, nom, entrée et `--run-id` :

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

Sur le Server natif 3.9.2 et les versions ultérieures, la nouvelle tentative
renvoie le reçu initial (`Retained: yes`) et n'enregistre rien. Avec CLI 2.11.0
et les versions ultérieures :

- La même clé avec un autre nom, une autre entrée ou une autre exécution cible
  se termine avec le code `9` (`request_id_conflict`).
- Une clé qui correspond à une ancienne identité ambiguë se termine avec le code
  `10` (`request_id_ambiguous`).
- Un ancien reçu affiche `Intent Verified: no (legacy receipt; ...)`. Il s'agit
  de l'admission initiale, et non de la preuve que l'entrée de la nouvelle
  tentative lui correspond.

Aucun des deux refus n'enregistre quoi que ce soit ; ne répétez pas la commande
sans modification. CLI 2.10.0 et les versions antérieures se terminent avec le
code `2` pour les deux refus. Les clés comportent de 1 à 255 caractères Unicode
et sont comparées exactement. Consultez les
[clés de commande des signaux et des mises à jour](./server-api-reference.md#command-keys)
pour le contrat du Server.

### Lire le résultat d'une mise à jour {#read-update-outcome}

CLI 2.8 et les versions suivantes peuvent lire une mise à jour acceptée par son
`update_id` si le Server annonce `capabilities.update_outcome_reads` (natif
3.6.0 ou ultérieur). Utilisez l'ID de l'accusé d'acceptation :

```bash
dw workflow:update-outcome order-123 "$UPDATE_ID"
dw workflow:update-outcome order-123 "$UPDATE_ID" --wait=completed --wait-timeout=30
```

La valeur par défaut `--wait=accepted` répond immédiatement. Une mise à jour
acceptée mais inachevée reste en attente, même quand le délai d'attente expire.
Une mise à jour terminée peut avoir un résultat null. `--json` renvoie l'accusé
validé. Utilisez son `update_status` pour distinguer ces cas. Chaque invocation
lit le résultat une fois et ne soumet jamais de nouveau la mise à jour.

`--wait-timeout` exige `--wait=completed` et un nombre entier d'au moins une
seconde. Une mise à jour échouée se termine avec le code 2. Un ID inconnu ou
supprimé donne le code 5, ce qui ne prouve pas que la mise à jour n'a jamais été
acceptée. Un Server sans cette capacité, dont PHP Server 2.x, donne le code 8
avant l'envoi d'une requête de résultat.

### Archives d'historique {#history-archives}

`dw workflow:history-archive` (dw 2.13.0 ou ultérieur, Server native
3.0.3 ou ultérieur, identifiant administrateur) écrit une exécution
fermée dans un répertoire. La commande utilise les routes du Server pour
l'export d'historique, la récupération des payloads externes et le verrou de
sauvegarde. Le répertoire contient l'export d'historique du
Server, les octets exacts de chaque payload externe référencé par l'export, un
`manifest.json` indiquant le codec, la longueur et le SHA-256 de chaque objet,
et un `receipt.json`.

La copie se déroule ainsi :

1. dw acquiert le verrou de sauvegarde des payloads externes du Server, afin
   qu'aucun payload ne soit supprimé pendant la copie.
2. dw récupère chaque objet une seule fois et vérifie sa longueur et son
   empreinte.
3. dw vérifie l'ensemble du répertoire depuis le disque.
4. dw confirme que le verrou n'a jamais expiré.
5. Alors seulement, dw écrit le reçu.

Le verrou est libéré dans tous les cas. Cela inclut Ctrl-C (code de sortie 130)
et, sous Unix, SIGTERM (code de sortie 143). Aucun reçu n'est écrit après un
signal.

`--hold-ttl` fixe la durée du verrou en secondes : 900 par défaut, de 60 à 3600.
Chaque objet doit arriver dans la moitié de cette durée ; augmentez-la donc pour
les gros objets.

La commande signale l'un des trois résultats suivants :

| Résultat | Code de sortie | Signification |
| --- | --- | --- |
| `verified` | 0 | L'archive est complète. |
| `incomplete` | 1 | Aucun reçu n'a été écrit. Relancez la même commande pour reprendre. |
| `refused` | 2 | Rien n'a été copié. L'exécution est ouverte, nettoyée ou occultée, son historique présente un trou de séquence, ou elle contient une référence que le transport d'exécution ne peut pas récupérer. |

D'autres sauvegardes utilisent le même verrou : une copie est donc refusée avec
HTTP 409 (code de sortie 2) tant qu'une autre le détient ; réessayez plus tard.
Un jeton sans droits d'administrateur reçoit HTTP 403 (code de sortie 4), et
rien n'est copié. Un Server sans la route du verrou de sauvegarde, ou une valeur
`--hold-ttl` invalide, termine avec le code 1. Les autres erreurs de connexion,
d'authentification et du Server conservent leurs codes de sortie habituels.

`dw workflow:history-archive-check <directory>` ne nécessite aucun Server. Cette
commande relit chaque fichier et signale `verified`, `incomplete` avec un
constat codé pour chaque contrôle échoué, ou `refused`.

Server native 3.30.0 ajoute seulement un vérificateur hors ligne,
`durable-workflow-server history-archive verify <directory>`, dont
`dw workflow:history-archive` n'a pas besoin. Ce vérificateur ne
lit que le répertoire, affiche le rapport JSON et ne se termine avec 0 que si
le résultat est `verified`.

Une archive ne couvre que l'exécution sélectionnée. Ce n'est pas une sauvegarde
de base de données. Elle est écrite sans chiffrement et sa durée de vie relève
de l'application. Le format, le périmètre et les codes de constat sont décrits
dans le
[guide des archives d'historique](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)
du Server.

## Inspection des appels de service {#service-call-inspection}

Utilisez `dw service-call:describe <endpoint> <service> <operation> <call-id>`
pour inspecter un appel Nexus durable dans l'espace de noms du point de
terminaison. Par exemple,
`dw service-call:describe billing invoices create call-42 --namespace=shared --json`
renvoie la réponse complète de Server.

La réponse préserve l'appelant d'origine et la cible liée, l'échéance de
l'appel, l'état, le résultat, les enregistrements de tentatives, l'échec typé
et les références conservées aux charges utiles. Les résultats réussis restent
des valeurs Avro sans perte `result_envelope`. Un appel accepté ou démarré
reste en attente et ne constitue pas un résultat terminé avec succès.

La commande effectue un seul GET. Elle ne demande ni nouvelle tentative,
annulation ni téléchargement d'objet externe. Server peut rapprocher un appel
du résultat terminal du workflow lié pendant la lecture. L'autorisation de
l'espace de noms et tous les sélecteurs de point de terminaison, service,
opération et appel s'appliquent.

## Commandes d'adaptateurs de passerelle {#bridge-adapter-commands}

Les commandes de passerelle sont des outils bornés d'entrée et de transmission
des événements d'intégration. Elles appellent l'interface d'adaptateur de
passerelle du serveur et renvoient la forme
`durable-workflow.v2.bridge-adapter-outcome.contract` en mode JSON. Elles
n'exécutent pas de code workflow et ne gèrent pas les transitions de son état.

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw bridge:webhook <adapter>` | Envoyer un événement de passerelle webhook qui démarre, signale ou met à jour un workflow via le plan de contrôle. | `--action=start_workflow\|signal_workflow\|update_workflow`, `--idempotency-key`, `--target`, options d'entrée, `--correlation`, `--json` |

Exemples :

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json

dw bridge:webhook pagerduty \
  --action=signal_workflow \
  --idempotency-key=pd-event-3003 \
  --target='{"workflow_id":"wf-remediation-42","signal_name":"incident_escalated"}' \
  --input='{"severity":"critical"}'
```

Utilisez les champs de résultat de passerelle au lieu de déduire le
comportement du seul état HTTP. `outcome`, `reason`, `control_plane_outcome`,
`idempotency_key` et le résumé `target` expurgé constituent le contrat
d'automatisation pour les doublons, absences de routage, charges utiles mal
formées et transmissions acceptées.

## Commandes de planification {#schedule-commands}

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw schedule:create` | Créer une planification. | `--schedule-id`, `--workflow-type`, `--cron`, `--interval`, `--task-queue`, `--timezone`, `--execution-timeout`, `--run-timeout`, `--overlap-policy`, `--jitter`, `--max-runs`, `--paused`, `--note`, options d'entrée, `--json` |
| `dw schedule:list` | Lister les planifications. | `--status`, `--type`, `--query`, `--limit`, `--next-page-token`, `--json` |
| `dw schedule:describe <schedule-id>` | Décrire une planification. | `--json` |
| `dw schedule:update <schedule-id>` | Mettre à jour la spécification de planification ou l'entrée du workflow. | options de création de planification, options d'entrée, `--json` |
| `dw schedule:pause <schedule-id>` | Suspendre une planification. | `--note`, `--json` |
| `dw schedule:resume <schedule-id>` | Reprendre une planification. | `--note`, `--json` |
| `dw schedule:trigger <schedule-id>` | Déclencher immédiatement une planification. | `--overlap-policy`, `--json` |
| `dw schedule:backfill <schedule-id>` | Rattraper une fenêtre temporelle. | `--start-time`, `--end-time`, `--overlap-policy`, `--json` |
| `dw schedule:delete <schedule-id>` | Supprimer une planification. | `--json` |

Utilisez `--cron` ou `--interval` pour créer des planifications par intervalle.
Utilisez `--paused` pour les inscrire au déploiement sans démarrer le travail.

### Filtrer et paginer les planifications {#schedule-list-filters}

`dw schedule:list` renvoie une page filtrée dans l’espace de noms résolu. Sans `--namespace`, seul l’espace par défaut résolu est sélectionné, pas tous les espaces. Le statut, le type de workflow et les prédicats de visibilité se combinent avec `AND`. La [qualification des artefacts CLI et PHP Server publiés normalement](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) vérifie ces options.

| Option CLI | Paramètre de requête Server | Signification |
| --- | --- | --- |
| `--status` | `status` | `active` ou `paused`. |
| `--type` | `workflow_type` | Type exact de workflow. |
| `--query` | `query` | Expression de visibilité des planifications. |
| `--limit` | `page_size` | Taille de page de 1 à 200, 50 par défaut. |
| `--next-page-token` | `next_page_token` | Jeton opaque de continuation de la réponse précédente. |

Dans un espace `production` existant où l’attribut keyword `Region` est enregistré, listez les planifications suspendues de `orders.rollup` dans la région `eu` et la file de tâches `orders` :

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json
```

Lisez `next_page_token` dans la réponse JSON et affectez cette valeur à `NEXT_PAGE_TOKEN`. Reprenez le même espace de noms et les mêmes filtres pour la page suivante :

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json \
  --next-page-token="$NEXT_PAGE_TOKEN"
```

Les jetons appartiennent à l’espace de noms et à la sélection de filtres. Recommencez sans jeton après un changement de filtres ou un refus pour curseur périmé. Chaque appel lit une page actuelle, pas un instantané fixe. Consultez les [contraintes et motifs de refus de l’API de liste des planifications](/docs/polyglot/server-api-reference#schedule-list-filters) pour la grammaire acceptée et les champs de réponse.

## Commandes des workers et files de tâches {#worker-and-task-queue-commands}

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw worker:register [worker-id]` | Inscrire un worker avec ses métadonnées de capacité et compatibilité, et afficher son [jeton d'inscription](#worker-registration-token). | `--task-queue`, `--runtime`, `--sdk-version`, `--build-id`, `--workflow-type`, `--activity-type`, `--max-workflow-tasks`, `--max-activity-tasks`, `--capability`, `--json` |
| `dw worker:list` | Lister les workers. | `--task-queue`, `--status`, options globales de sortie |
| `dw worker:describe <worker-id>` | Décrire un worker. | `--json` |
| `dw worker:heartbeat <worker-id>` | Signaler qu'un worker inscrit est actif pour qu'il ne devienne pas obsolète, une fois ou toutes les `--interval` secondes jusqu'à interruption. | `--interval`, `--registration-token`, `--json` |
| `dw worker:deregister <worker-id>` | Désinscrire un worker. | `--json` |
| `dw task-queue:list` | Lister les files de tâches actives et leur état d'admission. | options globales de sortie |
| `dw task-queue:describe <queue>` | Décrire la capacité des workers, les baux, budgets de distribution et la capacité des tâches de requête en attente. | `--json` |
| `dw task-queue:build-ids <queue>` | Inspecter l'état des cohortes par build-id et du déploiement d'une file. | `--json` |
| `dw task-queue:drain <queue>` | Marquer une cohorte build-id en drainage pour arrêter les nouvelles prises de tâches. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:resume <queue>` | Effacer un drainage antérieur pour reprendre les nouvelles prises de tâches. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retirement <queue>` | Affiche ce qui bloque encore le retrait d'une cohorte de build ou de toute la file, avec les nombres, des exemples et les étapes de reprise. Lecture seule. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retire <queue>` | Retire une cohorte de build ou toute la file uniquement quand plus rien n'en dépend ; un refus ne change rien. | `--build-id <value>`, `--unversioned`, `--expected-revision <revision>`, `--json` |
| `dw task-queue:pause-activities <queue>` | Suspendre la distribution des nouvelles activités sur une file de tâches jusqu'à sa reprise. | `--reason <text>`, `--json` |
| `dw task-queue:resume-activities <queue>` | Reprendre la distribution des activités sur une file de tâches suspendue. | `--json` |
| `dw task-queue:activity-dispatch <queue>` | Indiquer si la distribution des activités est suspendue, et qui l'a suspendue ou reprise, quand et pourquoi. | `--json` |

Les commandes de file de tâches sont la vue opérateur privilégiée pour
diagnostiquer limitation, capacité et absence de workers. Consultez
l'[admission des files de tâches](/docs/polyglot/task-queue-admission) pour la
politique côté serveur et le [déploiement des build-id de workers](/docs/polyglot/worker-build-id-rollout)
pour le cycle complet de migration du non versionné au versionné, de canari,
de drainage et de retour arrière.

`dw task-queue:drain` et `dw task-queue:resume` exigent soit
`--build-id <value>` pour une cohorte précise, soit `--unversioned` pour les
workers inscrits sans `build_id`. Les combiner échoue immédiatement avec une
erreur d'option invalide. Les deux commandes sont idempotentes : les drainages
répétés ne décalent pas `drained_at`, et réactiver une cohorte déjà active ne fait rien.

`dw task-queue:retirement` et `dw task-queue:retire` (CLI 2.12.0 et ultérieures) inspectent et retirent une cohorte de build (`--build-id <value>` ou `--unversioned`) ou, sans l'une ni l'autre option, toutes les cohortes de la file :

```bash
dw task-queue:retirement orders --build-id build-2026.04.20-a3f
dw task-queue:retire orders --build-id build-2026.04.20-a3f --expected-revision=sha256:...
```

L'inspection est en lecture seule. Quand la cible peut être retirée, elle affiche la commande `dw task-queue:retire` correspondante, liée à la révision d'inventaire inspectée. Le serveur refait la vérification au moment du retrait. Un retrait refusé est un HTTP 409 et ne change rien : `dw` affiche chaque blocage avec son étape de reprise et se termine avec le code `2`. Les deux commandes exigent un serveur qui annonce `capabilities.worker_build_retirement` (serveur natif 3.14.0 ou ultérieur) ; avec tout autre serveur, `dw` se termine avec le code `8` avant d'envoyer la requête. Voir [Retirer un build ou une file](/docs/polyglot/worker-build-id-rollout#retire-a-build-or-queue) pour le parcours complet.

`dw task-queue:pause-activities`, `dw task-queue:resume-activities` et
`dw task-queue:activity-dispatch` (CLI 2.7.0 et versions ultérieures)
suspendent, reprennent et affichent la distribution des activités sur une file
de tâches du namespace sélectionné, par exemple pendant une panne d'un système
en aval :

```bash
dw task-queue:pause-activities orders --reason='payments vendor outage'
dw task-queue:activity-dispatch orders
dw task-queue:resume-activities orders
```

Tant qu'une file est suspendue, aucune tâche d'activité n'y est louée. Les
tâches prêtes restent prêtes et conservent leur nombre de tentatives, les
activités déjà en cours se terminent, et les délais des activités continuent de
courir : un timeout schedule-to-start ou schedule-to-close se déclenche quand
même. Les tâches de workflow, signaux, requêtes et updates sont livrés comme
avant. `--reason` accepte jusqu'à 1000 caractères. La suspension et la reprise
sont idempotentes : `--json` renvoie l'`outcome` du serveur (`paused`,
`already_paused`, `resumed` ou `not_paused`) avec l'état `activity_dispatch`.
Une suspension n'est pas un drainage de build-id : pour arrêter les workers
d'un build, utilisez `dw task-queue:drain`.

Les trois commandes exigent un serveur qui annonce
`capabilities.task_queue_activity_dispatch_pause` (Server natif 3.8.0 ou
ultérieur). Sur tout autre serveur, y compris le Server PHP 2.x publié, `dw`
se termine avec le code `8` avant d'envoyer la requête.
`dw task-queue:describe` et `dw task-queue:list` affichent l'état de la
distribution des activités quand le serveur le communique.

## Workers et clients sans SDK {#scaffold}

`dw scaffold` écrit un petit worker ou un petit client pour les cas où un SDK ne
convient pas, comme une tâche cron, une étape de CI ou un conteneur minimal. Il
faut `dw` 2.39.0 ou une version ultérieure :

```bash
# A worker for the activity type greet
dw scaffold worker --kind=activity --type=greet --queue=demo

# A worker for the workflow type greeting, which runs greet and returns its result
dw scaffold worker --kind=workflow --type=greeting --queue=demo

# A script that starts greeting, reads its result, and sends signals, updates and messages
dw scaffold client --type=greeting --queue=demo
```

Démarrez les deux workers, puis lancez le workflow :

```bash
dw server:start-dev            # in its own terminal
./greet-activity-worker.sh     # in its own terminal
./greeting-workflow-worker.sh  # in its own terminal

./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

| Option | Signification |
| --- | --- |
| `--lang` | `bash` (par défaut) ou `python`. Les noms de fichiers Python utilisent des traits de soulignement, comme `greet_activity_worker.py`. |
| `--kind` | Ce qu'exécute un worker : `activity` ou `workflow`. |
| `--type` | Le type d'activité ou de workflow. Un client démarre ce type de workflow, `greeting` par défaut. |
| `--queue` | La file de tâches, `default` par défaut. |
| `--out` | Le répertoire dans lequel écrire, le répertoire courant par défaut. |
| `--force` | Remplacer les fichiers que vous avez modifiés. Sans cette option, `dw` les laisse intacts et se termine avec le code 2. |

Chaque script lit `avro_json.sh` ou `avro_json.py`, écrit à côté de lui : copiez
donc les deux ensemble. Des workers dans les deux langages peuvent servir un même
workflow.

**Prérequis.** Les scripts bash exigent curl et jq 1.7 ou une version ultérieure.
Les scripts Python exigent Python 3.9 ou une version ultérieure, sans rien
installer d'autre. Les deux exigent un Server natif 3.74.0 ou ultérieur, et un
worker qui trouve une version antérieure le signale et s'arrête. Ils se connectent
avec `DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` et
`DURABLE_WORKFLOW_NAMESPACE` et, sans ces variables, à `dw server:start-dev`.

**Paramètres du Server.** Les paramètres Avro JSON sont activés dans
`dw server:start-dev`. Sur tout autre Server, ils sont désactivés jusqu'à ce que
vous les [activiez](/docs/polyglot/avro-json-workers/#switches-and-capabilities).
Un worker d'activité a besoin des trois paramètres d'activité, et un worker de
workflow des trois paramètres de workflow. Les commandes `signal`, `update` et
`message` du client ont chacune besoin d'un paramètre
d'[entrée client](/docs/polyglot/avro-json-workers/#client-input). Un script nomme
tout paramètre qui lui manque.

**La fonction à modifier.** Le `handle()` d'un worker d'activité reçoit les
arguments de l'activité et renvoie son résultat. En bash, il les reçoit sous forme
de tableau JSON dans `$1` et affiche le résultat en JSON ; l'activité échoue
lorsqu'une commande échoue, avec stderr comme message. En Python, il reçoit et
renvoie des valeurs Python, et l'activité échoue lorsqu'il lève une exception. Le
`handle()` d'un worker de workflow reçoit les arguments et les résultats obtenus
jusque-là, et renvoie l'étape suivante : une activité, un résultat ou un échec.

**Nouvelles tentatives.** C'est le workflow, et non le worker, qui décide combien
de fois une activité est tentée. Sans `retry_policy`, une activité n'a droit qu'à
une tentative : une activité dont le worker est tué échoue donc. Le worker de
workflow généré montre comment en autoriser davantage. Pendant que `handle()`
s'exécute, le worker renouvelle son bail sur l'activité. Ctrl+C ou SIGTERM le
laisse d'abord terminer et communiquer le résultat.

**Types de valeurs.** Les valeurs gardent leur type, et les maps l'ordre de leurs
membres. Python utilise `int`, `float`, `str` et `bytes`. En bash, et sur la ligne
de commande des deux clients :

- `7` est un nombre entier et `7.0` un nombre décimal. jq supprime le `.0`
  lorsqu'il calcule : `14 / 2` donne donc le nombre entier `7`. Utilisez la
  fonction `double` de `avro_json.sh` pour qu'un résultat reste décimal :
  `jq "$AVRO_JSON .[0] / 2 | double"`.
- Les octets s'écrivent `{"$type": "bytes", "base64": "AP8="}`.

La commande `start` d'un client envoie du JSON simple. Elle ne peut pas
transporter d'octets, et un objet vide, `{}`, parvient au workflow sous forme de
tableau vide.

**Quand utiliser plutôt un SDK.** Un worker de workflow généré convient à une
suite fixe d'activités. Il ne rejoue pas le code du workflow : les signaux,
temporisateurs, étapes parallèles, workflows enfants et changements versionnés
exigent donc un SDK. Il en va de même pour les valeurs qui dépassent le seuil de
[stockage externe des charges utiles](/docs/features/external-payload-storage/)
de l'espace de noms, que ces scripts ne peuvent pas lire. Ils s'arrêtent avec un
message lorsqu'ils en rencontrent une.

## Commandes du protocole worker {#worker-protocol-commands}

Ces outils de protocole de bas niveau servent aux diagnostics, tests rapides
et expériences de workers sans SDK. Les workers ordinaires devraient utiliser la
boucle worker de leur SDK, ou un script de [`dw scaffold`](#scaffold).

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw workflow-task:poll <worker-id>` | Interroger pour une tâche de workflow. | `--task-queue`, `--build-id`, `--poll-request-id`, `--history-page-size`, `--accept-history-encoding`, `--registration-token`, `--json` |
| `dw workflow-task:history <task-id> <page-token>` | Récupérer la page d'historique suivante d'une tâche de workflow sous bail. | `--lease-owner`, `--attempt`, `--registration-token`, `--json` |
| `dw workflow-task:complete <task-id> <attempt>` | Terminer une tâche de workflow avec un résultat JSON ou des charges utiles de commandes, envoyés comme payloads Avro. | `--lease-owner`, `--complete-result`, `--command`, `--registration-token`, `--json` |
| `dw workflow-task:fail <task-id> <attempt>` | Signaler un échec d'exécution de tâche de workflow pour nouvelle tentative ou diagnostic. Distinct d'une finalisation avec la commande `fail_workflow`. | `--lease-owner`, `--message`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw query-task:poll <worker-id>` | Interroger et louer une tâche de requête de workflow routée. | `--task-queue`, `--json` |
| `dw query-task:complete <query-task-id> <attempt>` | Terminer une tâche de requête sous bail avec un résultat JSON et son enveloppe correspondante. | `--lease-owner`, `--result`, `--registration-token`, `--json` |
| `dw query-task:fail <query-task-id> <attempt>` | Signaler l'échec d'une tâche de requête sous bail avec un motif lisible par machine. | `--lease-owner`, `--message`, `--reason`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw activity-task:poll <worker-id>` | Interroger et louer une tâche d'activité. | `--task-queue`, `--build-id`, `--poll-request-id`, `--registration-token`, `--json` |
| `dw activity:complete <task-id> <attempt-id>` | Terminer une tentative d'activité sous bail avec un résultat JSON, envoyé comme payload Avro. | `--lease-owner`, options d'entrée, `--registration-token`, `--json` |
| `dw activity:fail <task-id> <attempt-id>` | Faire échouer une tentative d'activité sous bail. | `--lease-owner`, `--message`, `--type`, `--non-retryable`, `--details`, `--registration-token`, `--json` |

Utilisez `workflow-task:fail` pour les échecs d'exécution côté worker tels
qu'une divergence de relecture ou une erreur de désérialisation. Il cible
`POST /worker/workflow-tasks/{taskId}/fail`. Terminer une tâche par une
commande faisant échouer le workflow est distinct et passe par
`workflow-task:complete` avec la charge utile de commande appropriée.

`query-task:poll`, `query-task:complete` et `query-task:fail` pilotent
l'interface worker de requêtes routées sous `/worker/query-tasks/…`. Les
workers ordinaires récupèrent ces tâches via leur gestionnaire de requêtes de
SDK. La CLI sert aux diagnostics, contrôles de parité CLI/SDK et expériences
sans SDK. Les échecs utilisent par défaut `--reason=query_rejected`. Utilisez
un motif stable comme `unknown_query`, `decode_failure` ou un identifiant
propre au runtime pour distinguer les rejets attendus des erreurs de runtime. Le
Server native ne route les requêtes que vers les workers qui inscrivent la
capacité `query_tasks` ; inscrivez donc un worker CLI avec
`--capability=query_tasks` avant qu'il n'interroge des tâches de requête.

### Jeton d'inscription du worker {#worker-registration-token}

Le Server native 3.50.0 et ultérieur refuse une demande de bail qui ne porte pas
le jeton d'inscription de worker actuel du propriétaire du bail. Cela inclut le
Server de développement qu'exécute `dw server:start-dev`. Les commandes qui
envoient des demandes de bail sont `workflow-task:complete`,
`workflow-task:fail`, `workflow-task:history`, `activity:complete`,
`activity:fail`, `query-task:complete` et `query-task:fail` ; `worker:heartbeat` en a aussi besoin. Sans le jeton, le
Server répond `409 lease_credential_mismatch`. La CLI 2.17.1 et ultérieure
l'envoie depuis `--registration-token`, ou depuis la variable d'environnement
`DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN` si l'option est absente.
`workflow-task:poll` et `activity-task:poll` l'envoient aussi.

Le jeton est le `registration_token` que renvoie `worker:register`. La sortie
lisible par un humain l'affiche, et `--json` l'inclut :

```bash
export DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN=$(dw worker:register cli-worker \
  --task-queue=orders --workflow-type=orders.Checkout --capability=query_tasks \
  --json | jq -r .registration_token)
dw workflow-task:poll cli-worker --task-queue=orders --json
```

Inscrire à nouveau le même ID de worker remplace le jeton, et l'ancien cesse de
fonctionner. Donnez à chaque worker actif son propre ID. Le Server cesse de proposer des tâches à une inscription qui ne
s'est pas signalée depuis 30 secondes. Depuis la CLI 2.18.0,
`dw worker:heartbeat` signale que le worker est actif ; avec `--interval`, il
recommence jusqu'à ce qu'il soit interrompu ou qu'un heartbeat soit refusé.
Laissez-en un tourner en arrière-plan pendant que vous pilotez le worker à la
main :

```bash
dw worker:heartbeat cli-worker --interval=10 &
```

Les résultats de workflow, les arguments et résultats d'activité, les détails
d'échec et les résultats de requête sont des payloads Avro. Depuis la CLI
2.18.0, `dw` les accepte en JSON et encode chacun dans une enveloppe
`{"codec":"avro","blob":"..."}` avec le codec du SDK Rust, comme le font les
SDK. Cela couvre `--complete-result`, les champs de payload de chaque
`--command`, l'entrée de `activity:complete`, `activity:fail --details` et
`query-task:complete --result`. Une tâche de workflow terminée sans résultat
renvoie null. Une enveloppe explicite, comme l'enveloppe `arguments` d'une
tâche sous bail, est envoyée telle quelle :

```bash
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker \
  --command='{"type":"schedule_activity","activity_type":"orders.charge","arguments":["order-42"],"queue":"orders"}'
dw activity:complete TASK_ID ATTEMPT_ID --lease-owner=cli-worker --input='{"charged":true}'
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker --complete-result='{"total":42}'
```

### Pages d'historique des tâches de workflow {#workflow-task-history-pages}

`workflow-task:history` est l'outil CLI de diagnostic du point de terminaison
de pages d'historique du plan worker. Utilisez-le uniquement après qu'un
`workflow-task:poll` a renvoyé une tâche sous bail avec
`next_history_page_token`. Les workers ordinaires devraient laisser leur SDK
récupérer les pages supplémentaires.

<!-- docs-example id="cli.workflow-task-history.command" -->
```bash
dw workflow-task:history workflow-task-01 history-page-2 \
  --lease-owner=python-worker-1 \
  --attempt=2 \
  --json
```

La sortie JSON est la réponse serveur sans renommage des champs :

<!-- docs-example id="cli.workflow-task-history.response" -->
```json
{
  "history_events": [
    {"event_id": 2, "event_type": "ActivityScheduled", "payload": {}}
  ],
  "total_history_events": 4,
  "next_history_page_token": "history-page-3"
}
```

L'automatisation devrait lire `history_events`, `total_history_events` et
`next_history_page_token`. Le point d'historique worker n'utilise pas les
champs d'historique du plan de contrôle `events` ou `next_page_token`.

## Commandes des espaces de noms et attributs de recherche {#namespace-and-search-attribute-commands}

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw namespace:list` | Lister les espaces de noms. | options globales de sortie |
| `dw namespace:create <name>` | Créer un espace de noms. | `--description`, `--retention`, `--json` |
| `dw namespace:describe <name>` | Décrire un espace de noms. | `--json` |
| `dw namespace:update <name>` | Mettre à jour les métadonnées d'un espace de noms. | `--description`, `--retention`, `--json` |
| `dw namespace:set-storage-driver <name> <driver>` | Configurer la politique de stockage externe d'un espace de noms, utilisée quand les charges encodées dépassent le seuil de délestage. | `--threshold-bytes`, `--uri`, `--disable`, `--json` |
| `dw storage:test` | Effectuer un aller-retour d'une petite charge en ligne et d'une grande charge externalisée via la politique de stockage sélectionnée ou le pilote substitué. | `--driver=local`, `--small-bytes`, `--large-bytes`, options globales, `--json` |
| `dw search-attribute:list` | Lister les attributs de recherche. | options globales de sortie |
| `dw search-attribute:create <name> <type>` | Enregistrer un attribut de recherche. | `--json` |
| `dw search-attribute:delete <name>` | Supprimer un attribut de recherche. | `--json` |

Les types d'attributs de recherche sont des valeurs compatibles avec le
serveur comme `keyword`, `text`, `int`, `double`, `bool`, `datetime` et `keyword_list`.

Les commandes de stockage externe appellent l'API serveur de stockage des
espaces de noms. Le Server ne stocke les charges externes qu'avec le pilote
`local`, dans un répertoire du système de fichiers que `--uri` désigne par une
URI `file://`. Sans `--uri`, le Server utilise
`storage/app/external-payloads/<namespace>` sous son répertoire de travail.
Dans un déploiement multi-nœuds, montez un même répertoire partagé au même
chemin sur chaque processus Server. `--disable` conserve l'enregistrement de
politique tout en empêchant de nouvelles externalisations.

`dw` n'accepte que `local` comme pilote de `namespace:set-storage-driver` et de
`storage:test --driver`. Depuis la CLI 2.35.0, il refuse tout autre pilote, y
compris `s3`, `gcs` et `azure`, avec `driver must be one of: local.`, et refuse
une valeur pour `--disk`, `--bucket`, `--prefix`, `--region`, `--endpoint` ou
`--auth-profile`. Les deux refus se terminent avec le code de sortie 1 et
n'envoient aucune requête. Les versions antérieures de la CLI les envoyaient :
le Server refuse une politique qui désigne un autre pilote avec
`422 development_external_storage_driver_unqualified`, ne conserve que `--uri`
d'une politique `local`, et répond à `storage:test --driver` par
`storage_driver_unavailable` pour tout pilote autre que celui de l'espace de
noms.

Exemples :

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=2097152 \
  --json

dw storage:test --namespace=billing --large-bytes=2097152 --json
dw storage:test --namespace=billing --driver=local --small-bytes=128 --large-bytes=3145728 --json
```

En mode JSON, `namespace:set-storage-driver` renvoie la charge utile de
l'espace de noms avec sa politique `external_payload_storage`. `storage:test`
renvoie l'état du diagnostic et les objets de résultat `small_payload` et
`large_payload`. L'automatisation devrait s'appuyer sur ces champs plutôt que
d'analyser la table destinée aux humains.

Le diagnostic est aussi le contrôle opérateur le plus rapide du contrat
d'enveloppe de référence. Une réussite pour une grande charge prouve que la
politique sélectionnée sait écrire les octets encodés, renvoyer une référence
`durable-workflow.v2.external-payload-reference.v1`, relire l'objet et vérifier
`size_bytes` et `sha256`. Traitez un échec comme un problème de politique de
stockage avant d'autoriser l'externalisation par les workflows de cet espace.

## Commandes système {#system-commands}

Les commandes système exposent les passes de maintenance du serveur comme
des opérations explicites et scriptables.

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw system:repair-status` | Afficher le retard/l'état de réparation des workflows. | `--json` |
| `dw system:repair-pass` | Exécuter une passe de réparation. | `--run-id`, `--limit`, `--json` |
| `dw system:activity-timeout-status` | Afficher le retard/l'état des délais dépassés d'activités. | `--json` |
| `dw system:activity-timeout-pass` | Exécuter une passe de traitement des délais d'activité. | `--task-id`, `--limit`, `--json` |
| `dw system:retention-status` | Afficher le retard/l'état de rétention. | `--json` |
| `dw system:retention-pass` | Exécuter une passe de nettoyage de rétention. | `--run-id`, `--limit`, `--json` |

Dans les procédures, préférez les commandes d'état avant les passes pour voir
le périmètre en attente avant de modifier l'état du serveur.

## Commandes de schéma {#schema-commands}

| Commande | Rôle | Options importantes |
| --- | --- | --- |
| `dw schema:list` | Lister les schémas publiés lisibles par machine. | aucune connexion serveur requise |
| `dw schema:show <command-name>` | Afficher le JSON Schema embarqué pour la sortie d'une commande. | `--output=json\|jsonl` ; aucune connexion serveur requise |
| `dw schema:manifest` | Afficher le manifeste des schémas. | aucune connexion serveur requise |

Ces commandes sont utiles à un client IA ou une tâche CI nécessitant le
contrat actuel du plan de contrôle, de réponse ou de sortie sans extraire la
documentation en prose. Le [manifeste v4 actuel](https://durable-workflow.github.io/cli-json-envelopes/v4/manifest.json)
lie chaque enveloppe JSON et schéma JSONL d'enregistrement par résolveur
public et empreinte. Ses champs de charges utiles de démarrage/exécution de
workflow et de requête/mise à jour acceptent seulement le codec `avro`. Les
[manifestes v3](https://durable-workflow.github.io/cli-json-envelopes/v3/manifest.json)
et [v2](https://durable-workflow.github.io/cli-json-envelopes/v2/manifest.json)
restent disponibles avec leurs octets d'origine pour les consommateurs épinglés
à une révision.

## Contrat de sortie et de terminaison {#output-and-exit-contract}

Utilisez `--output=json` pour une commande renvoyant un objet et
`--output=jsonl` lorsqu'un listage alimente un processeur de flux. Les tables
humaines peuvent évoluer ; les noms de champs JSON constituent le contrat
d'automatisation.

Toutes les commandes utilisent la politique stable de codes de sortie du
[guide CLI](/docs/polyglot/cli#exit-codes) :

| Code | Signification |
| --- | --- |
| `0` | Réussite. |
| `1` | Commande exécutée mais échec générique. |
| `2` | Usage local invalide ou erreur de validation. |
| `3` | Échec réseau ou de transport. |
| `4` | Échec d'authentification ou d'autorisation. |
| `5` | Ressource introuvable. |
| `6` | Échec `5xx` côté serveur. |
| `7` | Délai dépassé. |
| `8` | Échec de compatibilité : la commande a refusé avant d'envoyer la requête. |
| `9` | Une clé de commande de signal ou de mise à jour désigne déjà une autre commande (`request_id_conflict`, CLI 2.11.0+). |
| `10` | Une clé de commande de signal ou de mise à jour correspond à une ancienne identité ambiguë (`request_id_ambiguous`, CLI 2.11.0+). |

Pour les dossiers de support, collectez `dw doctor --output=json`,
`dw server:info --output=json` et `dw debug workflow <workflow-id> --output=json`.

## Guides associés {#related-guides}

- [CLI](./cli.mdx) couvre installation, profils et codes de sortie.
- [Server](./server.md) documente le plan de contrôle HTTP appelé par les
  commandes adossées au serveur.
- [Capacités des clients et des workers](./cli-python-parity.md) compare les
  interfaces client et worker de la CLI, Go, PHP, Python, Rust et TypeScript.
