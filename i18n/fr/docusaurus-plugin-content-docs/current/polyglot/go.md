---
sidebar_position: 6
title: SDK Go (préversion)
description: Découvrez la préversion du SDK Go pour Durable Workflow, son API typée de workflows, d’activités, de signaux, de requêtes de lecture et de mises à jour, et ce qu’elle prend en charge aujourd’hui.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - SDK Go
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - worker Go
  - client de workflow Go
---

# SDK Go (préversion)

:::caution Préversion

Le SDK Go `v0.35.0` est une préversion destinée au développement et à l’évaluation. Son API est figée pour la v1 : les versions ultérieures conservent ces signatures, à l’exception des identifiants documentés comme `Experimental:`. [Passer à la v1](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md) liste les changements depuis la v0.33. Les critères de qualification pour sortir de la préversion sont remplis : le replay entre versions, la récupération complète après les erreurs de décodage et les tests du cycle de vie des workers avec le SDK installé. [Qualification de la préversion](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [Travail restant pour la v1](https://github.com/durable-workflow/sdk-go/issues/245).

:::

Le SDK Go permet d’écrire des workflows, des activités et des workers en Go
selon le même modèle d’exécution durable et le même protocole public que les
autres SDK. Le code de workflow est du Go ordinaire : une structure d’entrée,
un résultat, un `workflow.Context` et des erreurs renvoyées à l’appelant. Le
SDK relit chaque tâche de workflow à partir de l’historique, la compare aux
commandes enregistrées et signale toute dérive par un échec typé.

- Chemin du module : `go.durable-workflow.com/sdk`
- Site de documentation : [go.durable-workflow.com](https://go.durable-workflow.com/)
- Code source : [durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Versions de Go : les deux versions majeures les plus récentes, Go 1.26 et Go 1.27
- Runtime : un Server natif auto-hébergé, ou `dw server:start-dev`, qui
  annonce le protocole worker `1.20`

Consultez l’[index des capacités 2.0](/docs/capabilities/) pour comparer les
SDK. Cette page ne décrit que ce que le SDK Go prend en charge aujourd’hui.

## Paquets {#packages}

| Chemin d’import | Contenu |
| --- | --- |
| `go.durable-workflow.com/sdk` | Références typées (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit` et `ApplicationError`. Le nom du paquet est `durableworkflow` ; les exemples l’importent sous le nom `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Opérations de workflow sûres pour la relecture et `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | Le registre, le `Worker` géré, les utilitaires d’activité et le relecteur hors ligne. |
| `go.durable-workflow.com/sdk/client` | Démarrage d’exécutions et envoi de signaux, de requêtes de lecture, de mises à jour et de demandes d’annulation. Le client n’importe jamais le code du worker. |
| `go.durable-workflow.com/sdk/metrics` | L’interface `Recorder` et les noms de métriques partagés. |
| `go.durable-workflow.com/sdk/payload` | `Codec` et l’interface `Protector` pour la protection des payloads. |
| `go.durable-workflow.com/sdk/payloadcrypto` | Un module distinct avec un trousseau XChaCha20-Poly1305 pour `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | Un module distinct qui adapte un meter OpenTelemetry à `metrics.Recorder`. |
| `go.durable-workflow.com/sdk/workflowtest` | Un module distinct qui démarre un serveur de développement isolé pour les tests. |

Le module principal ne dépend que de la bibliothèque standard de Go. Les
payloads utilisent le format `Value` Avro partagé : un worker Go échange donc
entrées et résultats avec les workers PHP, Python et Rust.

## Installation {#install}

Installez la préversion publiée depuis votre module Go :

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## Exécuter le premier workflow {#run-from-source}

Il vous faut Go 1.26 ou 1.27, `curl` et la
[CLI Durable Workflow](./cli.mdx), qui fournit le serveur de développement. Utilisez la CLI 2.17.0 pour
cet exemple. Démarrez le serveur dans
un premier terminal avec un fichier de jeton privé :

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

Dans un deuxième terminal, ouvrez un répertoire vide. Remplacez `PORT` par le port annoncé par le serveur et `/path/to/workdir` par le répertoire affiché dans le premier terminal :

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

L’exemple enregistre un worker Go, démarre une exécution, termine sa tâche de
workflow et affiche `Hello, Durable Workflow!`.

Le [guide de démarrage rapide du dépôt](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow) explique aussi comment exécuter l’exemple depuis une copie locale du dépôt.

## Nommer les workflows et les activités {#typed-references}

Chaque workflow, activité, signal, requête de lecture et mise à jour possède
un nom wire explicite, lié à ses types Go par une référence typée. Les noms ne
proviennent jamais des symboles de fonction Go : renommer une fonction ne
modifie donc pas l’historique. Un workflow ou une activité écrit avec un autre
SDK s’appelle par le même nom.

Le SDK supprime les caractères aux extrémités des noms selon les règles du Server avant de les transmettre.

```go
package orders

import dw "go.durable-workflow.com/sdk"

type OrderInput struct {
	OrderID string
}

type ChargeInput struct {
	OrderID string
}

type Approval struct {
	Approved bool
}

var (
	ProcessOrder = dw.Workflow[OrderInput, string]("orders.process")
	ChargeCard   = dw.Activity[ChargeInput, string]("orders.charge")
	Approve      = dw.Signal[Approval]("orders.approve")
	Status       = dw.Query[dw.Unit, string]("orders.status")
	SetNote      = dw.Update[Note, string]("orders.set-note")
)

type Note struct {
	Text string
}
```

Chaque entrée est une seule structure. Utilisez `dw.Unit` lorsqu’une opération
ne prend aucune entrée ou ne renvoie aucun résultat.

## Workflows {#workflows}

Un workflow est une fonction qui reçoit un `workflow.Context` et la structure
d’entrée. Les opérations durables sont des fonctions du paquet `workflow` :

| Opération | Comportement |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | Planifie une activité distante et attend son résultat typé. |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Définit la file d’attente, les délais et la politique de nouvelle tentative pour cet appel d’activité. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Démarre un workflow enfant dans la file du parent et attend son résultat typé. |
| `workflow.Sleep(ctx, duration)` | Attend sur un temporisateur durable. La durée est un nombre entier positif de secondes. |
| `workflow.AwaitSignal(ctx, ref)` | Attend la prochaine entrée d’un signal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Attend qu’un prédicat sur l’état du workflow soit vrai, avec un délai d’expiration facultatif. |
| `workflow.SideEffect(ctx, callback)` | Enregistre une seule fois une valeur non déterministe et la réutilise lors de la relecture. |
| `workflow.Patched(ctx, changeID)` | Rejoue une décision de patch enregistrée. L’activation progressive exige un serveur natif qui négocie le protocole 1.24. |
| `workflow.ContinueAsNew(ctx, input)` | Clôt l’exécution et démarre une nouvelle exécution du même workflow sur la même file. |
| `ctx.Now()` | Renvoie l’heure du workflow issue de la relecture. |
| `workflow.WithValue(ctx, key, value)` | Associe une valeur propre au workflow, lisible par les gestionnaires de signal et de mise à jour. |

```go
package orders

import (
	"time"

	"go.durable-workflow.com/sdk/workflow"
)

func processOrder(ctx workflow.Context, input OrderInput) (string, error) {
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	if !approval.Approved {
		return "rejected", nil
	}
	if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID})
}
```

Renvoyez immédiatement l’erreur de chaque opération durable. Le SDK s’en sert
pour suspendre le workflow sur l’opération et le reprendre à la tâche suivante.

Le code de workflow doit respecter le déterminisme. Lisez l’heure avec
`ctx.Now()`, générez les valeurs aléatoires dans `workflow.SideEffect` et
effectuez les entrées/sorties dans des activités. Ne démarrez pas de
goroutines, n’utilisez pas de canaux ni de `select` entre des opérations
durables et ne lisez pas l’horloge système. Le worker gère les goroutines de
chaque tâche de workflow et relit la tâche à froid à partir de l’historique.

`AwaitCondition` prend une `Key` stable, une `Revision` qui change lorsque le
comportement de relecture du prédicat change, et un `Timeout` facultatif en
secondes entières. Elle renvoie `false` lorsque le délai expire avant que le
prédicat ne devienne vrai. Les gestionnaires de signal enregistrés avec
`worker.RegisterSignal` s’exécutent avant chaque réévaluation :

```go
type approvedKey struct{}

func waitForApproval(ctx workflow.Context, _ dw.Unit) (bool, error) {
	approved := false
	ctx = workflow.WithValue(ctx, approvedKey{}, &approved)
	return workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approved })
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvedKey{}).(*bool) = input.Approved
	return nil
}
```

Les groupes parallèles et la sélection de la première complétion sont partiellement pris en charge. Consultez [Pas encore pris en charge](#not-yet-supported) pour les limites restantes.

## Activités {#activities}

Depuis Native Server 3.35.0, les activités distantes nouvellement planifiées sans délai start-to-close, schedule-to-close ou de heartbeat disposent d’une heure par tentative. Consultez les [règles de délai et le paramètre de namespace](./activity-options.md#default-remote-activity-deadline).

Une activité est une fonction Go ordinaire qui reçoit un `context.Context` et
une structure d’entrée. Elle peut effectuer des entrées/sorties, appeler
d’autres services et bloquer.

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **Battements de cœur.** `worker.RecordActivityHeartbeat` signale la
  progression et renouvelle le bail de la tâche lorsque le Server annonce le
  renouvellement de bail. L’échéance d’exécution de la tentative reste fixe.
  Elle renvoie `worker.ErrActivityHeartbeatUnavailable` lorsque le contexte
  n’a pas d’émetteur de battements de cœur, par exemple hors d’un callback
  d’activité, et `worker.ErrActivityHeartbeatTooLarge` lorsque la progression
  dépasse la limite de payload annoncée.
- **Annulation et échéances.** Le contexte de l’activité prend fin lorsque la
  tentative s’arrête. `context.Cause(ctx)` en indique la raison :
  `worker.ErrActivityCancelled` lorsque le Server annule la tentative,
  `worker.ErrActivityWorkerLost` lorsque le Server refuse la revendication du
  worker, `worker.ErrWorkerShutdown` lorsque le worker s’arrête, ou une
  `*worker.ActivityTimeoutError` avec le `Kind` du délai expiré.
- **Nouvelles tentatives et délais.** Utilisez `workflow.CallActivityWithOptions(ctx, ref, input, options)` pour définir la file d’attente, les délais et la politique de nouvelle tentative. Les délais et les intervalles entre les tentatives sont exprimés en secondes entières.

## Enregistrer et exécuter un worker {#worker}

Associez chaque référence à son gestionnaire dans un `worker.Registry`, puis
exécutez un `worker.Worker` sur une file de tâches. Avant que le worker ne
commence à interroger le Server, l’enregistrement refuse les noms wire
invalides, les entrées qui ne sont pas des structures, les gestionnaires nil,
les noms en double et les collisions d’alias. Une erreur de collision nomme
les deux sites d’enregistrement.

Le SDK Go ne lit aucune variable d’environnement. Les exemples ci-dessous lisent
les [noms communs à tous les SDK](./sdk-environment.md) et transmettent les valeurs.

```go
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterSignal(&registry, ProcessOrder, Approve, func(workflow.Context, Approval) error { return nil }); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, ChargeCard, chargeCard); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint:        os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:           os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue:       "orders",
		WorkerID:        "orders-worker-1",
		ShutdownTimeout: 20 * time.Second,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}
```

`Run` enregistre le worker, interroge les tâches de workflow, d’activité et de
requête de lecture, et rend la main une fois le worker vidé et désenregistré.
Il exécute simultanément jusqu’à `MaxConcurrentWorkflowTasks` tâches de
workflow et `MaxConcurrentActivityTasks` tâches d’activité (10 chacune par
défaut ; indiquez 1 pour une exécution séquentielle). Chaque type garde une
interrogation longue ouverte et réclame la tâche suivante pendant que les
précédentes s’exécutent : les gestionnaires d’activité doivent donc pouvoir
être utilisés de façon concurrente. Lorsque `ctx` prend fin ou que
`Stop(ctx)` est appelé, le worker cesse d’interroger le Server, accorde
`ShutdownTimeout` (20 secondes par défaut) aux tâches en cours avant de les
annuler avec `worker.ErrWorkerShutdown`, attend leurs rapports, puis se
désenregistre. Un worker ne s’exécute qu’une seule fois.

`Config` accepte aussi `Namespace` (par défaut `default`), un
`HTTPClient`, un `Logger` (`*slog.Logger`), un recorder `Metrics` et
`WorkflowWarningAfter`, qui journalise un avertissement lorsque le code de
workflow s’exécute plus de cinq secondes sans atteindre une opération durable.

Réutiliser un `WorkerID` remplace la barrière de l’incarnation précédente
dans le même espace de noms. Pour les scripts et les tests,
`worker.Register` renvoie une `Registration` dont les méthodes
`RunOneWorkflow`, `RunOneActivity` et `RunOneQuery` traitent chacune une
tâche, et `Deregister` la libère.

Utilisez `worker.RegisterWorkflowWithOptions` avec
`WorkflowRegistrationOptions{Revision: ...}` pour attribuer à un workflow
une révision de relecture définie par l’auteur. Les mêmes options portent
`Aliases`. Conservez la révision
lorsqu’un build équivalent déplace ou recompile le workflow, et changez-la
après une modification volontaire de son comportement de relecture.

## Démarrer un workflow avec le client {#client}

```go
sdk, err := client.New(client.Config{
	Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
})
if err != nil {
	return err
}
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID: "order-1042",
	TaskQueue:  "orders",
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
result, err := handle.Result(ctx)
```

`client.Start` renvoie un `*client.Handle` pour l’exécution sélectionnée, avec
son `WorkflowID` et son `RunID`. `Result` attend la clôture de l’exécution et
décode le résultat typé. `client.Config` accepte aussi `Namespace`,
`HTTPClient`, `Logger` et `Metrics`. Lorsque `HTTPClient` est omis, le client
refuse les redirections.

Pour démarrer un workflow par son nom, par exemple un workflow enregistré par
un autre SDK, utilisez `sdk.StartNamed(ctx, name, options, arguments...)`, qui
renvoie un `*client.Handle[any]`.

## Signaux {#signals}

Déclarez un signal sur son workflow avec `worker.RegisterSignal` pour que le
Server l’accepte, puis envoyez-le depuis le client :

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

Dans le code de workflow, `workflow.AwaitSignal` renvoie directement la
prochaine entrée. Un gestionnaire de signal enregistré pour une attente
`AwaitCondition` s’exécute de manière synchrone avec les valeurs du workflow
et ne peut pas lancer d’opérations durables.

## Requêtes de lecture {#queries}

Les requêtes de lecture Go nécessitent Native Server 3.30.0 ou une version
ultérieure. Le worker a besoin de l’horloge de replay transmise avec les tâches
de requête. Le serveur de développement de la CLI 2.16.0 et des versions
ultérieures la transmet. Le serveur de développement de la CLI 2.15.0 et des
versions antérieures répond par HTTP 409 (`query_rejected`) aux requêtes de
lecture Go.

Enregistrez un gestionnaire de requête de lecture avec `worker.RegisterQuery`
et appelez-le avec `client.Query` :

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

Le worker relit l’historique de l’exécution avant d’appeler le gestionnaire,
et le `workflow.ReadOnlyContext` du gestionnaire renvoie l’heure de cet
historique via `Now()`. Il transporte aussi les valeurs propres au workflow
définies avec `workflow.WithValue` à ce point de l’historique : une requête de
lecture peut donc lire l’état que le workflow conserve en mémoire.

## Mises à jour {#updates}

Un gestionnaire de mise à jour s’exécute à une attente durable enregistrée,
hérite de l’horloge et des valeurs du workflow, et renvoie un résultat typé. Il
ne peut pas lancer d’opérations durables. S’il renvoie une erreur, rien n’est
enregistré et la relecture suivante abandonne ses modifications en mémoire.
Dans cet exemple, le workflow a stocké un `*string` sous `noteKey{}` avec
`workflow.WithValue`.

```go
type noteKey struct{}

err := worker.RegisterUpdate(&registry, ProcessOrder, SetNote,
	func(ctx workflow.Context, input Note) (string, error) {
		*ctx.Value(noteKey{}).(*string) = input.Text
		return "saved", nil
	})
```

```go
update, err := client.StartUpdate(ctx, handle, SetNote, Note{Text: "gift wrap"}, client.UpdateOptions{})
if err != nil {
	return err
}
result, err := update.Result(ctx)
```

`StartUpdate` attend l’admission et renvoie un `*client.UpdateHandle` avec
l’`UpdateID` et le `RequestID` qui identifie la soumission d’une tentative à
l’autre. Définissez `UpdateOptions.RequestID` pour le choisir vous-même.
`Result` lit le résultat sans soumettre à nouveau la mise à jour, y compris
après un continue-as-new de l’exécution.

Si une requête échoue, `*client.UpdateRequestError` conserve le `RequestID`
afin que vous puissiez retenter la même soumission. Une mise à jour en échec
renvoie `*client.UpdateFailedError` avec `FailureID` et `FailureMessage`.
Lorsque le worker ne parvient pas à décoder l’entrée d’une nouvelle mise à
jour, il fait échouer cette mise à jour avec `update_argument_decode_failed`
avant d’appeler le gestionnaire, et l’exécution continue.

## Annulation {#cancellation}

Demandez l’annulation coopérative d’une exécution sélectionnée depuis le
client :

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
})
```

Le reçu contient le `RequestID`, `RequestedAt`, `CleanupDeadline` et un
indicateur `Duplicate` pour une demande répétée. Un worker qui exécute des
workflows accepte l’annulation coopérative sur Native Server 3.42.0 et versions
ultérieures, qui annonce `workflow_cancellation_turn_release`. Un worker qui
exécute aussi des activités a également besoin de
`activity_cancellation_acknowledgement`. Dans le code de workflow, une attente
durable sur une activité, un workflow enfant, une condition, un temporisateur
ou un signal renvoie alors une `*workflow.CancellationError`. Effectuez le
nettoyage nécessaire et renvoyez cette erreur. Définissez `CancellationPolicy`
dans `workflow.ActivityOptions` ou `workflow.ChildWorkflowOptions` pour choisir
si le workflow attend l’arrêt de l’activité ou de l’enfant. Les activités
observent l’annulation via `worker.ErrActivityCancelled`.

Pour arrêter une exécution immédiatement et sans nettoyage, forcez son arrêt :

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

L’exécution se termine avec le statut `terminated`, et `receipt.CommandID`
identifie la commande du serveur. Le motif est facultatif, jusqu’à
1000 caractères. Une exécution déjà terminée est refusée avec une
`*client.Error` dont le `Code` vaut `run_not_active`, et une exécution qui
n’est plus l’exécution courante avec `historical_run_command_rejected`.

## Erreurs {#errors}

- **Échecs d’activité.** Renvoyez une `*dw.ApplicationError` pour contrôler la
  façon dont un échec franchit les frontières de processus. Son `Type`, son
  `Message`, son indicateur `NonRetryable` et ses `Details` sont transmis au
  Server, et `Cause` reste accessible à `errors.Is` et `errors.As` dans le
  processus. `NonRetryable` est respecté à n’importe quel niveau d’une chaîne
  d’enveloppement. Les autres erreurs sont signalées avec le type
  `GoActivityFailure`.
- **Résultats d’activité.** Dans le code du workflow, utilisez `errors.As` pour lire un échec définitif ou un dépassement de délai enregistré sous la forme d’une `*dw.ActivityError`. Pour une erreur applicative, `Cause` contient le type portable, le message, l’indicateur de nouvelle tentative et les détails décodés. Un dépassement de délai renseigne `TimeoutKind` et laisse `Cause` à `nil`. Pour une erreur applicative, utilisez `errors.As` avec une cible de type `*dw.ApplicationError`.
- **Erreurs de workflow.** Une erreur renvoyée par un workflow fait échouer
  l’exécution. Une `*dw.ApplicationError` présente à n’importe quel niveau de
  la chaîne d’enveloppement fournit le type, le message, la décision de
  nouvelle tentative et les détails de l’échec. Toute autre erreur fait
  échouer l’exécution avec le type `GoWorkflowFailure` et le texte de
  l’erreur. Une panique ou une divergence de relecture fait échouer la tâche
  de workflow, et non l’exécution : l’exécution reste ouverte et un worker
  corrigé peut la reprendre. Avant la v0.34.0, une erreur renvoyée autre
  qu’une `ApplicationError` ne faisait échouer que la tâche.
- **Dérive de relecture.** `*worker.ShapeMismatch` indique la commande écrite
  et la commande enregistrée, la séquence d’historique, la ligne de code
  source et une `Reason` stable, comme `recorded_command_mismatch`,
  `recorded_command_detail_mismatch`, `timer_delay_mismatch` ou
  `activity_identity_mismatch`. Les payloads impossibles à décoder pendant la
  relecture produisent `payload_type_mismatch` avec la séquence d’historique
  enregistrée.
- **Erreurs du client.** Les requêtes en échec renvoient `*client.Error` avec
  `Operation`, `Endpoint`, `Code`, `StatusCode` et un éventuel
  `RetryAfterSeconds`. `Result` renvoie une `*client.Error` dont le `Code` vaut
  `failed`, `cancelled` ou `terminated` lorsque l’exécution ne s’est pas
  terminée avec succès.
- **Erreurs d’enregistrement.** `*worker.RegistrationError` nomme les sites
  d’enregistrement en conflit.

## Relecture {#replay}

Relisez l’historique exporté avec le code actuel avant de déployer une
modification de workflow. Exportez une exécution avec
`dw workflow:history-export` ou `workflowtest`, puis relisez un répertoire
d’exports :

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	return err
}
root, err := os.OpenRoot("testdata/histories")
if err != nil {
	return err
}
defer root.Close()
if err := worker.ReplayDirectory(ctx, &registry, root.FS()); err != nil {
	return err
}
```

`worker.ReplayExport` relit un export d’historique natif. Le relecteur hors
ligne utilise le même comparateur de commandes et le même registre que le
worker actif, et `ReplayOptions.MaxBundleBytes` limite la taille de l’export.

## Métriques et journalisation {#metrics}

Affectez un `metrics.Recorder` à `client.Config.Metrics` et à
`worker.Config.Metrics`. Il reçoit les compteurs partagés du
client et du worker, ainsi que les histogrammes en secondes :

- `durable_workflow_client_requests` et
  `durable_workflow_client_request_duration_seconds`, étiquetés avec `method`,
  `route`, `plane`, `status_code` et `outcome`
- `durable_workflow_worker_polls`,
  `durable_workflow_worker_poll_duration_seconds`,
  `durable_workflow_worker_tasks` et
  `durable_workflow_worker_task_duration_seconds`, étiquetés avec
  `task_kind`, `task_queue` et `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds`, étiqueté avec
  `task_kind` et `task_queue`

Les routes sont des modèles bornés, comme
`/workflows/{workflow_id}/runs/{run_id}`. Limitez le nombre de noms de files
de tâches pour maîtriser la cardinalité des étiquettes. Laissez `Metrics` à
nil pour désactiver l’enregistrement. Le module `otel` fournit `NewRecorder`
pour un meter OpenTelemetry.

Le client et le worker acceptent un `*slog.Logger`. Les journaux d’échec de
tâche du worker contiennent l’identité de la tâche et un code d’échec typé,
mais pas le texte de l’erreur, qui pourrait contenir des valeurs de payload.

## Tester avec un serveur de développement {#testing}

Le module `workflowtest` démarre pour chaque test un serveur de développement
`dw` isolé et de version fixée, avec un port de bouclage libre, ses propres
données SQLite et un nouveau jeton :

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` capture une exécution sous
forme d’export d’historique pour `worker.ReplayExport`.

## Pas encore pris en charge {#not-yet-supported}

La préversion ne fournit pas encore :

- les groupes parallèles de workflows enfants, ni les groupes mixtes ou
  imbriqués. `workflow.Parallel` regroupe des activités, des temporisateurs ou
  des attentes de condition d’un seul type, et `workflow.All` regroupe des
  activités préparées.
- la sélection de la première complétion autre qu’un future d’activité contre
  un future de temporisateur dans `workflow.Select`
- les groupes parallèles ou la sélection dans un workflow qui a des
  gestionnaires de mise à jour ou qui reçoit une annulation
- les activités locales
- un utilitaire de compensation de saga. Interceptez l’erreur de l’activité ou
  du workflow enfant et exécutez vous-même les compensations.
- le signal-with-start, ni l’envoi d’un signal à un autre workflow depuis le
  code de workflow
- les opérations de service entre espaces de noms
- les opérations de liste, de redrive et d’utilisation des versions dans le
  client
- le déchargement automatique vers un stockage externe des payloads. Appelez
  `Offload` sur un signal ou une mise à jour préparés pour stocker son entrée.
- les spans de traçage intégrés pour les tâches et les tentatives.
  `Config.StartWorkflowTrace` transmet le contexte de trace de la
  réclamation d’un workflow à votre propre traceur.
- les flux de workflow, les planifications, les sessions de worker et
  l’exécution sticky

Chaque fonctionnalité est ajoutée à ce guide lorsqu’elle est disponible sur la
branche principale du SDK.

## Intégration Laravel Go {#laravel-go}

La [version préliminaire de l’intégration Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0) connecte une application Laravel Go à Durable Workflow. Elle nécessite Go 1.27 ou une version ultérieure. Créez une application, prévisualisez les modifications de l’installateur, puis appliquez-les.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

L’installateur enregistre le paquet et crée une fonction `durable.Register` pour vos workflows et activités. Ajoutez-y vos gestionnaires et [configurez la base de données de l’application Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Démarrez le serveur local Durable Workflow dans un terminal.

```sh
dw server:start-dev
```

Dans un second terminal, démarrez Laravel depuis le répertoire de l’application.

```sh
laravel dev
```

L’intégration lit les [variables d’environnement communes aux SDK](./sdk-environment.md). Laravel démarre le worker et le recharge lorsque le code Go change. À l’arrêt, le worker cesse d’interroger la file et laisse aux tâches en cours le temps de se terminer. La file de tâches par défaut est `default`. Consultez la [configuration manuelle](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup) et l’[exemple d’approbation](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval) pour les identifiants locaux, l’initialisation personnalisée et les gestionnaires de requêtes.

Utilisez un lien de signal signé pour les demandes d’approbation envoyées par e-mail. L’ouverture du lien affiche un formulaire de confirmation. Si le formulaire est envoyé plusieurs fois, un seul signal est enregistré pour l’exécution sélectionnée. [Liens de signal signés](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## Pour aller plus loin

- [Site du SDK Go](https://go.durable-workflow.com/)
- [Code source et README du SDK Go](https://github.com/durable-workflow/sdk-go)
- [Index des capacités 2.0](/docs/capabilities/)
- [Protocole worker](./worker-protocol.md)
- [Protocole Avro Value](./avro-value-protocol.md)
- [Neutralité des SDK](/docs/sdk-neutrality/)
