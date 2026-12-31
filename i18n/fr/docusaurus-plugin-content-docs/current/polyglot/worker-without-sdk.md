---
title: Écrire un worker sans SDK
description: Laissez dw écrire un petit worker ou client en Bash ou en Python, modifiez une fonction et exécutez-le là où un SDK ne convient pas. Vous y verrez aussi ce que doit faire un worker dans un autre langage.
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - worker bash
  - worker en script shell
  - worker Avro JSON
  - worker sans SDK
---

# Écrire un worker sans SDK {#worker-without-sdk}

Dans une tâche cron, une étape de CI ou un petit conteneur, il n’y a parfois pas
la place pour un [SDK](../capabilities.md). Pour ces cas, `dw` écrit un script.
Il parle HTTP et JSON, et vous n’y modifiez qu’une fonction.

Pour tout le reste, utilisez un SDK. Un script ne gère ni les étapes en
parallèle, ni les workflows enfants, ni les mises à jour, ni les requêtes, ni
les modifications versionnées, ni le nettoyage après une annulation.

## Laisser dw l’écrire {#dw-scaffold}

Ces commandes écrivent un worker pour une activité, un worker pour un workflow
qui l’appelle, et un client :

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

Démarrez le Server et les workers, chacun dans son propre terminal :

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

Exécutez ensuite le workflow :

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Les scripts Bash ont besoin de curl et de jq 1.7 ou plus récent. Avec
`--lang=python`, vous obtenez des scripts Python, qui n’ont besoin que de Python
3.9 ou plus récent. Le fichier `avro_json.sh` ou `avro_json.py` placé à côté en
fait partie : copiez-le aussi. `dw scaffold --help` liste les options.

