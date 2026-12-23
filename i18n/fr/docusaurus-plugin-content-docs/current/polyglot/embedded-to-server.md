---
sidebar_position: 1
title: Migration du mode embarqué vers Server
description: Déplacez un déploiement Laravel embarqué v2 vers le serveur autonome Durable Workflow.
---

# Migration du mode embarqué vers Server {#embedded-to-server-migration}

Ce runbook décrit, côté Server, le passage d’un déploiement Laravel embarqué
(`durable-workflow/workflow`) au Server. La bibliothèque embarquée est figée :
elle reçoit les correctifs de sécurité, mais plus aucune nouvelle
fonctionnalité.

Commencez par [Migrer depuis le paquet Laravel](/docs/laravel-adoption/). Ce
guide couvre les deux points de départ, Workflow v1 et l’embarqué 2.0, ainsi que
les modifications de l’application : installer le SDK PHP et sa passerelle
Laravel, porter le code des workflows et des activités, et planifier le
drainage, la bascule et le retour arrière. Utilisez cette page pour le détail
côté Server : déployer le Server à côté de l’application, vérifier
l’enregistrement des workers, diriger les nouveaux démarrages et importer les
exécutions embarquées 2.0 admissibles. Une application v1 migre de la même
manière, mais ses exécutions v1 existantes se terminent sur v1 : elles ne
peuvent pas être importées.

La migration est un parcours d’adoption, sans déplacement en place de la base.
Le serveur autonome prend en charge les nouveaux démarrages du plan de
contrôle, l’historique durable, les planifications, les enregistrements des
workers et la livraison des tâches via HTTP. Vos workers applicatifs
conservent le code des workflows et activités.

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="internal">
  Durable Workflow possède un seul codec public de données utiles : <code data-payload-codec-field="codec">avro</code>.
  JSON sert au transport des documents HTTP. Les lecteurs v1 réservés à PHP
  restent internes au parcours d’import et de drainage et ne peuvent pas être
  sélectionnés pour de nouvelles exécutions v2.
  Consultez le <a href="/docs/polyglot/avro-value-protocol/">protocole Avro Value</a>.
</div>

Ce guide décrit une migration auto-hébergée.

## Périmètre actuel {#current-boundary}

Les opérations suivantes sont prises en charge :

- Démarrer de nouveaux workflows via l’API du plan de contrôle Server ou la CLI.
- Enregistrer des workers Go, PHP, Python, Rust, TypeScript ou HTTP personnalisés auprès du serveur.
- Interroger et terminer les tâches de workflow et d’activité via le protocole worker.
- Importer des exécutions embarquées v2 dans Server, y compris celles qui sont
  encore ouvertes. Server refuse celles qu’il ne peut pas poursuivre et indique
  la raison.
- Exporter l’historique d’exécutions clôturées depuis le mode embarqué v2 ou
  Server v2 pour l’audit, le débogage et l’archivage.