Les scripts se connectent à `dw server:start-dev`. Pour un autre Server,
définissez `DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` et
`DURABLE_WORKFLOW_NAMESPACE`, et [activez ses réglages JSON](#server-settings).

## Modifier la fonction {#handle}

**Le `handle()` d’une activité** reçoit les arguments sous forme de tableau JSON
dans `$1` et affiche le résultat en JSON. Si une commande y échoue, l’activité
échoue, avec la sortie d’erreur comme message. En Python, il reçoit et renvoie
des valeurs, et une exception fait échouer l’activité.

**Le `handle()` d’un workflow** reçoit `{"arguments": [...], "results": [...]}`
dans `$1`, avec un résultat pour chaque étape terminée. Il répond par l’étape
suivante :

| Étape | Son résultat, à l’appel suivant |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | Ce que l’activité a renvoyé |
| `{"signal": "approval"}` | Les arguments du signal, par exemple `[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | La même chose, ou `null` si le délai est écoulé |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` ou `{"fail": "message"}` | Le workflow se termine |

Ce workflow encaisse une commande dès que quelqu’un l’a approuvée. Générez ses
scripts :

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

Placez cette fonction dans `approval-workflow-worker.sh` :

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

Démarrez les deux workers. Démarrez ensuite une commande et approuvez-la :

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

Le worker rappelle `handle()` pour les étapes terminées, afin de vérifier
qu’elles sont restées les mêmes. Décidez donc uniquement à partir de `$1`, et
laissez aux activités le travail lent, comme les requêtes HTTP. Un signal qui
arrive avant son étape n’est pas perdu, et une attente se poursuit quand le
worker redémarre.

## Bon à savoir {#good-to-know}

- **Relances.** Une activité est tentée jusqu’à ce qu’elle réussisse ou
  abandonne avec `give_up` (Python : `GiveUp`). Pour un travail qui ne doit pas
  se produire deux fois, comme un paiement, ajoutez
  `"retry_policy": {"max_attempts": 1}` à son étape.
- **Étapes modifiées.** Une exécution ouverte garde les étapes avec lesquelles
  elle a commencé. Si `handle()` en donne maintenant une autre, le worker
  indique laquelle et cesse de travailler sur cette exécution. Remettez
  l’ancienne étape, ou utilisez un nouveau type de workflow.
- **Annulation.** Le worker met fin à l’exécution immédiatement. Une activité en
  cours va jusqu’au bout, mais son résultat est ignoré.
- **Nombres.** `7` est un nombre entier et `7.0` un nombre décimal. Quand il
  calcule, jq supprime le `.0`. Écrivez `jq "$AVRO_JSON .[0] / 2 | double"` pour
  le garder. La fonction `double` se trouve dans `avro_json.sh`.
- **Les octets** s’écrivent `{"$type": "bytes", "base64": "AP8="}`.
- **Les grandes valeurs** placées dans un [stockage
  externe](../features/external-payload-storage.md) ne sont pas lisibles par ces
  scripts. Ils s’arrêtent et l’indiquent. Gardez un worker avec un SDK sur la
  même file : il prendra ces tâches.

## Réglages du Server {#server-settings}

`dw server:start-dev` active ces réglages. Sur tout autre Server, ils sont
désactivés, et un script nomme celui qui lui manque. Mettez à `true` ceux qui
correspondent à ce que vous utilisez :

| Vous exécutez | Réglages |
| --- | --- |
| Workers d’activité | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| Workers de workflow | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

Si vous avez plusieurs Servers, définissez-les sur tous avant de démarrer le
premier script. Le Server doit avoir un [jeton](./server.md#authentication).
S’il fonctionne sans, il refuse ces scripts.

## Un worker dans un autre langage {#another-language}

Le worker Python généré est un exemple complet en deux fichiers, soit environ
400 lignes en tout. Prenez-le comme modèle. Le [protocole
worker](./worker-protocol.md) décrit chaque requête. Voici ce qui compte pour un
worker qui ne lit que du JSON :

1. **Inscrivez-le comme strict,** avec `avro_json_strict_v1` dans
   `capabilities`. Les workers d’activité ajoutent
   `avro_json_activity_arguments_v2` et `activity_delivery_release_v1`. Les
   workers de workflow ajoutent `avro_json_workflow_task_responses_v2`.
2. **Vérifiez la réponse** à chaque inscription. Ne demandez des tâches que si
   elle contient `avro_json_strict` avec la même capacité.
3. **Envoyez le `registration_token`** de cette réponse avec chaque requête.
4. **Faites admettre une activité** avec `/admit` avant de l’exécuter.
5. **Renouvelez son bail** toutes les cinq secondes avec `/renew-lease` pendant
   qu’elle s’exécute, à côté de votre code. Dans le nettoyage d’une
   exécution annulée, un bail dure au plus 60 secondes, et moins si le nettoyage se termine avant. Sans ce
   renouvellement, le Server relance l’activité alors qu’elle est encore en
   cours. Envoyez aussi `/heartbeat` si le workflow a fixé un délai de heartbeat.
6. **Lisez toutes les pages de l’historique,** jusqu’à ce que
   `next_history_page_token` soit `null`.
7. **Conservez l’ordre des membres d’une map,** à la lecture comme à l’écriture.
   Ne les triez pas.

Une valeur se présente ainsi, avec un nom pour chaque type :

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Le [format des valeurs](./avro-value-protocol.md) liste les types. Le Server
n’envoie jamais à un tel worker une valeur qu’il ne peut pas lire. La tâche
attend alors un worker avec un SDK, et le
[contrat](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
en liste toutes les raisons.

## JSON dans les SDK {#first-party-sdks}

Les SDK envoient des valeurs binaires. Pour voir des valeurs lisibles dans un
proxy ou un journal, activez JSON dans le SDK et les réglages ci-dessus sur le
Server. Rien ne change dans les données stockées, vous pouvez donc le désactiver
à tout moment.

| SDK | Option |
| --- | --- |
| Go | `AvroJSON: true` dans `client.Config` et `worker.Config` |
| PHP | `avroJson: true` du `Client` |
| Python | `avro_json=True` du `Client` |
| Rust | `.avro_json(true)` sur `Client::builder` |
| TypeScript | `avroJson: true` du `Client` et du `Worker` |