- Observer les workflows gérés par Server via son API, la CLI et les SDK qui
  lisent son état, ou activer
  [l’interface Waterline intégrée au Server](/docs/monitoring#built-in-waterline)
  (3.52.1 et versions ultérieures). Le paquet Waterline de
  l’application Laravel d’origine continue de lire uniquement l’état de son
  runtime embarqué.

Les opérations suivantes ne sont actuellement pas automatiques :

- Déplacer les exécutions v1 vers le serveur.
- Relire l’historique v1 avec des workers hors PHP.

Préparez la transition pour laisser les exécutions v1 se terminer là où elles
ont démarré. Les exécutions embarquées v2 peuvent soit se terminer sur place,
soit passer par le parcours d’import ci-dessous.

## Contrat des modes de déploiement {#deployment-mode-contract}

Les [modes de déploiement](/docs/polyglot/deployment-modes) fixent la comparaison
entre embarqué et service. Ce guide ajoute quatre règles de transition :

- Les exécutions embarquées existantes continuent là où elles ont démarré.
- Dès la première transition, les nouvelles exécutions gérées par Server
  utilisent des clés de type, espaces de noms et files stables, avec le contrat Avro.
- Les signaux, requêtes de lecture, mises à jour, réparations, annulations,
  arrêts forcés et archivages restent dirigés vers le runtime propriétaire
  de l’exécution cible.
- Chaque déploiement Waterline continue de cibler le runtime et l’espace de
  noms qu’il observe. Il ne fusionne pas les exécutions embarquées et gérées par Server.

## Invariants de transition {#cutover-invariants}

Préservez ces règles pendant toute la migration :

- Configurez Server comme dépendance distante explicite : URL de base,
  espace de noms, file et authentification, sans les déduire des réglages
  locaux de l’application Laravel.
- Gardez les identifiants de workflow, règles de ciblage des exécutions,
  clés de type workflow/activité, étiquette de codec (`avro`) et marqueurs
  de compatibilité stables entre les deux runtimes.
- Dirigez les signaux, requêtes de lecture, mises à jour, réparations,
  annulations, arrêts forcés et archivages vers le runtime propriétaire de la cible.
- Arrêtez les workers de file embarqués avant d’exporter une exécution et, avant de
  les redémarrer, clôturez dans l’application Laravel chaque exécution ouverte
  importée.
- La neutralité des langages fait partie du contrat : les workflows gérés
  par Server utilisent des alias stables et le schéma Avro Value fixe,
  sans noms de classes ni formats de données réservés à PHP.

## Phase A : préparer le mode embarqué v2 {#phase-a-prepare-embedded-v2}

Avant de déployer Server, faites utiliser des contrats indépendants du langage
à l’application embarquée. Cela réduit les modifications de code pendant la transition.

1. Définissez des clés stables de type workflow et activité.

   ```php
   // config/workflows.php
   'v2' => [
       'types' => [
           'workflows' => [
               'orders.process' => App\Workflows\ProcessOrderWorkflow::class,
           ],
           'activities' => [
               'orders.reserve-inventory' => App\Activities\ReserveInventory::class,
               'orders.capture-payment' => App\Activities\CapturePayment::class,
           ],
       ],
   ],
   ```

2. Utilisez ces clés à chaque frontière externe.

   Les clients Server envoient `workflow_type: "orders.process"` et les workers
   enregistrent `supported_workflow_types` / `supported_activity_types`
   avec les mêmes chaînes. N’exposez pas les noms PHP pleinement qualifiés
   comme contrat public durable.

3. Utilisez le contrat de données utiles Avro v2.

   ```php
   // config/workflows.php
   'serializer' => 'avro',
   ```

   Avro est obligatoire pour les nouveaux workflows v2 embarqués et gérés
   par Server. Un ancien lecteur PHP ne peut être conservé que dans le
   parcours d’import et de drainage v1 pendant la fin des exécutions v1.

4. Choisissez les noms d’espace de noms et de file de tâches.

   Choisissez des noms qui resteront stables pendant la transition :

   ```bash
   export DURABLE_WORKFLOW_NAMESPACE=production
   export DURABLE_WORKFLOW_TASK_QUEUE=orders
   ```

5. Décidez si des marqueurs de compatibilité sont nécessaires.

   Un déploiement avec un seul parc peut laisser la compatibilité non définie.
   Les mécanismes v2 ordinaires de déploiement canari, drainage, retour arrière
   et débogage par relecture fonctionnent dans un même contrat v2 stable.
   Il n’existe pas de parcours d’adoption « v2 à parcs mixtes ». Si une fenêtre
   de décalage entre builds apparaît pendant la transition, définissez
   `DW_V2_CURRENT_COMPATIBILITY` et `DW_V2_SUPPORTED_COMPATIBILITIES`
   avant celle-ci pour qu’un nouveau build ne prenne pas les exécutions
   d’un build incompatible pendant cette fenêtre.

## Phase B : déployer Server à côté du mode embarqué {#phase-b-deploy-the-server-beside-embedded}

Exécutez Server à côté de l’application Laravel pendant qu’elle continue
de traiter les exécutions embarquées existantes. Déployez-le à partir de
l’image publiée, comme le décrit le
[guide du Server auto-hébergé](/docs/polyglot/server/#published-image--compose).
En développement local, un seul `DW_AUTH_TOKEN` suffit. Dans les
environnements partagés, utilisez des identifiants limités par rôle :

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Le Server exige `DW_AUTH_TOKEN`. Traitez-le comme le jeton d'administration.

Vérifiez la découverte et créez l’espace de noms :

```bash
export SERVER=http://localhost:8080
export ADMIN_TOKEN=admin-secret
export OPERATOR_TOKEN=operator-secret

curl "$SERVER/api/health"

curl "$SERVER/api/cluster/info" \
  -H "Authorization: Bearer $OPERATOR_TOKEN"

curl -X POST "$SERVER/api/namespaces" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"name":"production","description":"Production workflows","retention_days":30}'
```

Server refuse les requêtes du plan de contrôle sans
`X-Durable-Workflow-Control-Plane-Version: 2`. Les workers utilisent
l’en-tête distinct `X-Durable-Workflow-Protocol-Version: 1.0`.

## Phase C : connecter les workers {#phase-c-connect-workers}

Les workers doivent s’enregistrer avant d’interroger les tâches.
L’enregistrement annonce le runtime, la file et les clés de type exécutables.
Dans une application Laravel, `php artisan durable-workflow:work`, fourni par la
passerelle Laravel du SDK PHP, s’enregistre et interroge les tâches pour vous ;
consultez [exécuter les workers](/docs/laravel-adoption/#run-workers). La
requête ci-dessous montre le même enregistrement au niveau du protocole.

```bash
export WORKER_TOKEN=worker-secret

curl -X POST "$SERVER/api/worker/register" \
  -H "Authorization: Bearer $WORKER_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "orders-php-1",
    "task_queue": "orders",
    "runtime": "php",
    "sdk_version": "<installed-sdk-version>",
    "supported_workflow_types": ["orders.process"],
    "supported_activity_types": [
      "orders.reserve-inventory",
      "orders.capture-payment"
    ],
    "max_concurrent_workflow_tasks": 10,
    "max_concurrent_activity_tasks": 50
  }'
```

Exécutez ensuite des workers pour le même espace de noms et la même file. Les
workers Go, Python, Rust et TypeScript s’enregistrent et interrogent Server de la
même façon via leurs SDK. Les workers personnalisés peuvent utiliser directement
le [protocole worker](/docs/polyglot/worker-protocol).

Vérifiez la visibilité avant la transition :

```bash
curl "$SERVER/api/workers" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"

curl "$SERVER/api/task-queues/orders" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

## Phase D : diriger les nouveaux démarrages vers Server {#phase-d-route-new-starts-to-the-server}

Basculez une famille de workflows à la fois. Gardez l’application embarquée
et ses workers de file en fonctionnement pour les anciennes exécutions
jusqu’à leur fin.

Démarrez d’abord un workflow de validation parallèle :

```bash
curl -X POST "$SERVER/api/workflows" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_id": "orders-shadow-1001",
    "workflow_type": "orders.process",
    "task_queue": "orders",
    "input": [{"order_id":"1001","mode":"shadow"}]
  }'
```

Observez l’exécution :

```bash
curl "$SERVER/api/workflows/orders-shadow-1001" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Lorsque ce parcours fonctionne, remplacez `WorkflowStub::start()` chez
l’appelant de production par le client du SDK PHP
(`LaravelWorkflowClientInterface` dans Laravel), la CLI ou l’API HTTP.
Laissez les signaux, requêtes de lecture, mises à jour, annulations et arrêts
forcés dirigés vers le runtime qui a démarré le workflow. Un workflow embarqué
reçoit des commandes embarquées. Un workflow démarré sur Server reçoit les
commandes de son plan de contrôle.

## Phase E : importer les exécutions embarquées v2 admissibles {#phase-e-import-eligible-embedded-v2-runs}

Le plus simple est de laisser sur place les exécutions qui se terminent bientôt.
Server peut reprendre les autres en cours de route : une exécution qui attend un
signal, un minuteur ou une activité y continue, avec le même identifiant de
workflow et le même historique. Il faut pour cela Server 3.75.0 ou une version
ultérieure.

Un import se fait entièrement ou pas du tout. Server vérifie d’abord qu’il peut
poursuivre l’exécution. Sinon, il refuse l’import, indique la raison et
n’enregistre rien.

### 1. Préparer un worker sur Server {#1-have-a-worker-ready-on-the-server}

Le workflow et ses activités doivent déjà être portés et enregistrés sous les mêmes
clés de type que dans l’application embarquée (phases A et C). Le nouveau code doit
suivre les mêmes étapes dans le même ordre que l’ancien.

Une exécution démarrée avant que son workflow ait une clé de type porte à la place
le nom de la classe. Enregistrez le workflow porté sous ce nom :

```php
#[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
```

### 2. Arrêter les workers de file embarqués et exporter l’exécution {#2-stop-the-embedded-queue-workers-and-export-the-run}

Arrêtez les workers de file qui exécutent les workflows et les activités, et
laissez-les finir leur travail en cours. Exportez ensuite chaque exécution dans
l’application Laravel :

```bash
php artisan workflow:v2:history-export order-201 \
  --output=storage/workflow-history/order-201.json
```

```text
Exported workflow history for run [01mafzetvgjrkzhp9teac9mgnq] to [storage/workflow-history/order-201.json].
```

Exportez sans masquer de données. Server refuse les bundles masqués, car il a
besoin des entrées et des résultats réels.

Tant que l’étape 5 n’est pas terminée, n’envoyez à l’exécution ni signaux, ni mises
à jour, ni annulations. Le fichier exporté ne les contiendrait pas, et ils seraient
perdus.

### 3. Essayer l’import {#3-try-the-import}

Avec `dry_run=true`, Server vérifie tout et n’enregistre rien. `import_id` est un
nom que vous choisissez pour cette migration. Une exécution importée le conserve.

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

La réponse est `200` avec `"eligible": true`, ou `422` avec les raisons :

```json
"eligibility": {
  "eligible": false,
  "errors": [
    {
      "rule": "open_run.condition_wait",
      "message": "The open run waits, or has waited, on a condition, and this Server can't continue such a run. Let the run finish in the source application, then import it."
    }
  ],
  "warnings": []
}
```

### 4. Importer l’exécution {#4-import-the-run}

Envoyez la même requête sans `dry_run=true` :

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

La réponse est `201`. Si vous renvoyez le même fichier, la réponse est `200` avec
`already_imported`, et rien ne change.

### 5. Clôturer l’exécution dans l’application Laravel {#5-close-the-run-in-the-laravel-application}

L’import ne modifie pas la copie embarquée. Sans cette étape, les deux côtés
poursuivraient l’exécution et appelleraient ses activités deux fois. Avant de
redémarrer les workers de file, arrêtez de force chaque exécution importée qui
était encore ouverte :

```php
use Workflow\V2\WorkflowStub;

WorkflowStub::load('order-201')->terminate('Imported into the Server');
```

À partir de maintenant, envoyez à Server les signaux, requêtes de lecture, mises à
jour et annulations de cette exécution.

### 6. Vérifier que l’exécution continue {#6-check-that-the-run-goes-on}

```bash
curl "$SERVER/api/workflows/order-201" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`status` indique où en est l’exécution. Pour une exécution importée,
`engine_source` vaut `embedded_v2_import`, et `import_id` est le nom que vous avez
choisi. Un minuteur garde son échéance d’origine. Si elle est passée pendant le
transfert, le workflow continue aussitôt.

### Exécutions que Server ne reprend pas {#runs-that-the-server-doesnt-take-over}

Laissez ces exécutions se terminer dans l’application Laravel. Une fois
l’exécution terminée, ces limites ne s’appliquent plus, et vous pouvez l’importer
pour conserver son historique.

| L’exécution ouverte | `rule` dans la réponse |
| --- | --- |
| attend, ou a attendu, une condition (`await` avec une closure) | `open_run.condition_wait` |
| a démarré un workflow enfant, ou en est un | `open_run.child_workflow`, `open_run.child_of_parent` |
| attend un signal avec un délai limite, ou en a attendu un en vain | `open_run.signal_timeout` |
| attend avec `select()` le premier de plusieurs résultats | `open_run.selection` |
| a un groupe parallèle avec d’autres membres que des activités et des minuteurs, ou un groupe dans un autre | `open_run.group_member`, `open_run.nested_group` |
| a un délai limite pour tout le workflow | `open_run.workflow_timeout` |
| effectue déjà son nettoyage après une annulation | `open_run.cancellation_delivered` |
| a un minuteur annulé | `open_run.timer_cancelled` |
| utilise un flux de messages | `open_run.message_stream` |
| a accepté une mise à jour que le workflow n’a pas encore appliquée | `open_run.update_not_applied` |
| a une tâche de workflow ou d’activité en échec | `open_run.task_failed` |
| est liée à un marqueur de compatibilité de worker | `open_run.compatibility` |

Vous pouvez résoudre vous-même les cas suivants :

| `rule` dans la réponse | Que faire |
| --- | --- |
| `tasks.leased_task_present` | Un worker de file avait encore une tâche au moment de l’export. Arrêtez les workers, attendez la fin de la tâche et exportez de nouveau. |
| `bundle.redacted_payloads` | Exportez de nouveau sans masquer de données. |
| `bundle.integrity_failed` | Le fichier a été modifié après l’export. Exportez de nouveau. |
| `workflow.non_terminal_not_current` | Le workflow a une exécution plus récente. Exportez celle-ci. |
| `workflow.source_runtime_unsupported` | Le fichier vient d’un Server ou de Workflow v1. Seules les exécutions du paquet embarqué 2.0 peuvent être importées. |

## Phase F : ajouter des workers multilangages {#phase-f-add-polyglot-workers}

Une fois une famille de workflows gérée par Server, ajoutez des workers Go,
Python, Rust, TypeScript ou personnalisés en enregistrant les mêmes espace de noms, file et clés
de type. Toute donnée utile publique v2 utilise `avro`. Gardez les entrées
et sorties d’activité indépendantes du langage : tableaux, objets, chaînes,
nombres, booléens et valeurs null.

Consultez le guide pour [Go](/docs/polyglot/go), [Python](/docs/polyglot/python),
[Rust](/docs/polyglot/rust) ou [TypeScript](/docs/polyglot/typescript). Pour une implémentation HTTP directe,
utilisez la [référence du protocole worker](/docs/polyglot/worker-protocol).

## Liste de contrôle de transition {#cutover-checklist}

- [ ] Les exécutions v1 sont terminées ou volontairement laissées sur le moteur v1.
- [ ] Le mode embarqué v2 utilise des clés de type stables aux frontières
      externes, sans noms de classes PHP pleinement qualifiés.
- [ ] Tout nouveau workflow v2 utilise le seul codec public `avro`.
- [ ] Les contrôles Server `/api/health` et `/api/cluster/info` réussissent
      depuis le réseau de déploiement.
- [ ] L’espace de noms cible existe sur Server.
- [ ] Les workers s’enregistrent avec la file et les clés de type attendues.
- [ ] Un workflow de validation parallèle démarre, est pris par un worker
      et atteint l’état attendu.
- [ ] Les opérateurs peuvent lister les workflows, inspecter les files et
      consulter les enregistrements des workers.
- [ ] Les anciens points de démarrage embarqués sont suspendus ou déplacés
      pour éviter qu’une même clé métier démarre dans les deux runtimes.
- [ ] Les exécutions à importer ont été exportées pendant que les workers de file
      embarqués étaient arrêtés, et Server les accepte avec `dry_run=true`.
- [ ] Chaque exécution ouverte importée est arrêtée de force dans l’application Laravel.
- [ ] Les exécutions importées affichent `engine_source: embedded_v2_import` et votre `import_id`.
- [ ] Les anciennes exécutions clôturées à conserver sont exportées vers un stockage durable.

## Dépannage {#troubleshooting}

| Symptôme | Cause probable | Correction |
| --- | --- | --- |
| `missing_control_plane_version` | Appel du plan de contrôle sans en-tête v2 | Envoyez `X-Durable-Workflow-Control-Plane-Version: 2` |
| `missing_protocol_version` | Appel worker sans en-tête de protocole worker | Envoyez `X-Durable-Workflow-Protocol-Version: 1.0` |
| `namespace_not_found` | L’espace de noms n’a pas été créé sur Server | Créez-le via `POST /api/namespaces` |
| L’interrogation worker ne retourne aucune tâche | La file, la clé de type, l’espace de noms ou le marqueur de compatibilité diffère | Comparez les données de démarrage, l’enregistrement worker et la visibilité de la file |
| Un worker hors PHP ne peut pas décoder les données v1 | L’exécution contient un historique v1 natif PHP | Gardez-la sur le parcours interne PHP d’import et de drainage v1. Ne la dirigez pas vers un worker v2 |
| L’ancien workflow ne répond pas aux signaux/requêtes/mises à jour Server | Il a démarré en mode embarqué | Envoyez les commandes via l’application embarquée jusqu’à sa fin |
| L’import répond `422` | Server ne peut pas poursuivre cette exécution, ou l’export est inutilisable | Cherchez la `rule` dans la [phase E](#phase-e-import-eligible-embedded-v2-runs) |
| Une exécution importée est visible, mais rien ne se passe | Aucun worker n’a enregistré le type de l’exécution sur sa file | Comparez `workflow_type` et `task_queue` de l’exécution avec `GET /api/workers` |
| Une activité a été exécutée deux fois après un import | La copie embarquée était encore ouverte au redémarrage de ses workers de file | Arrêtez de force l’exécution importée dans l’application Laravel, voir la [phase E](#phase-e-import-eligible-embedded-v2-runs) |

## Guides associés {#related-guides}

- [Migrer depuis le paquet Laravel](/docs/laravel-adoption/)
- [Préparation de Server](/docs/polyglot/server)
- [SDK PHP](/docs/polyglot/php)
- [Variables d’environnement des SDK](/docs/polyglot/sdk-environment)
- [Protocole worker](/docs/polyglot/worker-protocol)
