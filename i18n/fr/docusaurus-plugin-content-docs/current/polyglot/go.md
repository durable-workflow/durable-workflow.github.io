---
sidebar_position: 6
title: SDK Go
description: Utilisez le SDK Go pour Durable Workflow, son API typée de workflows, d’activités, de signaux, de requêtes de lecture et de mises à jour, et ce qu’il prend en charge aujourd’hui.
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

# SDK Go {#go-sdk}

Le SDK Go `%%artifact.goModuleVersion%%` est la version stable actuelle
([notes de publication](%%artifact.goReleaseUrl%%)). Vous migrez depuis la v0 ?
[Passer à la v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
liste les changements depuis la v0.33.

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

Consultez [Ce que prend en charge chaque SDK](/docs/capabilities/) pour comparer
les SDK. Cette page ne décrit que ce que le SDK Go prend en charge aujourd’hui.

## Paquets {#packages}

| Chemin d’import | Contenu |
| --- | --- |
| `go.durable-workflow.com/sdk` | Références typées (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit`, les erreurs portables (`ApplicationError`, `ActivityError`, `ChildWorkflowError`) et les chaînes typées `RunStatus`, `ClosedReason` et `TimeoutKind`. Le nom du paquet est `durableworkflow` ; les exemples l’importent sous le nom `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Opérations de workflow sûres pour la relecture, futures, groupes parallèles, sélection et `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | Le registre, le `Worker` géré, les utilitaires d’activité, le relecteur hors ligne et l’exécuteur de tests en processus. |
| `go.durable-workflow.com/sdk/worker/interop` | Adaptateurs expérimentaux qui relisent des historiques enregistrés par un autre SDK. |
| `go.durable-workflow.com/sdk/client` | Démarrage et sélection d’exécutions, description de celles-ci et lecture de leur historique, envoi de signaux, de requêtes de lecture, de mises à jour, d’annulations et de terminaisons, lecture et écriture des flux de workflow, découverte du Server et administration des planifications et des espaces de noms. Le client n’importe jamais le code du worker. |
| `go.durable-workflow.com/sdk/payload` | `Codec` et l’interface `Protector` pour la protection des payloads. |
| `go.durable-workflow.com/sdk/avro` | Le codec Avro `Value` partagé et sa correspondance avec les valeurs Go. |
| `go.durable-workflow.com/sdk/metrics` | L’interface `Recorder`, `NoopRecorder` et les noms de métriques partagés. |
| `go.durable-workflow.com/sdk/tracecontext` | L’ajout d’un trace parent W3C à une requête du client. |

Le module principal ne dépend que de la bibliothèque standard de Go. Ces
modules distincts ont leurs propres versions :

| Module | Dernière version | Contenu |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | Démarre un serveur de développement isolé pour les tests. |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | Un trousseau XChaCha20-Poly1305 pour `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | Adapte un meter OpenTelemetry à `metrics.Recorder` et crée des spans de tâches et de tentatives. |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | L’analyseur vet `workflowcheck`, qui détecte le code de workflow incompatible avec la relecture. |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | L’[intégration Laravel Go](#laravel-go). |

Les payloads utilisent le format `Value` Avro partagé : un worker Go échange
donc entrées et résultats avec les workers PHP, Python, Rust et TypeScript. Les structures
sont encodées comme des tables indexées par leurs balises de structure `json`,
avec les mêmes règles de champs que `encoding/json`. `avro.Marshal`,
`avro.Unmarshal` et `avro.ValueOf` exposent la même correspondance.

Depuis v1.16.0, le décodeur Avro binaire applique les limites que partagent
tous les SDK Durable Workflow. Un payload se décode en 1 048 576 valeurs au
plus, chaque valeur et chaque clé de map comptant une fois ; au-delà, il est
refusé avec `avro_value_limit_exceeded`. Un bloc de tableau ou de map qui
déclare plus d’éléments qu’il ne reste d’octets dans la trame est refusé avec
`avro_block_count_exceeds_input` avant toute allocation, et l’imbrication reste
plafonnée à 1 024 niveaux. `avro.DecodeOptions{MaxValues, MaxDepth}` fixe les
limites d’un décodage, et `payload.Codec.DecodeOptions` celles d’un client,
d’un worker ou d’une relecture hors ligne. `MaxDepth` ne peut qu’abaisser le
plafond d’imbrication, et une limite plus basse refuse aussi les payloads déjà
enregistrés dans les historiques.

## Installation {#install}

Installez la version publiée depuis votre module Go :

```sh
%%artifact.goGetCommand%%
```

## Exécuter le premier workflow {#run-from-source}

Vous découvrez Durable Workflow ? Commencez par le
[démarrage rapide](/docs/quickstart/#choose-one-language). Il démarre un Server
et exécute un programme Go complet en quelques minutes.
[Votre deuxième workflow](/docs/second-workflow/) ajoute ensuite des relances,
un signal, un redémarrage du worker et une modification du code.

Un worker Go a besoin d’un `WorkerID`. Donnez à chaque processus le sien, et
conservez-le quand le processus redémarre. Deux processus ne peuvent pas
tourner en même temps avec le même identifiant.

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Définit la file d’attente, les délais, la politique de nouvelle tentative et la politique d’annulation pour cet appel d’activité. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Démarre un workflow enfant dans la file du parent et attend son résultat typé. |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | Démarre un workflow enfant avec un identifiant de workflow, une file de tâches, une politique de nouvelle tentative, des délais, et des politiques d’annulation et de clôture du parent. Consultez [Options de workflow enfant](#child-options) et [Annulation](#cancellation). |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | Appelle une opération de service, généralement dans un autre espace de noms, et attend son résultat typé. Consultez [Opérations de service](#service-operations). |
| `workflow.Sleep(ctx, duration)` | Attend sur un temporisateur durable. La durée est un nombre entier positif de secondes. |
| `workflow.AwaitSignal(ctx, ref)` | Attend la prochaine entrée d’un signal. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Attend qu’un prédicat sur l’état du workflow soit vrai, avec un délai d’expiration facultatif. |
| `workflow.SideEffect(ctx, callback)` | Enregistre une seule fois une valeur non déterministe et la réutilise lors de la relecture. |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | Enregistre comme effet de bord un `int64` aléatoire ou un UUID version 4 en minuscules. |
| `workflow.Patched(ctx, changeID)` | Rejoue une décision de patch enregistrée. L’activation progressive exige un serveur natif qui négocie le protocole 1.24. |
| `workflow.DeprecatePatch(ctx, changeID)` | Conserve le marqueur de version à l’emplacement d’un patch après la suppression de l’ancienne branche. |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | Renvoie la version d’un point de changement : `maxSupported` la première fois qu’une exécution l’atteint, la version enregistrée lors de la relecture, et `workflow.DefaultVersion` pour une exécution qui l’a franchi avant l’existence du marqueur. Consultez [Versions par plage](../features/versioning.md#get-version). |
| `workflow.ContinueAsNew(ctx, input)` | Clôt l’exécution et démarre une nouvelle exécution du même workflow sur la même file. |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | Continue sous un autre type de workflow, sur une autre file de tâches ou sur le build promu de la file. Consultez [Continuer dans une nouvelle exécution](../features/continue-as-new.md). |
| `workflow.GetHistoryBudget(ctx)` | Enregistre comme effet de bord le budget d’historique que le Server attribue à l’exécution, afin qu’une boucle puisse continuer dans une nouvelle exécution quand le Server le recommande. Consultez [Budget d’historique](../features/continue-as-new.md#history-budget). |
| `workflow.UpsertMemo(ctx, entries)`, `workflow.UpsertSearchAttributes(ctx, updates...)` | Fusionnent des entrées dans le mémo ou les attributs de recherche de l’exécution. Consultez [Mémo et attributs de recherche](#memo-and-search-attributes). |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`, `workflow.ReceiveMessage(ctx, ref)` | Attendent les prochains messages d’un flux de messages entrant. Consultez [Flux de messages](#message-streams). |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | Exécutent ensemble un groupe d’attentes durables. Consultez [Groupes parallèles et futures](#parallel-groups) et [Sélection du premier achèvement](#selection). |
| `workflow.AppendStream`, `workflow.CloseStream`, `workflow.FailStream` | Émettent vers les flux de sortie nommés de l’exécution. Consultez [Flux de workflow](#workflow-streams). |
| `ctx.Now()` | Renvoie l’heure du workflow issue de la relecture. |
| `ctx.Logger()` | Renvoie le `*slog.Logger` du worker avec l’identité de l’exécution et de la tâche. Il ignore les enregistrements pendant la relecture de l’historique. |
| `ctx.WorkflowID()` | Renvoie l’identifiant de l’instance de workflow. Chaque exécution de l’instance, y compris chaque exécution suivante issue d’un continue-as-new, a le même identifiant de workflow. |
| `ctx.RunID()` | Renvoie l’identifiant de l’exécution en cours. Une exécution suivante issue d’un continue-as-new reçoit un nouvel identifiant d’exécution. |
| `workflow.WithValue(ctx, key, value)` | Associe une valeur propre au workflow, lisible par les gestionnaires de signal, de mise à jour et de requête de lecture. |
| `ctx.ReadOnly()` | Renvoie un `workflow.ReadOnlyContext` avec la même horloge, les mêmes valeurs, le même identifiant de workflow et le même identifiant d’exécution. |

`ctx.WorkflowID()` et `ctx.RunID()` proviennent de la tâche que le Server
envoie pour l’exécution, si bien que chaque relecture de l’exécution voit les
mêmes valeurs. Les gestionnaires de requête de lecture et de mise à jour les
lisent avec les mêmes méthodes sur `workflow.ReadOnlyContext`. Les deux sont
vides en dehors d’une exécution de workflow, par exemple dans un contexte
construit par un test unitaire.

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
	return workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
		workflow.ActivityOptions{
			StartToCloseTimeout: 30 * time.Second,
			RetryPolicy: &workflow.ActivityRetryPolicy{
				MaxAttempts: 5,
				Backoff:     []time.Duration{2 * time.Second},
			},
		})
}
```

Donnez à chaque activité une limite de temps et une politique de relance, comme
ci-dessus. Sans politique, elle n’est tentée qu’une fois, et un seul échec ou la
perte d’un worker met fin au workflow. Consultez
[Options d’activité selon le SDK](../defining-workflows/activities.md#options).

Renvoyez immédiatement l’erreur de chaque opération durable. Le SDK s’en sert
pour suspendre le workflow sur l’opération et le reprendre à la tâche suivante.

Le code de workflow doit respecter le déterminisme. Lisez l’heure avec
`ctx.Now()`, générez les valeurs aléatoires avec `workflow.RandomInt64`,
`workflow.RandomUUID` ou `workflow.SideEffect`, et effectuez les
entrées/sorties dans des activités. La relecture renvoie la valeur
enregistrée, mais une tâche de workflow retentée avant sa validation peut en
générer une nouvelle. Ne démarrez pas de goroutines, n’utilisez pas de canaux
ni de `select` entre des opérations durables et ne lisez pas l’horloge
système. Le worker gère les goroutines de chaque tâche de workflow et relit la
tâche à froid à partir de l’historique. L’[analyseur `workflowcheck`](#workflowcheck)
détecte les violations courantes.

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

### Options de workflow enfant {#child-options}

`workflow.ChildWorkflowOptions` définit l’identifiant de workflow, la file de
tâches, les nouvelles tentatives et les délais de l’enfant, ainsi que ses
politiques d’annulation et de clôture du parent :

```go
receipt, err := workflow.CallChildWorkflowWithOptions(ctx, ChargeOrder, order,
	workflow.ChildWorkflowOptions{
		WorkflowID:       "charge-" + order.ID,
		TaskQueue:        "payments",
		RetryPolicy:      &workflow.ChildWorkflowRetryPolicy{MaxAttempts: 3, Backoff: []time.Duration{10 * time.Second}},
		ExecutionTimeout: time.Hour,
		RunTimeout:       10 * time.Minute,
		TimeoutCleanup:   time.Minute,
	})
```

- `WorkflowID` remplace l’identifiant attribué par le Server. Il exige un
  Server qui annonce `child_workflow_explicit_id` ; sinon, la tâche de
  workflow échoue avec `child_workflow_explicit_id_unavailable` avant tout
  envoi. Un identifiant que détient un autre workflow de l’espace de noms,
  ouvert ou clos, amène le Server à refuser l’achèvement avec
  `child_workflow_id_unavailable`, et la tâche relancée rencontre le même
  conflit : utilisez donc des identifiants propres à l’appel.
- `TaskQueue` exécute l’enfant sur une autre file. Vide, il utilise la file du
  parent.
- `RetryPolicy` démarre une nouvelle exécution de l’enfant après une exécution
  échouée, jusqu’à `MaxAttempts` exécutions, en attendant les durées `Backoff`
  entre les exécutions. Le parent ne voit que le résultat de la dernière
  exécution.
- `ExecutionTimeout` borne l’enfant à travers les nouvelles tentatives et les
  exécutions continue-as-new, et `RunTimeout` borne chaque exécution. Un
  enfant qui dépasse son délai fait échouer l’appel du parent avec une
  `*dw.ChildWorkflowError`.
- `TimeoutCleanup` réserve du temps de nettoyage avant le délai strict de
  l’enfant, comme `client.StartOptions.TimeoutCleanup` le fait pour un
  démarrage. Il exige un délai et un Server qui annonce `timeout_cleanup` ;
  sinon, la tâche de workflow échoue avec `timeout_cleanup_unavailable`.

Les options s’appliquent aussi à `workflow.PrepareChildWorkflowWithOptions`,
et donc aux enfants de `workflow.Parallel`, `workflow.All` et
`workflow.Select`. Consultez
[Workflows enfants](../features/child-workflows.md#child-options).

### Mémo et attributs de recherche {#memo-and-search-attributes}

Le code de workflow modifie le mémo de son exécution avec `workflow.UpsertMemo`
et ses attributs de recherche avec `workflow.UpsertSearchAttributes` :

```go
if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "shipped", "draft": nil}); err != nil {
	return "", err
}
if err := workflow.UpsertSearchAttributes(ctx,
	workflow.SearchAttributeKeyword("Stage", "shipped"),
	workflow.SearchAttributeDatetime("ShippedAt", ctx.Now()),
	workflow.RemoveSearchAttribute("Attempts"),
); err != nil {
	return "", err
}
```

Chaque upsert fusionne avec ce que l’exécution possède déjà. Une valeur de
mémo `nil` et `workflow.RemoveSearchAttribute` suppriment une clé. Chaque
attribut de recherche indique son type par son constructeur :
`SearchAttributeString`, `SearchAttributeKeyword`,
`SearchAttributeKeywordList`, `SearchAttributeInt`, `SearchAttributeFloat`,
`SearchAttributeBool` ou `SearchAttributeDatetime`. Un upsert n’attend pas : il
rejoint l’achèvement de la tâche de workflow et est enregistré comme
`MemoUpserted` ou `SearchAttributesUpserted`. La relecture compare chaque
upsert à celui qui a été enregistré et échoue avec `memo_update_mismatch`,
`search_attribute_value_mismatch` ou `search_attribute_type_mismatch` lorsqu’ils
diffèrent. Le worker enregistre `memo_upserts` et `typed_search_attributes` là
où le Server les annonce (Native 3.71.0) ; sans eux, un upsert fait échouer la
tâche de workflow. Les versions antérieures à v1.20.0 ne peuvent pas relire un
historique contenant ces événements. Consultez [Mémo](../features/memo.md) et
[Attributs de recherche](../features/search-attributes.md).

## Groupes parallèles et futures {#parallel-groups}

`workflow.Parallel` exécute les branches dans l’ordre où elles sont écrites
jusqu’à leurs attentes durables, attend que chaque attente soit terminée, puis
reprend les branches et renvoie leurs résultats dans le même ordre. Utilisez le
contexte de branche transmis à chaque callback.

```go
results, err := workflow.Parallel(ctx,
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1042"})
	},
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1043"})
	},
)
```

Chaque branche peut appeler une activité, appeler un workflow enfant, attendre
une fois sur un temporisateur, attendre une condition, appeler une fois
`workflow.Parallel` pour imbriquer un groupe, ou rendre la main
immédiatement. Un groupe peut mélanger activités, workflows enfants et
temporisateurs, mais les attentes de condition ne peuvent pas partager un
groupe avec eux. Les attentes d’un groupe imbriqué rejoignent le groupe
englobant, et ses résultats reviennent à la branche qui l’a appelé. Les
nouvelles tentatives d’activité restent dans le groupe. Le premier échec
définitif enregistré d’une activité ou d’un enfant, une `*dw.ActivityError` ou
une `*dw.ChildWorkflowError`, est renvoyé aussitôt sans reprendre les autres
branches, sauf si le groupe nomme une autre
[politique d’échec](#parallel-failure-policies).

Un `*workflow.Future[T]` est une opération durable préparée dans l’exécution
courante du workflow :

- `workflow.PrepareActivity(ref, input)` et
  `workflow.PrepareActivityWithOptions(ref, input, options)` figent un appel
  d’activité.
- `workflow.PrepareChildWorkflow(ref, input)` et
  `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` figent un
  appel de workflow enfant. Le premier `Get`, `All` ou `Select` lance
  l’enfant.
- `workflow.PrepareTimer(duration)` prépare un temporisateur durable avec les
  mêmes règles que `Sleep`.
- `workflow.PrepareSignal(ref)` prépare une attente de la prochaine entrée d’un
  signal, pour `Select`. Son `Get` attend comme `AwaitSignal`.
- `future.Get(ctx)` lance l’opération et l’attend. Les appels suivants
  renvoient le même résultat ou le même échec.
- `workflow.All(ctx, futures...)` lance les futures en attente comme un seul
  groupe et renvoie leurs résultats dans l’ordre des entrées. Les futures
  peuvent mélanger activités, workflows enfants et temporisateurs, avec les
  mêmes règles que `workflow.Parallel`. Un échec définitif met fin au groupe
  et est conservé sur chaque future.

```go
first, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1042"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1043"})
if err != nil {
	return "", err
}
charges, err := workflow.All(ctx, first, second)
```

Depuis la version 1.11.0, les groupes peuvent contenir des workflows enfants,
mélanger activités, workflows enfants et temporisateurs, et être imbriqués. Un
enfant groupé n’accepte aucune politique d’annulation explicite. Depuis la
version 1.6.0, un workflow avec des
[gestionnaires de mise à jour](#updates) peut utiliser des groupes
d’activités, de workflows enfants ou de temporisateurs ; une mise à jour
s’exécute au niveau du groupe, avant la reprise des branches. Un groupe
d’attentes de condition ne peut toujours pas être utilisé dans un workflow qui
a des gestionnaires de mise à jour. Lorsqu’un groupe d’activités ou de
temporisateurs reçoit une [annulation coopérative](#cancellation), il renvoie
la `*workflow.CancellationError`. Un groupe d’attentes de condition, ou un
groupe qui contient un workflow enfant, ne peut pas recevoir d’annulation.

### Politiques d’échec {#parallel-failure-policies}

`workflow.ParallelWithOptions` et `workflow.AllWithOptions` acceptent une
`workflow.ParallelOptions` avec une `FailurePolicy`, et
`workflow.ParallelSettled` et `workflow.AllSettled` attendent chaque membre :

```go
_, err := workflow.ParallelWithOptions(ctx,
	workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining},
	reserveStock, chargeCard, holdTimer)

outcomes, err := workflow.ParallelSettled(ctx, quoteUPS, quoteDHL, quoteFedEx)
for _, outcome := range outcomes {
	if outcome.Err == nil {
		best = min(best, outcome.Value)
	}
}
```

| Politique | Quand un membre échoue |
| --- | --- |
| Aucune, ou `workflow.ParallelPropagate` | Le groupe renvoie aussitôt le premier échec enregistré. Les autres membres continuent de s’exécuter. |
| `workflow.ParallelCancelRemaining` | Le Server annule les activités et temporisateurs ouverts du groupe, puis le groupe renvoie le premier échec. Les enfants groupés n’acceptent aucune politique d’annulation et continuent donc de s’exécuter. |
| `workflow.ParallelSettle` | Le groupe attend que chaque membre ait un résultat, et renvoie le résultat ou l’erreur de chaque membre sous forme de `workflow.ParallelOutcome`. |

Une politique explicite est enregistrée avec le groupe, et la relecture la
vérifie : `ParallelPropagate` est donc enregistrée là où un groupe sans
politique ne l’est pas. Le worker enregistre chaque politique que le Server
annonce dans `parallel_group_policies` ; une politique que le worker n’a pas
enregistrée fait échouer la tâche de workflow avec
`parallel_group_policy_unavailable` avant tout envoi. Un appel imbriqué à
`workflow.Parallel` prend la politique du groupe le plus externe et ne peut
pas nommer la sienne, et les groupes d’attentes de condition n’en acceptent
aucune. Consultez
[Choisir une politique d’échec](../features/concurrency.md#failure-policy).

## Sélection du premier achèvement {#selection}

`workflow.Select(ctx, futures...)` lance ses futures ensemble et renvoie une
`workflow.Selection` dès que le Server enregistre le premier à se terminer.
Une nouvelle tentative d’activité laisse la sélection ouverte, et la relecture
utilise le gagnant enregistré.

```go
charge, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: input.OrderID})
if err != nil {
	return "", err
}
deadline := workflow.PrepareTimer(30 * time.Second)
selection, err := workflow.Select(ctx, charge, deadline)
if err != nil {
	return "", err
}
if selection.Index() == 1 { // the timer won
	if err := selection.CancelLosers(); err != nil {
		return "", err
	}
	return "timed out", nil
}
return charge.Get(ctx)
```

`Index()` est la position du gagnant dans l’appel. Lisez le résultat ou
l’échec du gagnant avec son propre `Get`. `Get` sur un future perdant renvoie
`workflow.ErrSelectionLost`, marqué `Experimental:` car une version ultérieure
pourrait lui permettre d’attendre l’issue du perdant. `CancelLosers()` annule
les perdants encore ouverts ; un perdant déjà réglé conserve son issue.
`Select` accepte des valeurs `workflow.Awaitable`, que seul
`*workflow.Future` implémente : un même appel peut donc mélanger des types de
résultat.

`Select` accepte deux futures, dans un ordre ou dans l’autre, parmi ces
paires :

- une activité et un temporisateur, ce qui exige Native Server 3.49.0 ou une
  version ultérieure (`activity_timer_selection`) ;
- un workflow enfant et un signal, depuis la version 1.11.0 ;
- deux signaux de noms différents, depuis la version 1.11.0 ;
- un workflow enfant ou un groupe d’enfants et une condition, depuis la
  version 1.12.0 ;
- un groupe d’enfants et un signal, depuis la version 1.12.0 ;
- un workflow enfant ou un groupe d’enfants et un temporisateur, ainsi qu’un
  temporisateur et une condition, depuis la version 1.17.0. Ces paires exigent
  Native Server 3.67.0 ou une version ultérieure, qui les liste dans
  `selection_member_pairs`. Avec un Server plus ancien, `Select` sur l’une
  d’elles renvoie une erreur avant tout démarrage.

`workflow.PrepareCondition(options, predicate)` renvoie un future de
condition. Son `Get` fonctionne comme `AwaitCondition` : true lorsque le
prédicat est satisfait, false lorsque le délai expire d’abord. Dans une
sélection, un signal qui laisse le prédicat à false rouvre la même attente avec
le reste de son délai, et un prédicat déjà vrai l’emporte aussitôt.
`workflow.PrepareChildGroup(futures...)` regroupe des futures de workflows
enfants en un seul membre. Il l’emporte lorsque son dernier enfant se termine,
ou à la première défaillance d’un enfant, et son `Get` renvoie les résultats
dans l’ordre.

```go
approval, err := workflow.PrepareCondition(workflow.ConditionOptions{Timeout: time.Hour}, func() bool { return state.approved })
if err != nil {
	return "", err
}
first, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "a"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "b"})
if err != nil {
	return "", err
}
reviews, err := workflow.PrepareChildGroup(first, second)
if err != nil {
	return "", err
}
selection, err := workflow.Select(ctx, approval, reviews)
```

Les autres combinaisons renvoient une erreur avant tout démarrage. Un enfant
perdant, ou les enfants d’un groupe perdant, continuent de s’exécuter selon
leur politique de fermeture du parent. Une attente de signal perdante reste
ouverte : le prochain `AwaitSignal` de ce nom reçoit la prochaine entrée du
signal. Une condition perdante n’est pas réévaluée. Un temporisateur qui perd
face à un enfant, un groupe ou une condition continue de s’exécuter jusqu’à ce
que `CancelLosers` l’annule. `CancelLosers` n’annule que les activités et les
temporisateurs perdants, et renvoie une erreur lorsque le perdant est un
enfant, un groupe, un signal ou une condition. Depuis la
version 1.6.0, le workflow peut avoir des gestionnaires de mise à jour, sauf
dans une sélection avec un membre condition. Une sélection d’activité et de
temporisateur en attente lorsque l’exécution reçoit une
[annulation coopérative](#cancellation) renvoie la
`*workflow.CancellationError`. Une sélection avec un membre enfant, groupe,
signal ou condition ne peut pas recevoir d’annulation.

## Activités {#activities}

Depuis Native Server 3.35.0, les activités distantes nouvellement planifiées sans délai start-to-close, schedule-to-close ou de heartbeat disposent d’une heure par tentative. Consultez les [règles de délai et le paramètre de namespace](../defining-workflows/activities.md#options). Sans politique de nouvelle tentative, une activité n’a droit qu’à [une tentative](../defining-workflows/activities.md#options).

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
- **Reprendre au dernier battement de cœur.** `worker.LastActivityHeartbeat(ctx)`
  renvoie un `*worker.ActivityHeartbeatCheckpoint` avec les `Details` et le
  `RecordedAt` du dernier battement de cœur avec détails qu’une tentative
  antérieure a enregistré, ou nil lors d’une première tentative. Le worker
  déclare `activity_heartbeat_resume` là où le Server l’annonce. Ailleurs, par
  exemple dans une activité locale, l’appel renvoie
  `worker.ErrActivityHeartbeatResumeUnavailable`. Consultez
  [Reprendre au dernier battement de cœur](../features/heartbeats.md#acknowledged-checkpoint).
- **Annulation et échéances.** Le contexte de l’activité prend fin lorsque la
  tentative s’arrête. `context.Cause(ctx)` en indique la raison :
  `worker.ErrActivityCancelled` lorsque le Server annule la tentative,
  `worker.ErrActivityWorkerLost` lorsque le Server refuse la revendication du
  worker, `worker.ErrWorkerShutdown` lorsque le worker s’arrête, ou une
  `*worker.ActivityTimeoutError` avec le `Kind` du délai expiré.
- **Identité de la tentative.** `worker.ActivityInfoFromContext(ctx)` renvoie
  le `TaskID`, l’`ExecutionID` (partagé par les nouvelles tentatives),
  l’`AttemptID`, l’`AttemptNumber`, le `WorkflowID`, le `RunID` et le
  `WorkerID` de la tentative en cours, pour les activités distantes comme
  locales. `WorkflowID` et `RunID` désignent le workflow et l’exécution qui ont
  planifié l’activité ; `WorkflowID` est vide quand le Server l’omet. Par
  exemple, `info.WorkflowID + "/" + info.ExecutionID` est une clé pour un
  système externe qui reste la même à chaque nouvelle tentative.
  `worker.ActivityLogger(ctx)` renvoie un logger portant cette identité.
- **Progression.** `worker.ActivityProgress` comporte les champs facultatifs
  `Message`, `Current`, `Total`, `Unit` et un objet ou tableau JSON `Details`.
  Une valeur zéro enregistre un battement de cœur sans progression.

Définissez le routage, les délais et les nouvelles tentatives d’un appel avec
`workflow.CallActivityWithOptions` ou `workflow.PrepareActivityWithOptions` :

```go
receipt, err := workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

`ActivityOptions` comporte aussi `ScheduleToStartTimeout`, `HeartbeatTimeout`
et `CancellationPolicy`. Un `TaskQueue` vide utilise la file du workflow, un
délai nul laisse cette échéance au Server, et les délais et entrées de backoff
non nuls doivent être des secondes entières. `MaxAttempts` compte toutes les
tentatives, et zéro signifie une seule. [Options d’activité selon le SDK](../defining-workflows/activities.md#options)
fait correspondre chaque champ aux autres SDK.

## Activités locales {#local-activities}

Une activité locale s’exécute dans la tâche de workflow, sur le worker qui la
détient, au lieu de passer par une file d’activités. Utilisez-la pour un travail
court qui n’a pas besoin de sa propre file ni de son propre worker, comme une
lecture de cache ou une validation rapide. Le worker doit l’activer, et
l’activité doit être enregistrée sur le même worker :

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

Le worker exécute chaque tentative en ligne et renouvelle le bail de la tâche de
workflow pendant qu’elle s’exécute. Il envoie le résultat et chaque tentative
avec la fin de la tâche. Server enregistre les mêmes événements d’activité
qu’une activité distante, marqués comme locaux, et une tâche ultérieure relit le
résultat sans réexécuter l’activité. Le résultat est résolu dans la même tâche,
donc une activité locale ne fait pas avancer `ctx.Now()`.

- Sans délai configuré, une tentative reçoit un délai start-to-close d’une
  heure. `ScheduleToCloseTimeout` borne toutes les tentatives et leur backoff.
  Une politique autorise au plus 100 tentatives.
- Un échec atteint le workflow sous forme de `*dw.ActivityError`, comme pour une
  activité distante.
- Si le claim prend fin pendant qu’une activité s’exécute, le worker ne signale
  rien, et Server confie la tâche à un worker qui la réexécute. Rendez les
  activités locales sûres à répéter.
- L’enregistrement échoue avec `local_activities_unavailable` sur un Server qui
  n’annonce pas les activités locales.
- Un worker avec un `Protector` de payloads refuse les activités locales, et un
  `workflow.Select` ne peut pas en contenir.

Depuis la version 1.13.0, une activité locale peut aussi s’exécuter dans une
[portée d’annulation](#cancellation-scopes) ou une branche de
`workflow.Parallel`. Elles utilisent le chemin préparé de Native. Cela exige un
worker à annulation coopérative et un Server qui annonce
`prepared_local_activities`, et `prepared_local_activity_groups` pour
`Parallel`.

- **Tentatives.** Le Server admet chaque tentative avant l’exécution de son
  callback, et enregistre ses heartbeats et son issue au fur et à mesure. Une
  nouvelle tentative met fin à la tâche de workflow, et la tâche suivante
  exécute la tentative suivante après son délai. Une tentative qu’un worker
  arrêté ou perdu a laissée en cours est enregistrée comme interrompue à
  l’expiration de son bail, puis relancée s’il reste des tentatives.
- **Annulation.** `LocalActivityOptions.CancellationPolicy` définit l’effet de
  l’annulation d’une portée sur une activité locale en cours.
  `workflow.ActivityCancellationTryCancel`, la valeur par défaut, annule le
  contexte du callback sans attendre. `workflow.ActivityCancellationWaitForStop`
  remet l’annulation après le retour du callback.
- **Ordre.** Une portée ou un groupe `Parallel` ne peut pas suivre une activité
  locale racine dans la même tâche de workflow. Placez une attente durable
  entre les deux, ou placez l’activité précédente dans une portée.

## Sessions worker {#worker-sessions}

Depuis la version 1.14.0, une session worker exécute une série d’activités sur
un même worker. Utilisez-en une pour un travail qui partage quelque chose que
détient un seul processus, comme des fichiers sur son disque ou un modèle dans
sa mémoire. Les workers l’activent explicitement et listent ce qu’ils offrent :

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

Le workflow nomme la session sur chaque activité qui doit s’y exécuter :

```go
session := &workflow.WorkerSessionOptions{
	ID:           "documents:" + job.ID, // one session per run
	Requirements: []string{"fs:documents"},
}
options := workflow.ActivityOptions{
	StartToCloseTimeout:    time.Minute,
	ScheduleToStartTimeout: 5 * time.Minute,
	WorkerSession:          session,
}
path, err := workflow.CallActivityWithOptions(ctx, download, job, options)
if err != nil {
	return "", err
}
// Runs on the worker that downloaded the file.
return workflow.CallActivityWithOptions(ctx, convert, path, options)
```

Les sessions worker exigent Native 3.62.0 ou une version ultérieure.
L’enregistrement échoue lorsque `WorkerSessions` est défini et que le Server ne
les annonce pas. Définissez-le aussi sur le worker de workflows.

- **Détenir une session.** La première activité que le Server admet crée la
  session pour le worker qui la récupère. Ce worker détient la session et
  renouvelle son bail aussi entre les activités, jusqu’à ce que la session soit
  fermée ou que son TTL expire. Par défaut, le bail est de deux minutes et le
  TTL de 30 minutes. Le Server ne confie les activités suivantes de la session
  qu’à son détenteur. `MaxConcurrentWorkerSessions` plafonne les sessions qu’un
  worker détient, 10 par défaut.
- **Fermer une session.** Une activité ferme sa session avec
  `worker.CloseWorkerSession(ctx)`. Le worker la ferme lorsque l’activité
  retourne, avant de rapporter le résultat. Un worker qui s’arrête ferme les
  sessions qu’il détient avant de se désinscrire.
- **Perdre le détenteur.** Le bail de la session expire, ou Native la marque
  comme orpheline une fois l’enregistrement du worker périmé. Le prochain worker
  qui récupère l’activité suivante de la session la reprend et doit reconstruire
  ce que détenait le worker perdu, sauf si `NoReacquire` est défini. Une
  activité en cours dont la session est perdue s’arrête avec une cause qui
  correspond à la fois à `worker.ErrActivityWorkerLost` et à
  `worker.ErrWorkerSessionLost`.
- **Activités qui ne démarrent jamais.** Une activité dans une session fermée,
  une activité dont le TTL est dépassé ou une activité dont le détenteur a été
  perdu avec `NoReacquire` défini ne démarre jamais. Elle se termine à son délai
  schedule-to-start ou schedule-to-close ; donnez donc l’un de ces délais aux
  activités de session.
- **Relecture.** Native enregistre la session de chaque activité, et la
  relecture refuse une session modifiée ou supprimée avec
  `activity_identity_mismatch`.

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

`Config` accepte aussi :

| Champ | Rôle |
| --- | --- |
| `Namespace` | L’espace de noms, `default` s’il est vide. |
| `BuildID` | Enregistre le worker avec un identifiant de build, jusqu’à 255 octets. Lorsque les workers actifs d’un type de workflow sur la file signalent exactement un identifiant de build, le Server épingle chaque nouvelle exécution de ce type à cet identifiant, et seuls les workers ayant cet identifiant de build réclament l’exécution. Vide, il enregistre un worker non versionné. Consultez [Garder les anciennes exécutions sur les anciens workers](./worker-build-id-rollout.md#build-ids). |
| `HTTPClient` | Remplace le transport HTTP et la gestion des redirections. |
| `PollTimeout` | Durée pendant laquelle le Server peut garder une interrogation ouverte. Zéro utilise une seconde, une valeur négative demande une interrogation immédiate, et les autres valeurs sont des secondes entières jusqu’à une minute. |
| `Logger`, `Metrics` | Un `*slog.Logger` et un [`metrics.Recorder`](#metrics). |
| `WorkflowWarningAfter` | Journalise un avertissement lorsque le code de workflow s’exécute plus longtemps que cette durée sans atteindre une opération durable. La valeur par défaut est de cinq secondes. |
| `WorkflowDebugger` | Supprime ces avertissements pendant que vous exécutez pas à pas le code de workflow. Les échéances de bail s’appliquent toujours. |
| `SupportedPatchIDs` | Les modifications progressives que ce worker peut relire. Nil laisse la négociation des patchs progressifs désactivée. |
| `OnRegistered` | Appelé avec les noms de workflows et d’activités enregistrés une fois que le Server a confirmé l’enregistrement. |
| `PayloadCodec` | Ouvre les entrées protégées et scelle les nouveaux payloads. Consultez [Protection des payloads](#payload-protection). |
| `Interceptors` | Enveloppent chaque tâche de workflow et chaque tentative d’activité, le plus externe en premier. Un intercepteur ne peut ni modifier ce qu’un workflow enregistre ni masquer une tentative échouée. Consultez [Traçage](#tracing). |
| `StartWorkflowTrace` | Reçoit le contexte de trace de chaque réclamation de workflow. Consultez [Traçage](#tracing). |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | Détiennent des sessions worker, depuis la version 1.14.0. Consultez [Sessions worker](#worker-sessions). |
| `StickyExecution`, `StickyCacheSize` | Conservent l’historique de chaque exécution entre les tâches de workflow, depuis la version 1.13.0. Consultez [Exécution sticky](#sticky-execution). |

L’enregistrement indique aussi la version du SDK, par exemple
`durable-workflow-go/1.1.0`, lue dans les informations de module du binaire. Le
Server l’affiche dans les listes de workers et dans la vue des identifiants de
build de la file de tâches.

`WorkerID` est obligatoire et appartient à un seul processus en cours d’exécution.
Si vous lancez plusieurs workers, donnez à chacun son propre ID, sinon ils
perturbent mutuellement leurs activités.

Réutiliser un `WorkerID` remplace la barrière de l’incarnation précédente
dans le même espace de noms. Pour les scripts et les tests,
`worker.Register` renvoie une `Registration` dont les méthodes
`RunOneWorkflow`, `RunOneActivity`, `RunOneQuery` et
`RunOneUpdateValidation` traitent chacune une tâche, et `Deregister` la
libère. `Registry.HandlerTypes` et `Registry.ActivityTypes` listent les noms
annoncés par un registre, alias compris.

Utilisez `worker.RegisterWorkflowWithOptions` avec
`WorkflowRegistrationOptions{Revision: ...}` pour attribuer à un workflow
une révision de relecture définie par l’auteur. Les mêmes options portent
`Aliases`, et `worker.RegisterActivityWithOptions` accepte
`ActivityRegistrationOptions{Aliases: ...}`. Conservez la révision
lorsqu’un build équivalent déplace ou recompile le workflow, et changez-la
après une modification volontaire de son comportement de relecture.

### Exécution sticky {#sticky-execution}

Depuis la version 1.13.0, définissez `StickyExecution` pour conserver dans le
worker l’historique de chaque exécution entre les tâches de workflow. Cela
exige un Server qui annonce `sticky_execution` et `sticky_history_suffix`. Le
worker signale, à chaque achèvement, le dernier événement qu’il a rejoué. La
tâche suivante de l’exécution sur le même worker ne porte alors que les
événements plus récents.

Le worker rejoue toujours tout l’historique depuis le début, de sorte que les
résultats du workflow ne changent pas. Il relit tout l’historique dans trois
cas :
- les événements en cache ne se terminent pas là où commencent les nouveaux ;
- le Server rejoue l’exécution à froid, parce qu’un autre worker l’a prise ou
  que son affinité a expiré ;
- l’entrée de l’exécution a été évincée.

Sur un Server sans ces capacités, le worker le consigne et s’exécute sans le
cache.

`StickyCacheSize` borne le cache en nombre d’exécutions. La valeur par défaut
est 100, et l’exécution la moins récemment utilisée est évincée en premier. Le
cache conserve aussi au plus 16 MiB d’historique au total, et une entrée
expire après 300 secondes. L’entrée d’une exécution est supprimée quand
l’exécution se termine, quand une tâche ne s’achève pas et quand le worker
s’arrête.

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

### Options de démarrage {#start-options}

`client.StartOptions` définit aussi la politique de doublon, les délais
d’expiration du workflow, un mémo et des attributs de recherche pour
l’exécution qu’il démarre. Chaque champ n’est envoyé que s’il est défini, de
sorte que les valeurs par défaut du Server s’appliquent aux autres :

```go
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID:       "order-1042",
	TaskQueue:        "orders",
	DuplicatePolicy:  client.DuplicatePolicyUseExisting,
	ExecutionTimeout: 24 * time.Hour,
	RunTimeout:       time.Hour,
	Memo:             map[string]any{"source": "checkout"},
	SearchAttributes: map[string]any{"Region": "eu"},
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
if handle.StartOutcome == client.StartOutcomeReturnedExistingActive {
	// order-1042 already had an open run, and the handle selects it.
}
```

- `DuplicatePolicy` décide de ce qui se passe quand l’identifiant de workflow a
  déjà une exécution. `client.DuplicatePolicyFail` (`fail`), la valeur par
  défaut du Server quand le champ n’est pas défini, refuse le démarrage avec
  une `*client.Error` dont le `Code` est `instance_already_started`
  (HTTP 409). `client.DuplicatePolicyUseExisting` (`use-existing`) renvoie à
  la place l’exécution ouverte, qui conserve son entrée, ses délais
  d’expiration, son mémo et ses attributs de recherche. Un identifiant de
  workflow dont l’exécution est close est refusé sous l’une comme l’autre
  politique. Consultez
  [Politique de doublon](../defining-workflows/starting-workflows.md#duplicate-policy).
- `ExecutionTimeout` borne l’exécution complète du workflow, sur toutes les
  exécutions, y compris les exécutions suivantes issues d’un continue-as-new.
  `RunTimeout` borne l’exécution courante. Chacun est un `time.Duration` en
  secondes entières, de 1 à 3 153 600 000 secondes. Consultez
  [Délais d’expiration](../features/timeouts.md#workflow-timeouts).
- `Memo` est une `map[string]any` enregistrée avec l’exécution mais non
  indexée. Le Server refuse un mémo invalide avec
  `workflow_memo_validation_failed`. Consultez [Mémo](../features/memo.md).
- `SearchAttributes` est une `map[string]any` indexée avec l’exécution, de
  sorte qu’un [filtre de liste](#list-workflows) peut la trouver. Le Server
  refuse les valeurs invalides avec `validation_failed`. Consultez
  [Attributs de recherche](../features/search-attributes.md).
- `TimeoutCleanup` réserve la dernière partie d’un délai au nettoyage du
  workflow, en secondes entières de 1 à 86 400 et plus courte que chaque délai
  défini. Le Server a besoin d’un délai d’exécution du workflow ou de
  l’exécution courante sur lequel la réserver. Sans Server qui annonce
  `timeout_cleanup`, le démarrage renvoie une `*client.Error` dont le `Code`
  vaut `timeout_cleanup_unavailable`. Consultez
  [Nettoyage déclenché par l’échéance](../features/timeouts.md#timeout-cleanup).

`Handle.StartOutcome` vaut `client.StartOutcomeStartedNew` pour une nouvelle
exécution, ou `client.StartOutcomeReturnedExistingActive` pour une exécution
ouverte que `use-existing` a renvoyée. Il est vide sur un handle issu de
`SelectRun` ou de `SelectWorkflow`.

Quand Native Server refuse un démarrage en doublon, il enregistre un
événement `StartRejected` sur l’exécution ouverte. Depuis la v1.19.0, la
relecture ignore cet événement, et l’exécution se poursuit donc.

### Sélectionner une exécution {#select-a-run}

Pour cibler une exécution que vous n’avez pas démarrée dans ce processus,
sélectionnez-la :

```go
handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
if err != nil {
	return err
}
description, err := handle.Describe(ctx)
if err != nil {
	return err
}
if description.Status == dw.RunStatusWaiting {
	// the run is open and waiting
}
```

`client.SelectWorkflow` résout l’exécution courante du workflow en une seule
requête. Un workflow inconnu renvoie une `*client.Error` dont le `Code` vaut
`instance_not_found`. Le handle conserve cette exécution : appelez de nouveau
`SelectWorkflow` pour suivre un continue-as-new.
`client.SelectRun(sdk, workflowID, runID)` associe sans requête des
identifiants que vous connaissez déjà.

`Handle.Describe` lit le statut d’une exécution sans attendre sa clôture. La
`client.Description` comporte `WorkflowID`, `RunID`, `WorkflowType`,
`TaskQueue`, `Status`, `ClosedReason`, `Closed` et `CurrentRun`. `Status` est
un `dw.RunStatus` (`RunStatusPending`, `RunStatusRunning`, `RunStatusWaiting`,
`RunStatusCompleted`, `RunStatusFailed`, `RunStatusCancelled`,
`RunStatusTerminated`), et `ClosedReason` est un `dw.ClosedReason`
(`ClosedReasonCompleted`, `ClosedReasonContinued`, `ClosedReasonFailed`,
`ClosedReasonTimedOut`, `ClosedReasonCancelled`, `ClosedReasonTerminated`).
Un Server plus récent peut signaler une valeur que cette version ne nomme pas.
`description.Memo()` et `description.SearchAttributes()` renvoient le mémo et
les attributs de recherche actuels de l’exécution, y compris les upserts faits
depuis le code de workflow.

### Lister les workflows {#list-workflows}

`sdk.ListWorkflows(ctx, options)` lit une page des exécutions de l’espace de
noms, de la plus récente à la plus ancienne. Filtrez par `WorkflowType`, par
`Status` (`client.StatusBucketRunning`, `client.StatusBucketCompleted` ou
`client.StatusBucketFailed`) ou avec une `Query` de visibilité, et choisissez
une `PageSize` de 1 à 200 (50 par défaut). Renvoyez le `NextPageToken` de la
page dans `client.ListOptions` pour obtenir la page suivante, ou parcourez
`sdk.Workflows` avec `range` pour suivre toutes les pages :

```go
for summary, err := range sdk.Workflows(ctx, client.ListOptions{Status: client.StatusBucketRunning}) {
	if err != nil {
		return err
	}
	handle, err := client.SelectRun[string](sdk, summary.WorkflowID, summary.RunID)
	if err != nil {
		return err
	}
	// use handle
}
```

Un `client.WorkflowSummary` comporte `WorkflowID`, `RunID`, `WorkflowType`,
`BusinessKey`, `TaskQueue`, `Status`, `StatusBucket`, `Closed`, `BuildID`,
`StartedAt` et `ClosedAt`. `sdk.ListRuns(ctx, workflowID, options)` et
`sdk.Runs` listent les exécutions d’un workflow, y compris celles issues de ses
continue-as-new, de la plus ancienne à la plus récente ou dans l’ordre inverse
avec `NewestFirst`. Native Server 3.61.0 refuse une page de liste entière qui
contiendrait une exécution épinglée à un build de worker, avec une
`*client.Error` dont le `Code` vaut `unqualified_build_visibility`
([server#1791](https://github.com/durable-workflow/server/issues/1791)) ;
`ListRuns` liste toujours ces exécutions.

### Relancer une exécution échouée par redrive {#redrive}

`handle.Redrive` poursuit une exécution échouée dans une nouvelle exécution du
même workflow. La nouvelle exécution réutilise les résultats d’activité
terminés, les temporisateurs, les effets de bord et les marqueurs de version
de l’exécution échouée, puis exécute à nouveau l’activité en échec :

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

Le redrive nécessite la version 1.5.0 du SDK ou une version ultérieure, sur le
client comme sur les workers. Le Server relance par redrive une exécution qui a
échoué parce que le workflow a renvoyé un échec d’activité, seul ou enveloppé.
Il compare les définitions de workflow par révision : enregistrez donc le
workflow avec `worker.WorkflowRegistrationOptions.Revision` et conservez cette
révision sur les workers de la file ; sinon, le `Code` du refus vaut
`workflow_definition_unavailable_or_changed`. Le `RequestID` facultatif,
jusqu’à 191 caractères, permet de retenter sans risque : relancer par redrive
la même exécution avec le même identifiant de requête renvoie son successeur
existant. Les autres refus sont une `*client.Error` dont le `Code` nomme la
raison :

| `Code` | Signification |
| --- | --- |
| `run_not_failed` | L’exécution n’a pas échoué. |
| `service_redrive_history_not_qualified` | L’exécution a appliqué une mise à jour avant d’échouer. |
| `unrecorded_failure_boundary` | L’exécution a échoué sur un worker antérieur à la version 1.5.0, qui n’a enregistré aucune étape en échec. |

### Réparer une exécution {#repair}

`handle.Repair` demande au Server de récupérer l’exécution ouverte
sélectionnée lorsque sa progression dépend d’une tâche manquante, en retard,
détenue par un bail expiré ou bloquée à la relecture. Utilisez-le après avoir
déployé un worker corrigé pour une exécution dont la tâche de workflow a
échoué à la relecture :

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

Le reçu contient le `CommandID` et un `Outcome` valant
`client.RepairDispatched` ou `client.RepairNotNeeded`. Une exécution déjà
close est refusée avec une `*client.Error` dont le `Code` vaut
`run_not_active`, et une exécution qui n’est plus l’exécution courante avec
`historical_run_command_rejected`. Consultez
[Réparation](../failures-and-recovery.md#repair).

### Lire l’historique d’exécution {#run-history}

À partir de la version 1.21.0, `handle.HistoryEvents` fournit chaque événement
enregistré de l’exécution sélectionnée et lit les pages au fur et à mesure :

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` lit une page. Repassez son `NextPageToken` dans
`client.HistoryOptions` pour obtenir la page suivante. `PageSize` va de 1 à
1 000, avec 100 par défaut. Un `client.HistoryEvent` contient le `Sequence`,
l’`EventType`, le `Timestamp`, le `Principal` qui l’a provoqué et le `Payload`
JSON brut, dont les valeurs de workflow et d’activité restent encodées. Pour
une tentative d’activité échouée, relancée ou expirée, `FailureType` nomme
l’échec et `TimeoutKind` le délai dépassé.

L’itération s’arrête au dernier événement enregistré jusque-là, y compris tant
que l’exécution est ouverte. Une exécution dont la rétention a purgé
l’historique n’a aucun événement, et `History` indique `Complete` à faux pour
elle. Pour relire une exécution, exportez-la plutôt ; consultez
[Relecture](#replay).

### Découvrir le Server {#discover-the-server}

À partir de la version 1.21.0, `sdk.ClusterInfo` lit la version du Server, ses
versions de protocole et ses capacités, et indique si l’espace de noms du
client existe :

```go
info, err := sdk.ClusterInfo(ctx)
if err != nil {
	return err
}
if !info.Namespace.Exists {
	return fmt.Errorf("Server %s has no namespace %s", info.Version, info.Namespace.Name)
}
if info.HasCapability("message_streams") {
	// This Server accepts message stream appends.
}
```

Certaines capacités sont des booléens, d’autres des objets ou des listes :
`info.Capabilities` conserve donc chacune d’elles en JSON brut.
`HasCapability` renvoie vrai pour `true` et pour un objet contenant
`"supported": true`. `info.Raw` contient la réponse complète.

### Administrer les espaces de noms {#namespaces}

À partir de la version 1.21.0, un client muni d’un identifiant `admin` crée,
modifie et supprime des espaces de noms, quel que soit l’espace de noms désigné
par sa propre `Config` :

```go
_, err := sdk.CreateNamespace(ctx, "billing", client.CreateNamespaceOptions{
	Description:           "Invoices and refunds",
	RetentionDays:         14,
	MaxWorkflowRunTimeout: 24 * time.Hour,
})
if err != nil {
	return err
}

noMaximum := time.Duration(0)
namespace, err := sdk.UpdateNamespace(ctx, "billing", client.NamespaceUpdate{
	RetentionDays:         30,
	MaxWorkflowRunTimeout: &noMaximum,
})
```

| Méthode | Ce qu’elle fait |
| --- | --- |
| `ListNamespaces`, `DescribeNamespace` | Lisent la configuration. Un identifiant `operator` suffit. |
| `CreateNamespace` | Crée un espace de noms. `RetentionDays` vaut 30 lorsqu’il est à zéro. |
| `UpdateNamespace` | Modifie les réglages que vous définissez et conserve les autres. Un pointeur vers une durée nulle rétablit le délai d’activité par défaut du Server ou supprime un maximum de délai de workflow. |
| `SetNamespaceExternalStorage` | Remplace la politique de [stockage externe des charges utiles](../features/external-payload-storage.md). Native Server accepte le pilote `local`. |
| `DeleteNamespace` | Supprime l’espace de noms avec ses workflows, historiques, planifications et charges utiles stockées, et renvoie les décomptes. L’opération est irréversible. |

Un refus est une `*client.Error` dont le `Code` vaut, par exemple,
`namespace_already_exists`, `namespace_not_found` ou
`invalid_namespace_definition`. Ces méthodes ne font pas de nouvelle tentative.
Consultez le
[contrat des espaces de noms](./namespace-auth-workers.md#namespace-contract).

### Planifications {#schedules}

`sdk.CreateSchedule` crée une planification qui démarre un workflow à chaque
heure cron ou d’intervalle de `Spec`. Une `ScheduleAction` indique le workflow,
sa file de tâches et son entrée. Construisez-la avec `client.ScheduleWorkflow`
pour une référence typée, ou avec `client.ScheduleNamedWorkflow` pour un
workflow défini ailleurs :

```go
action, err := client.ScheduleWorkflow(nightlyReport, "reports", ReportInput{Region: "eu"})
if err != nil {
	return err
}
schedule, err := sdk.CreateSchedule(ctx, client.ScheduleOptions{
	ID:            "nightly-report",
	Spec:          client.ScheduleSpec{CronExpressions: []string{"0 3 * * *"}, Timezone: "Europe/Budapest"},
	Action:        action,
	OverlapPolicy: client.ScheduleOverlapSkip,
})
```

`sdk.Schedule(id)` lie une planification existante sans requête. Un handle
peut :

- décrire la planification avec `Describe`, la modifier avec `Update` et la
  supprimer avec `Delete` ;
- la suspendre avec `Pause` et la reprendre avec `Resume` ;
- la déclencher immédiatement avec `Trigger`, ou rattraper avec `Backfill` les
  déclenchements d’une période passée ;
- paginer son historique d’audit `History`, qui survit à la planification.

`sdk.ListSchedules` pagine les planifications de l’espace de noms, filtrées par
statut, type de workflow ou requête de visibilité. Les intervalles, le jitter et
les délais sont en secondes entières. Dans un run démarré par une
planification, `workflow.ScheduleOriginOf(ctx)` renvoie l’ID de la
planification, l’heure de l’occurrence et le numéro de déclenchement. Les
planifications nécessitent le SDK 1.10.0 ou ultérieur ; les workers antérieurs
ne pouvaient pas relire un run démarré par une planification.

### Utilisation des versions {#version-usage}

`sdk.WorkflowVersionUsage` indique quelles exécutions d’un type de workflow ont
enregistré, pour un point de changement, une version inférieure à un minimum
proposé. Servez-vous-en pour décider quand vous pouvez supprimer l’ancienne
branche d’un point de changement, comme un test `workflow.Patched` :

```go
page, err := sdk.WorkflowVersionUsage(ctx, client.VersionUsageOptions{
	WorkflowType: "orders.approval",
	ChangeID:     "pricing",
	MinVersion:   1,
})
if err != nil {
	return err
}
// page.Counts.Legacy and page.Counts.Unknown runs may still need the old branch.
```

Chaque `client.VersionUsageRun` est `legacy` (sous le minimum), `current`, ou
`unknown` avec une `UnknownReason` (`marker_absent`, `history_unavailable` ou
`history_invalid`). Considérez qu’une exécution unknown peut encore avoir
besoin de l’ancienne branche. Filtrez avec `State`, choisissez une `PageSize`
de 1 à 200 (50 par défaut), et renvoyez le `NextPageToken` pour obtenir la page
suivante. Le rapport est une lecture en direct. Il nécessite un Server qui
annonce `workflow_version_usage` (Native 3.12.0 et versions ultérieures) et un
jeton d’opérateur ou d’administrateur ; sinon, l’appel renvoie une
`*client.Error` dont le `Code` vaut `workflow_version_usage_unavailable`.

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

Pour qu’un signal puisse être retenté sans risque après une issue incertaine,
attribuez-lui une clé de requête.
`client.SignalWithRequestID(ctx, handle, ref, input, requestID)` renvoie un
`client.SignalReceipt` avec le `CommandID`, et `Retained` vaut true lorsque le
Server a renvoyé le reçu d’une soumission antérieure portant la même clé. Le
Server doit conserver les clés de requête des commandes ;
`sdk.SupportsCommandRequestKeys(ctx)` le vérifie, et sans cette prise en charge
l’appel renvoie une `*client.Error` dont le `Code` vaut
`command_request_keys_unavailable`.

Lorsque la nouvelle tentative peut avoir lieu dans un autre processus,
préparez le signal une seule fois et enregistrez-le :

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
saved, err := json.Marshal(prepared) // store this before the first Submit
if err != nil {
	return err
}

var restored client.PreparedSignal
if err := json.Unmarshal(saved, &restored); err != nil {
	return err
}
receipt, err := restored.Submit(ctx, sdk)
```

La valeur enregistrée conserve la destination, la clé de requête et l’entrée
encodée, mais pas les identifiants. `Submit` l’envoie au Server et à l’espace
de noms d’origine avec le jeton actuel du client. Avec la
[protection des payloads](#payload-protection), un signal avec clé doit être
préparé : `SignalWithRequestID` renvoie `client.ErrPreparedCommandRequired`,
afin que chaque nouvelle tentative envoie le texte chiffré d’origine.

Un signal peut arriver avant que le workflow ne l’attende, par exemple juste
après `Start`, ou pendant que le workflow est dans un temporisateur ou une
activité. Le Server le conserve, et la prochaine attente `AwaitSignal` ou
`AwaitCondition` pour ce nom le reçoit.

### Signal-with-start {#signal-with-start}

`client.SignalWithStart` démarre le workflow, ou réutilise son exécution
ouverte, et enregistre un signal sur cette exécution dans une seule transaction
du Server :

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` vaut `client.StartOutcomeStartedNew` ou
`client.StartOutcomeReturnedExistingActive`, et le handle sélectionne
l’exécution qui a reçu le signal. Les `StartOptions` intégrées acceptent les
mêmes [options de démarrage](#start-options) que `client.Start`. Les délais
d’expiration, le mémo et les attributs de recherche ne s’appliquent qu’à une
exécution que cet appel démarre ; une exécution réutilisée conserve les siens.
Un `StartOptions.DuplicatePolicy` défini remplit un `OpenRunPolicy` vide, et
les deux doivent concorder quand les deux sont définis.
`OpenRunPolicy: client.OpenRunFail` refuse une exécution ouverte avec
`instance_already_started`. Une exécution close est refusée avec
`run_not_active`, sauf si `ClosedRunPolicy` vaut `client.ClosedRunStartNew`,
qui démarre une nouvelle exécution et indique l’exécution close dans
`receipt.ClosedRunID`. Définissez `RequestID` pour retenter sans risque : une
nouvelle tentative avec la même clé renvoie le reçu d’origine avec `Retained`
défini. Il faut un Server qui annonce `signal_with_start`. Consultez [Démarrer
et envoyer un signal en un seul
appel](../features/signals.md#signal-with-start).

### Signaler un autre workflow {#signal-another-workflow}

`workflow.SignalExternalWorkflow` envoie un signal à un autre workflow de
l’espace de noms depuis le code de workflow. Le Server enregistre la requête et
son résultat dans l’historique de l’émetteur, et la relecture renvoie le
résultat enregistré sans renvoyer le signal :

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

Un identifiant d’exécution vide signale l’exécution courante de la cible. Une
cible, une exécution, un nom de signal ou une entrée différents font échouer la
relecture avec `recorded_command_detail_mismatch`. Le worker n’envoie la
commande que lorsque le Server annonce `signal_external_workflow`, et la refuse
avec la protection des payloads. Elle ne peut pas être appelée depuis une
branche parallèle, un gestionnaire ou un prédicat de condition.

## Opérations de service {#service-operations}

Depuis la version 1.15.0, `workflow.CallServiceOperation` appelle une opération
du catalogue de services (Nexus) : un endpoint, un service et une opération
qu’un espace de noms publie. Consultez
[Appels de service entre espaces de noms](./service-operations.md) pour en
publier une. L’appel est une commande de workflow durable. Le Server exécute le
gestionnaire de l’opération dans l’espace de noms cible, qui y démarre un
workflow, lui envoie un signal, le met à jour ou l’interroge, ou planifie une
activité. L’historique de l’appelant enregistre `ServiceCallStarted` puis
`ServiceCallCompleted`, `ServiceCallFailed` ou `ServiceCallCancelled`. La
relecture renvoie le résultat enregistré sans rappeler l’opération, y compris
sur un worker qui en a remplacé un autre arrêté en cours d’appel :

```go
CreateInvoice := dw.ServiceOperation[Order, Invoice]("pay", "invoices", "create")

result, err := workflow.CallServiceOperation(ctx, CreateInvoice, Order{ID: "o-1"},
	workflow.ServiceOperationOptions{Namespace: "billing"})
var failed *workflow.ServiceOperationError
if errors.As(err, &failed) {
	// failed.Type is the stable failure type, such as unknown_target,
	// invocable_carrier_unavailable, ServiceCallTimedOut or the target's
	// own exception type. failed.Cancelled reports ServiceCallCancelled.
}
// result.Value is the invoice, and result.ServiceCallID the durable call ID.
```

La requête est une seule structure d’entrée. Un `Namespace` vide appelle
l’espace de noms du workflow lui-même. L’appel attend le résultat par défaut.
`WaitFor: workflow.ServiceOperationWaitAccepted` rend la main dès que l’appel
est admis, avec `Completed` à false et sans valeur, et l’issue ultérieure de
l’appel n’atteint pas le workflow. `TargetWorkflowID` désigne le workflow visé
par une opération de signal, de mise à jour ou de requête de lecture lorsque sa
liaison n’en désigne aucun. `IdempotencyKey`, `TaskQueue`, les options de
démarrage d’une opération `start_workflow` et les `Metadata` de l’appel sont
facultatifs. L’échéance de l’appel est la `deadline_policy` de l’opération dans
le catalogue. Une opération de signal se termine sans valeur, que reçoit
`dw.Unit`.

`workflow.PrepareServiceOperation` renvoie un future dont le `Get` effectue
l’appel. `workflow.All` et `workflow.Select` ne l’acceptent pas. L’appel ne
peut pas être effectué dans une portée d’annulation, une branche parallèle, un
gestionnaire ou un prédicat de condition, car le Server n’exécute un appel de
service que comme opération racine séquentielle.

Lorsque l’annulation du workflow est demandée pendant qu’il attend un appel, le
Server demande l’annulation du workflow démarré par l’appel. Une fois ce
workflow clos, l’appel renvoie une `*workflow.CancellationError`. Cela exige
une opération `start_workflow` dont la `cancellation_policy` autorise
l’annulation et la propage.

L’appel nécessite Native Server 3.64.0 ou une version ultérieure, qui liste
`start_service_operation` parmi ses commandes de tâche de workflow prises en
charge. Sur un Server antérieur, l’appel renvoie une
`*workflow.ServiceOperationsUnavailableError` et le worker fait échouer la
tâche sans rien envoyer. Un worker avec la
[protection des payloads](#payload-protection) refuse l’appel, car la requête
traverse les espaces de noms en Avro en clair. Un endpoint, un service, une
opération, une requête, un espace de noms cible ou un `WaitFor` modifiés font
échouer la relecture avec `recorded_command_detail_mismatch`.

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

`client.PrepareUpdate(handle, ref, input, options)` renvoie un
`client.PreparedUpdate[Out]` que vous pouvez enregistrer en JSON et soumettre
plus tard avec `Submit`, comme un signal préparé. Avec la protection des
payloads, les mises à jour doivent être préparées, et `StartUpdate` renvoie
`client.ErrPreparedCommandRequired`.

Si une requête échoue, `*client.UpdateRequestError` conserve le `RequestID`
afin que vous puissiez retenter la même soumission. Une mise à jour en échec
renvoie `*client.UpdateFailedError` avec `FailureID` et `FailureMessage`.
Une mise à jour qui n’a jamais été remise au workflow renvoie
`*client.UpdateRejectedError` avec l’`UpdateID` enregistré dans l’historique,
une `Reason` (comme `update_validator_rejected`, `unknown_update` ou
`run_not_active`), le `Message` du validateur et d’éventuelles
`ValidationErrors`. Elle se trouve dans `*client.UpdateRequestError` et
enveloppe la `*client.Error`, si bien que le code qui teste ces types continue
de fonctionner. Lorsque le worker ne parvient pas à décoder l’entrée d’une nouvelle mise à
jour, il fait échouer cette mise à jour avec `update_argument_decode_failed`
avant d’appeler le gestionnaire, et l’exécution continue.

Pour refuser une mise à jour avant son admission, enregistrez un validateur à
côté de son gestionnaire :

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

Le validateur reçoit un `workflow.ReadOnlyContext` avec l’horloge et les
valeurs du workflow issues de la relecture. Le Server n’admet la mise à jour
qu’après que le validateur a renvoyé nil ; une erreur la refuse et le
gestionnaire ne s’exécute pas. Un worker doté de validateurs refuse de
s’enregistrer, avec `update_validation_tasks_unavailable`, sauf si le Server
annonce les tâches de validation des mises à jour. Il exécute une validation
à la fois.

Depuis la version 1.6.0, une mise à jour peut arriver pendant qu’un groupe
d’activités ou de temporisateurs `workflow.Parallel`, `workflow.All` ou
`workflow.Select` est en attente. Le gestionnaire s’exécute au niveau du
groupe et voit l’état du workflow antérieur au retour du groupe. La relecture
applique chacune de ces mises à jour au niveau du groupe, dans l’ordre
enregistré, de sorte qu’une mise à jour ultérieure voit les précédentes.

## Annulation {#cancellation}

Demandez l’annulation coopérative d’une exécution sélectionnée depuis le
client :

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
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
nettoyage nécessaire et renvoyez cette erreur. La `CancellationError` porte
le `RequestID`, la `Reason`, `RequestedAt` et `CleanupDeadline`. Les activités
observent l’annulation via `worker.ErrActivityCancelled`.

Depuis la version 1.5.0, `workflow.Parallel`, `workflow.All` et
`workflow.Select` reçoivent aussi l’annulation. Lorsque la demande arrive
pendant qu’un groupe d’activités ou de temporisateurs attend, le Server annule
chaque membre encore ouvert sous cette demande, et le groupe renvoie la
`*workflow.CancellationError` :

```go
_, err := workflow.Parallel(ctx, reserveStock, chargeCard)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) {
	if _, cleanupErr := workflow.CallActivity(ctx, ReleaseHold, input); cleanupErr != nil {
		return "", cleanupErr
	}
	return "", err
}
```

Un groupe terminé avant la demande renvoie ses résultats, et l’annulation
atteint l’attente suivante. Un groupe d’attentes de condition ne peut pas
recevoir d’annulation, et le Server refuse de l’y remettre.

Choisissez ce qu’il advient d’une activité ou d’un workflow enfant que le
workflow attend lorsqu’il est annulé :

| Politique | Activité (`ActivityOptions.CancellationPolicy`) | Enfant (`ChildWorkflowOptions.CancellationPolicy`) |
| --- | --- | --- |
| Lui demander de s’arrêter et continuer aussitôt | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| Attendre son arrêt | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| Le laisser s’exécuter | `workflow.ActivityCancellationAbandon`, qui exige un `ScheduleToCloseTimeout` fini | `workflow.ChildCancellationAbandon` |

Une politique d’activité vide utilise la valeur par défaut du Server. Une
politique d’enfant vide laisse l’enfant s’exécuter, comme le fait
`CallChildWorkflow`.

`ChildWorkflowOptions.ParentClosePolicy` décide du sort d’un enfant encore
ouvert lorsque l’exécution de son parent se clôt, quelle que soit la façon dont
le parent se clôt. `workflow.ParentCloseAbandon`, la valeur par défaut, le
laisse s’exécuter. `workflow.ParentCloseRequestCancellation` lui demande de
s’annuler de manière coopérative, sous la demande d’annulation et l’échéance de
nettoyage du parent. `workflow.ParentCloseRequestCancel` l’annule
immédiatement, et `workflow.ParentCloseTerminate` force son arrêt. Le Server
enregistre `ParentClosePolicyApplied` dans l’historique du parent après son
résultat.

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### Portées d’annulation {#cancellation-scopes}

`workflow.WithCancellationScope` exécute une partie d’un workflow dans une
portée qui peut être annulée sans annuler l’exécution. Les activités,
temporisateurs et workflows enfants démarrés dans le corps sont membres de la
portée. Lorsque la portée est annulée, le Server arrête ses membres encore
ouverts, et l’attente du corps renvoie une `*workflow.CancellationError` dont
le `ScopeID` est renseigné. Le workflow continue après la portée :

```go
err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, scope *workflow.CancellationScope) error {
	_, err := workflow.CallChildWorkflowWithOptions(ctx, review, doc,
		workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationTryCancel})
	return err
})
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.ScopeID != "" {
	return workflow.CallActivity(ctx, publishDraft, doc) // the run goes on
}
```

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` demande
  l’annulation depuis le corps. Un gestionnaire de mise à jour peut annuler la
  portée dans laquelle le workflow attend avec
  `workflow.CurrentCancellationScope(ctx).Cancel`. L’annulation atteint
  l’attente suivante de la portée : une activité, un temporisateur ou un
  workflow enfant ouvert, ou le prochain que le corps démarre.
  `CleanupTimeout` fixe le budget de nettoyage, en secondes entières de
  1 seconde à 1 heure, 30 secondes par défaut.
- Les portées s’imbriquent. Annuler une portée annule ses portées internes non
  protégées. Une portée ouverte avec `CancellationScopeOptions{Shielded: true}`
  n’est annulée ni avec sa portée parente ni avec l’exécution, si bien que ses
  membres s’exécutent jusqu’au bout.
- L’annulation de l’exécution atteint les portées non protégées sous forme
  d’annulation de portée. La `*workflow.CancellationError` propre à
  l’exécution, avec un `ScopeID` vide, atteint ensuite l’attente suivante hors
  de toute portée. Renvoyez cette erreur pour clore l’exécution comme annulée.
  Sur Server 3.75.0, une portée peut encore s’ouvrir après la demande, jusqu’à
  l’arrivée de l’annulation de l’exécution. Il faut pour cela Go 1.21.3 ou une
  version ultérieure. Ensuite, et sur les Server antérieurs dès la demande, aucune
  nouvelle portée ne s’ouvre, et `WithCancellationScope` renvoie le motif
  `cancellation_scope_run_not_active`.
- Les membres d’une portée s’exécutent un par un. `workflow.Parallel`,
  `workflow.All` et `workflow.Select` sont refusés dans une portée. Les workflows enfants acceptent n’importe
  quelle politique d’annulation.
- Depuis la version 1.17.0, une activité dans une portée peut utiliser
  `ActivityCancellationAbandon` lorsque le Server liste `abandon` dans
  `cancellation_scopes.activity_cancellation_policies` (Native 3.67.0 et
  versions ultérieures). L’annulation de la portée laisse l’activité
  s’exécuter jusqu’à son `ScheduleToCloseTimeout`. L’attendre renvoie son
  issue si l’historique a enregistré cette issue avant que l’annulation soit
  livrée à cette attente, et la `*workflow.CancellationError` de la portée
  sinon. Une issue ultérieure est enregistrée, mais ne change pas ce que
  l’attente a renvoyé. Si l’exécution se termine alors que l’activité
  s’exécute encore, le Server l’annule avec le reste du travail ouvert de
  l’exécution. Avec un Server plus ancien, l’activité est refusée avec le motif
  `cancellation_scope_activity_abandon_not_supported`.
- Depuis la version 1.14.0, `workflow.AwaitSignal`, `workflow.AwaitCondition` et
  les futures préparés de signal et de condition rejoignent la portée lorsque le
  Server liste `signal_wait` et `condition_wait` comme membres de portée (Native
  3.63.0 et versions ultérieures). L’annulation de la portée annule une attente
  ouverte et son délai, et l’attente renvoie la `*workflow.CancellationError` de
  la portée. Une attente qui a retourné avant garde son résultat, et un signal
  qui arrive après l’annulation est mis en mémoire tampon pour le prochain
  `AwaitSignal` de son nom. Avec un Server plus ancien, une attente qui
  s’ouvrirait dans une portée est refusée.
- Une fois l’annulation de la portée livrée, aucune nouvelle étape ne démarre dans
  cette portée. Depuis la version 1.22.0, chaque étape suivante y renvoie aussitôt
  la même `*workflow.CancellationError`. Faites le nettoyage après la portée, ou
  dans une portée où `Shielded` est activé.
- Depuis la version 1.22.0, une étape refusée n’est pas une erreur dans votre
  workflow. La tâche de workflow échoue avec une
  `*workflow.CancellationScopeError`, le worker la journalise et le Server relance
  la tâche. Un worker capable d’exécuter l’étape poursuit alors l’exécution. Dans
  les versions antérieures, le workflow recevait l’erreur, et une saga exécutait
  sa compensation.

Les portées exigent un Server qui annonce `cancellation_scopes` en version 1
(Native 3.58.0 et versions ultérieures) et un worker qui a négocié
l’annulation coopérative des workflows. Avec un Server plus ancien, l’ouverture
d’une portée est refusée avec le motif
`cancellation_scope_execution_not_supported`. Les historiques enregistrés avec
des portées se relisent avec `worker.ReplayExport`. `workflowtest` v1.6.0 et
versions ultérieures exécutent Native 3.58.0, donc aussi les portées. Consultez les
[portées d’annulation](/docs/features/cancel-and-terminate#cancellation-scopes) pour le
comportement commun à tous les SDK.

Pour arrêter une exécution immédiatement et sans nettoyage, annulez-la ou
forcez son arrêt :

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` clôt l’exécution avec le statut `cancelled` et `Terminate` avec le
statut `terminated`. Aucun des deux n’exécute le code de nettoyage du
workflow. `receipt.CommandID` identifie la commande du serveur. Le motif est
facultatif, jusqu’à 1000 caractères. Une exécution déjà terminée est refusée
avec une `*client.Error` dont le `Code` vaut `run_not_active`, et une
exécution qui n’est plus l’exécution courante avec
`historical_run_command_rejected`. Consultez
[Annuler et forcer l’arrêt](../features/cancel-and-terminate.md).

Lorsqu’une exécution démarrée avec `client.StartOptions.TimeoutCleanup`
atteint son échéance de travail, son attente renvoie une
`*workflow.CancellationError` dont la `Cause` est
`workflow.CancellationTimeout` ; les autres annulations signalent
`workflow.CancellationRequested`. Consultez
[Nettoyage déclenché par l’échéance](../features/timeouts.md#timeout-cleanup).

## Flux de workflow {#workflow-streams}

Un flux de workflow est un journal de sortie nommé, propre à une exécution, que
le Server conserve. Depuis la version 1.11.0, le code du workflow émet vers un
flux et les clients le lisent. [Workflow Streams](/docs/polyglot/workflow-streams/)
décrit le modèle commun à tous les SDK.

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

Le premier ajout ouvre le flux. Chaque émission est enregistrée avec la tâche
de workflow, comme `SideEffect`, et la relecture ne l’émet pas de nouveau. Les
clés d’idempotence des éléments dérivent de l’identité de commande de la tâche
et de la position de l’émission : une tâche rejouée conserve donc ses offsets.
Une émission n’attend pas et ne fait pas avancer `ctx.Now()`.
`workflow.AppendStreamWithOptions` fixe une limite d’arriéré, et
`workflow.FailStream` termine le flux avec un motif que voient les lecteurs. Un
flux fermé est conservé pendant sa rétention : zéro applique la valeur par
défaut du Server, une heure, et le maximum est de 30 jours.

L’émission exige un Server qui annonce `workflow_stream_directives`, soit
Native Server 3.62.0 ou une version ultérieure. Les Servers antérieurs
ignoraient l’émission : sur eux, le worker fait échouer la tâche de workflow
avec `workflow_stream_directives_unavailable`.

Côté client, `sdk.WorkflowStream(workflowID, runID, name)` renvoie un handle
sans effectuer de requête, et `sdk.ListWorkflowStreams` liste les flux d’une
exécution :

```go
progress, err := sdk.WorkflowStream(handle.WorkflowID, handle.RunID, "progress")
if err != nil {
	return err
}
page, err := progress.Read(ctx, offset, client.WorkflowStreamReadOptions{Wait: 30 * time.Second})
if err != nil {
	return err
}
for _, item := range page.Items {
	var update map[string]any
	if err := item.Decode(&update); err != nil {
		return err
	}
	// apply the update
}
offset = page.NextOffset // store it once the page's effects are durable
```

`Read` renvoie les éléments à partir d’un offset inclusif et, avec `Wait`,
interroge en longue attente jusqu’à 60 secondes pour de nouveaux éléments.
Annuler `ctx` annule l’interrogation. `page.Terminal` indique que le flux est
terminé et que la lecture a atteint sa fin. Un handle peut aussi faire
`Describe`, `Append`, `Close` et `Fail` sur le flux. Un ajout client est un
producteur externe : donnez à ses éléments des clés d’idempotence stables pour
qu’un ajout rejoué conserve leurs premiers offsets. Le `PayloadReference` d’un
élément est une référence externe que le SDK transmet sans l’ouvrir.

## Flux de messages {#message-streams}

Un flux de messages est une boîte de réception ordonnée sur une instance de
workflow. Les producteurs ajoutent des messages avec `client.AppendMessage`,
et le code de workflow les reçoit avec `workflow.ReceiveMessages` ou
`workflow.ReceiveMessage`. Une référence typée `dw.MessageStream` nomme le
flux et son type d’entrée pour les deux côtés :

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

Chaque `workflow.Message` contient le `StreamName`, le `MessageID`, la
`Position` et l’`Input` typé. Une réception attend que le flux contienne un
message que le workflow n’a pas encore reçu, puis renvoie jusqu’à la taille du
lot, de 1 à 100, dans l’ordre des positions. `client.MessageAppend` contient
le `RunID`, la `Position`, la `CursorPosition` et un indicateur `Duplicate`
pour un identifiant de message répété avec la même entrée. Continue-as-new
conserve la position de chaque flux et les messages que l’exécution n’a pas
reçus. La réception exige un Server qui annonce `message_streams`
(Native 3.71.0 et versions ultérieures) ; sans cela, ou sur un worker doté
d’un `Protector` de payload, une réception fait échouer la tâche de workflow
avec `message_streams_unavailable`. Un client doté d’un `Protector` refuse les
ajouts, car le Server remet l’entrée des messages au code de workflow sans
protection. Consultez [Flux de messages](../features/message-streams.md).

## Compensation saga {#saga-compensation}

`workflow.Saga` annule les étapes terminées lorsqu’une étape ultérieure échoue.
Enregistrez une compensation après la réussite de son étape. `Compensate`
exécute les compensations dans l’ordre inverse de leur enregistrement et
renvoie l’erreur que le workflow doit renvoyer :

```go
saga := workflow.NewSaga(workflow.SagaOptions{})
if _, err := workflow.CallActivity(ctx, BookFlight, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
	_, err := workflow.CallActivity(ctx, CancelFlight, trip)
	return err
})
if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
```

Une compensation est du code de workflow ordinaire : la saga n’enregistre
aucun historique propre et se relit comme un nettoyage écrit à la main. Lorsque
toutes les compensations réussissent, `Compensate` renvoie l’échec initial
inchangé. Lorsque l’une échoue, il s’arrête et renvoie une
`*workflow.SagaCompensationError` ; `SagaOptions.ContinueOnError` exécute les
compensations restantes et signale chaque échec. Les `Failures` de l’erreur
indiquent pour chaque compensation son `Name`, son `RegistrationOrder` (à
partir de 1) et son `Err`. L’erreur se déballe vers l’échec initial : l’exécution
échoue donc avec le type et le message de la `*dw.ApplicationError` de cet
échec. Les compensations s’exécutent une à la fois.

La compensation s’exécute aussi après une annulation coopérative : passez la
`*workflow.CancellationError` à `Compensate`. Les attentes suivantes
s’exécutent normalement, les compensations peuvent donc appeler des activités,
et renvoyer le résultat clôt l’exécution comme annulée.

## Erreurs {#errors}

- **Échecs d’activité.** Renvoyez une `*dw.ApplicationError` pour contrôler la
  façon dont un échec franchit les frontières de processus. Son `Type`, son
  `Message`, son indicateur `NonRetryable` et ses `Details` sont transmis au
  Server, et `Cause` reste accessible à `errors.Is` et `errors.As` dans le
  processus. `NonRetryable` est respecté à n’importe quel niveau d’une chaîne
  d’enveloppement. Les autres erreurs sont signalées avec le type
  `GoActivityFailure`.
- **Résultats d’activité.** Dans le code du workflow, utilisez `errors.As` pour lire un échec définitif ou un dépassement de délai enregistré sous la forme d’une `*dw.ActivityError`. Pour une erreur applicative, `Cause` contient le type portable, le message, l’indicateur de nouvelle tentative et les détails décodés, et `Causes` liste les causes portables enregistrées (`Type` et `Message`), en commençant par la cause immédiate. Un dépassement de délai renseigne `TimeoutKind` et `TimeoutMessage` et laisse `Cause` à `nil`. `TimeoutKind` est un `dw.TimeoutKind`, comme `dw.TimeoutStartToClose`, `dw.TimeoutScheduleToStart`, `dw.TimeoutScheduleToClose` ou `dw.TimeoutHeartbeat`. Pour une erreur applicative, utilisez `errors.As` avec une cible de type `*dw.ApplicationError`, ou `dw.IsApplicationErrorType(err, "CardDeclined")` pour en comparer le type.
- **Résultats de workflow enfant.** Un enfant clos sans avoir abouti renvoie
  une `*dw.ChildWorkflowError` avec le `WorkflowType`, l’`InstanceID` et le
  `RunID` de l’enfant, un `dw.ClosedReason` et, dans `Cause`, l’échec
  applicatif lorsque l’enfant en a enregistré un.
- **Erreurs de workflow.** Une erreur renvoyée par un workflow fait échouer
  l’exécution. La `*dw.ApplicationError` la plus interne de la chaîne
  d’enveloppement fournit le type, le message et les détails de l’échec, et
  une décision `NonRetryable` présente à n’importe quel niveau de la chaîne
  est conservée. Toute autre erreur fait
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

## Causes des échecs d’activité {#activity-failure-causes}

À partir de v1.0.0, une activité peut signaler pourquoi elle a échoué avec une chaîne de causes portables. Définissez un `*dw.FailureCause` comme `Cause` de l’`ApplicationError` que renvoie l’activité, et chaînez d’autres causes par son propre `Cause`, la cause immédiate en premier :

```go
return dw.Unit{}, &dw.ApplicationError{
	Type:    "ledger.limit_exceeded",
	Message: "The ledger limit was exceeded",
	Cause: &dw.FailureCause{
		Type:    "ledger.storage_busy",
		Message: "Storage busy",
		Cause:   &dw.FailureCause{Type: "ledger.connection_reset", Message: "Connection reset"},
	},
}
```

Le code de workflow les lit dans `ActivityError.Causes` :

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

Le worker n’envoie des causes que lorsque sa réponse d’enregistrement annonce la capacité `activity_failure_cause_chain`, ce qui nécessite le Server natif 3.54.0 ou ultérieur avec `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Un worker doté d’un protecteur de payloads n’en envoie aucune. La liste s’arrête au premier maillon qui n’est pas un `*dw.FailureCause`, y compris un wrapper `fmt.Errorf` ou un `errors.Join`, et à la première cause qui ne tient pas dans les limites annoncées. Les chaînes ne sont jamais rognées ni tronquées. Si le Server refuse la liste, le worker journalise le refus sans le texte des causes et signale le même échec une fois de plus sans causes. Les causes ne changent jamais le type signalé, les détails ni la décision de nouvelle tentative.

Les workers de workflow enregistrent `activity_failure_cause_chain_reader`. Mettez-les à niveau avant d’activer le réglage du Server. Une exécution qui conserve des causes ne s’exporte que sous forme d’enveloppe portable : `handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` la demande et la vérifie, et `worker.ReplayExport` la rejoue. L’ordre de déploiement est décrit dans [Chaînes de causes des échecs d’activité](../failures-and-recovery.md#activity-failure-cause-chains).

## Protection des payloads {#payload-protection}

La protection des payloads scelle les valeurs métier avec des clés que votre
application détient : le Server et ses opérateurs ne stockent que du texte
chiffré. Définissez le même `payload.Codec` dans `client.Config.PayloadCodec`
et `worker.Config.PayloadCodec`, avec l’espace de noms écrit exactement comme
il est enregistré sur le Server :

```go
keyring, err := payloadcrypto.NewKeyring("2026-12", []payloadcrypto.Key{
	{ID: "2026-06", Bytes: previousKey},
	{ID: "2026-12", Bytes: currentKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}

sdk, err := client.New(client.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	PayloadCodec: codec,
})
if err != nil {
	return err
}
w := worker.New(&registry, worker.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	TaskQueue:    "payments",
	WorkerID:     "payments-worker-1",
	PayloadCodec: codec,
})
```

- **Clés.** Le module `payloadcrypto` (`v0.3.0`) fournit un `Keyring`
  XChaCha20-Poly1305. Chaque `payloadcrypto.Key` possède un `ID` stable (1 à
  128 lettres, chiffres, `.`, `_`, `:` ou `-`) et 32 `Bytes` de clé issus de
  votre stockage de secrets. `NewKeyring(writerID, keys)` scelle les nouvelles
  valeurs avec la clé d’écriture et ouvre les valeurs scellées avec n’importe
  quelle clé du trousseau. Un identifiant d’écriture vide produit un trousseau
  en lecture seule.
- **Rotation.** Construisez un nouveau trousseau avec les anciennes clés et un
  nouvel identifiant d’écriture, et conservez les anciennes clés tant qu’un
  historique conservé les utilise encore.
- **Migration.** `Codec.AllowPlainRead` lit aussi les trames Avro ordinaires
  pendant que les exécutions existantes passent à la protection. Les écritures
  avec un `Protector` sont toujours protégées.
- **Votre propre protecteur.** `payload.Protector` a des méthodes `Seal` et
  `Open` sur des trames `avro.ProtectedValue`. `payload.Context` lie chaque
  payload à son espace de noms et à une `payload.Boundary`, comme
  `payload.ActivityInput`, et `Context.AssociatedData(keyID)` renvoie les
  octets authentifiés. Les échecs correspondent à `payload.ErrKeyUnavailable`,
  `ErrAuthenticationFailed`, `ErrProtectionRequired` et aux autres erreurs de
  `payload`.
- **Commandes.** Les signaux avec clé et toutes les mises à jour doivent être
  préparés, comme décrit dans [Signaux](#signals) et [Mises à jour](#updates),
  afin qu’une nouvelle tentative envoie le texte chiffré d’origine. Un worker
  doté de gestionnaires de signal, de mise à jour ou de requête de lecture
  vérifie, avant de s’enregistrer, que le Server prend en charge les signaux,
  mises à jour et requêtes de lecture protégés.

Le protecteur s’exécute simultanément sur les slots du worker : il doit donc
pouvoir être utilisé de façon concurrente. Consultez [Protéger les charges
utiles](./payload-protection.md) pour savoir ce que couvre la protection et
comment effectuer une rotation des clés entre SDK.

## Stockage externe des payloads {#external-payload-storage}

Lorsqu’un espace de noms dispose d’un stockage externe des payloads, le Server
conserve les gros payloads dans son stockage objet et l’historique contient
une référence. Les workers Go et `Handle.Result` résolvent les références et
vérifient leur taille et leur empreinte avant le décodage. Avec un
`Protector`, les workers placent dans le stockage externe les résultats
protégés d’activités et de workflows qui dépassent le seuil de l’espace de
noms.

Depuis la version 1.6.0, le client et le worker peuvent stocker
automatiquement les gros payloads. Activez l’option dans chaque configuration :

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

Avec `client.Config.OffloadLargePayloads`, les entrées de `Start`,
`StartNamed`, `Signal`, `SignalWithRequestID`, `SignalWithStart`, `Query` et
des mises à jour suivent la politique de l’espace de noms fournie par
`GET /api/cluster/info`, avec les mêmes règles que les clients PHP, Python et
Rust :

- Une entrée encodée plus grande que `threshold_bytes` est téléversée et
  envoyée sous forme de référence. La taille est mesurée après tout
  `Protector`. Une entrée exactement au seuil reste en ligne.
- Tant que la requête reste plus grande que la limite de payload du Server,
  la plus grande entrée restante est également téléversée.
- L’appel renvoie une `*client.Error` et n’envoie rien lorsqu’une entrée
  dépasse le maximum de stockage (`external_payload_oversized`), lorsque la
  requête ne peut pas tenir (`payload_too_large`) ou lorsqu’une entrée doit
  être stockée mais que le stockage de l’espace de noms n’est pas disponible
  (`external_payload_unavailable`). Il n’y a pas de repli en ligne.

Le client lit la politique au plus une fois par minute. `Query` lit aussi un
résultat qu’un worker a stocké par référence.

Avec `worker.Config.OffloadLargePayloads`, les résultats non protégés
d’activités et de workflows au-dessus du seuil sont stockés de la même
manière. À partir du Go SDK v1.8.0, les grands résultats de mises à jour et
d’effets de bord sont eux aussi stockés de la même manière lorsque le serveur
indique Native Server 3.58.0 ou une version ultérieure
([server#1805](https://github.com/durable-workflow/server/pull/1805)). Avec un SDK
antérieur ou un serveur plus ancien, ils restent en ligne lorsqu’ils ne sont
pas protégés, car Native Server 3.57.0 n’accepte une référence à cet endroit
que pour un payload protégé
([server#1802](https://github.com/durable-workflow/server/issues/1802)).

Sans cette option, un client ne stocke une entrée que si vous le demandez.
Appelez `Offload` sur
un signal ou une mise à jour préparés avant le premier `Submit`, et
enregistrez la valeur renvoyée pour chaque nouvelle tentative :

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
prepared, err = prepared.Offload(ctx, sdk)
if err != nil {
	return err
}
receipt, err := prepared.Submit(ctx, sdk)
```

Pour une relecture hors ligne, transmettez les
octets stockés dans `ReplayOptions.ExternalPayloads`, indexés par identifiant
de référence ; la relecture n’effectue aucune requête réseau.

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

`worker.ReplayExport` relit un export d’historique natif, et
`worker.ReplayContinuation` relit une exécution continuée en la confrontant à
l’entrée enregistrée de son successeur. Le relecteur hors ligne utilise le
même comparateur de commandes et le même registre que le worker actif, et
s’exécute avec une échéance de 30 secondes lorsque `ctx` n’en a pas.

`ReplayExportWithOptions`, `ReplayDirectoryWithOptions` et
`ReplayContinuationWithOptions` acceptent un `worker.ReplayOptions` :

| Champ | Rôle |
| --- | --- |
| `MaxBundleBytes` | La taille maximale d’export acceptée, 64 Mio si zéro. Un export plus volumineux renvoie `*worker.ExportTooLarge`. |
| `SigningKey` | Exige une signature valide sur les exports portables. |
| `PayloadCodec`, `PayloadNamespace` | Ouvrent les payloads protégés. Fournissez l’espace de noms depuis une configuration de confiance, par exemple avec un trousseau `payloadcrypto` en lecture seule. |
| `ExternalPayloads` | Les octets stockés des payloads référencés, indexés par identifiant de référence. |
| `ConditionBindings` | Associent une condition enregistrée par un autre SDK à un prédicat Go. |

Le paquet expérimental `worker/interop` relit des historiques enregistrés par
un autre SDK pendant le portage d’un workflow vers Go :
`interop.ReplayActivity` et `interop.ReplayChildWorkflow` font correspondre
des arguments Avro positionnels, `interop.RecordedVersion` lit un marqueur de
version enregistré, et `interop.ConditionBinding` remplit
`ReplayOptions.ConditionBindings`. Ne les utilisez que dans des workflows
enregistrés pour la relecture hors ligne.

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
- `durable_workflow_worker_sticky_cache`, étiqueté avec `task_queue` et
  `outcome` (`hit`, `miss`, `eviction` ou `forced_cold_replay`), depuis la
  version 1.13.0 avec l’[exécution sticky](#sticky-execution)

Les routes sont des modèles bornés, comme
`/workflows/{workflow_id}/runs/{run_id}`. Limitez le nombre de noms de files
de tâches pour maîtriser la cardinalité des étiquettes. Laissez `Metrics` à
nil pour désactiver l’enregistrement. Le paquet `metrics` exporte les noms
sous forme de constantes, comme `metrics.WorkerTasks`. Intégrez
`metrics.NoopRecorder` pour n’implémenter que les méthodes nécessaires. Un
recorder doit pouvoir être utilisé de façon concurrente.

Le module `otel` (`v0.4.0`) transmet les mêmes instruments à un meter
OpenTelemetry :

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

L’exemple importe `go.durable-workflow.com/sdk/otel` sous le nom `dwotel`.

Le client et le worker acceptent un `*slog.Logger`. Les journaux d’échec de
tâche du worker contiennent l’identité de la tâche et un code d’échec typé,
mais pas le texte de l’erreur, qui pourrait contenir des valeurs de payload.
Utilisez `ctx.Logger()` dans le code de workflow et des gestionnaires, et
`worker.ActivityLogger(ctx)` dans les activités.

## Traçage {#tracing}

Pour relier une requête du client à la trace de votre application, associez un
trace parent W3C à son contexte :

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

Le client envoie un trace parent de version 00 avec les démarrages, signaux,
mises à jour et demandes d’annulation lorsque le contexte de trace est activé
sur Native Server (`DW_OBSERVABILITY_CONTEXT_ENABLED=true`). Native 3.40.0 a
ajouté les démarrages, signaux et mises à jour, et 3.41.0 l’annulation. Une
valeur invalide efface le parent. `tracecontext.TraceParent(ctx)` le relit, et
`tracecontext.ValidTraceParent` en vérifie un.

Lorsque le Server fournit un contexte de trace, `worker.ActivityLogger(ctx)`
ajoute `trace_id` et `trace_parent_span_id` à partir du contexte de démarrage
de l’exécution, et les journaux des workflows en cours portent les mêmes
identifiants.

Le module `otel` (`v0.4.0`) crée un span pour chaque tâche de workflow et chaque tentative d’activité. Placez son intercepteur en premier dans `worker.Config.Interceptors` :

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

Les spans s’appellent `durable.workflow.task` et `durable.activity.attempt` et portent les mêmes attributs d’identifiants que les SDK PHP, Python et Rust, jamais de payloads ni de textes d’erreur. Le parent d’un span est le trace parent de l’exécution quand le Server en a fourni un ; sinon, le span démarre une nouvelle trace. Le contexte du callback de l’activité porte le span de la tentative.

Pour créer plutôt des spans de tâches de workflow avec votre propre
traceur, définissez `worker.Config.StartWorkflowTrace`. Ce hook reçoit un
`worker.WorkflowTrace` avec le `TraceParent` de l’exécution et le
`CommandTraceParent` du signal, de la mise à jour ou de l’annulation qui a
réveillé la tâche, et peut renvoyer une fonction qui termine le span. Le hook
est marqué `Experimental:` car des spans de tâches intégrés pourraient le
remplacer.

## Tester des workflows en processus {#in-process-tests}

`worker.RunWorkflowInProcess` exécute un workflow avec le moteur de relecture
du worker, une horloge virtuelle et les simulations d’activité de votre
registre. Les temporisateurs sautent directement à leur heure planifiée, et
l’exécution renvoie un historique que vous pouvez relire :

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	t.Fatal(err)
}
if err := worker.RegisterActivity(&registry, ChargeCard, fakeCharge); err != nil {
	t.Fatal(err)
}
start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ProcessOrder, OrderInput{OrderID: "1042"}, start)
if err != nil {
	t.Fatal(err)
}
if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
	t.Fatal(err)
}
```

`run.Result` est le résultat typé. Lorsque le workflow renvoie une erreur,
l’appel la renvoie avec l’historique de l’exécution en échec. Il prend en
charge les activités réussies avec les options par défaut, les activités
locales réussies et les temporisateurs séquentiels. La simulation d’une
activité locale s’exécute une fois, et l’historique l’enregistre comme le fait
Native. Une simulation manquante ou en échec, ou une autre commande, renvoie
une erreur avec l’historique enregistré jusque-là. Donnez à chaque test
parallèle son propre `Registry`.

## Tester avec un serveur de développement {#testing}

Le module `workflowtest` (`v1.19.16`) démarre pour chaque test un serveur de
développement `dw` isolé, avec un port de bouclage libre, ses propres données
SQLite et un nouveau jeton. Au premier usage, il télécharge et vérifie la CLI
2.39.0 épinglée, dont le serveur intègre Native Server 3.74.0 :

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` capture une exécution sous
forme d’export d’historique pour `worker.ReplayExport`. `server.Restart(t)`
arrête le serveur et le redémarre sur place, avec la même adresse et les mêmes
données, afin qu’un test puisse vérifier qu’une exécution survit à un
redémarrage du Server.

## Vérifier le code de workflow avec workflowcheck {#workflowcheck}

Le module `analyzer` (`v0.2.0`) fournit `workflowcheck`, un analyseur
`go vet` qui détecte le code de workflow incompatible avec la relecture.
Compilez-le, puis exécutez-le sur vos paquets de workflows :

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

Il vérifie les fonctions dont le premier paramètre est un `workflow.Context`
ou un `workflow.ReadOnlyContext`, ainsi que les appels qu’elles effectuent
dans le paquet, à la recherche de lectures de l’horloge système, de valeurs
aléatoires, d’itérations sur des maps, de goroutines et de canaux, et
d’entrées/sorties courantes sur le système de fichiers, HTTP et les bases de
données. Il signale aussi les opérations durables dans les gestionnaires en
lecture seule, les prédicats de condition et les callbacks de `SideEffect`.
Un paquet sans fonction de workflow produit un diagnostic, de sorte qu’une
mauvaise sélection de paquets est visible en CI. Le code atteint par un
dispatch dynamique ou dans un autre paquet nécessite toujours une revue et des
tests de relecture. `analyzer.WorkflowCheck` est l’`*analysis.Analyzer` à
utiliser dans votre propre driver.

## Stabilité de l’API {#api-stability}

Le SDK Go suit le versionnage sémantique. En v1, les identifiants exportés
conservent leur sens, sauf ceux dont la documentation contient un paragraphe `Experimental:`, qui
peuvent changer dans une version mineure :

- le paquet `worker/interop`
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` et `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` et `worker.ShapeMismatchReport`

Les options forment une seule structure, et les opérations qui n’en ont
généralement pas besoin ont une forme courte et une forme `WithOptions`. Les
durées sont des `time.Duration`. Les valeurs du Server issues d’un ensemble
fermé sont des chaînes typées avec des constantes : `dw.RunStatus`,
`dw.ClosedReason` et `dw.TimeoutKind`. `metrics.Recorder` et
`payload.Protector` ne recevront pas de nouvelles méthodes ; les capacités
ultérieures arriveront sous forme d’interfaces facultatives.
[Passer à la v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
liste tous les changements depuis la v0.33.

## Pas encore pris en charge {#not-yet-supported}

La version 1.21.0 ne fournit pas :

- la sélection de la première complétion sur plus de deux futures, ou sur des
  paires autres que celles listées pour `workflow.Select`
- les attentes de condition dans un groupe avec d’autres types, ou les groupes
  d’attentes de condition dans un workflow qui a des gestionnaires de mise à
  jour
- la remise de l’annulation à un groupe qui contient un workflow enfant, ou à
  une sélection avec un membre enfant ou signal
- l’enregistrement d’attributs de recherche ; consultez
  [Attributs de recherche](../features/search-attributes.md)

Chaque fonctionnalité est ajoutée à ce guide lorsqu’elle est disponible sur la
branche principale du SDK.

## Intégration Laravel Go {#laravel-go}

L’[intégration Laravel Go](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0) connecte une application Laravel Go à Durable Workflow. Elle nécessite Go 1.27 ou une version ultérieure. Créez une application, prévisualisez les modifications de l’installateur, puis appliquez-les.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

L’installateur enregistre le paquet et crée une fonction `durable.Register` pour vos workflows et activités. Ajoutez-y vos gestionnaires et [configurez la base de données de l’application Laravel](https://laravel.com/go/docs/installation#databases-and-migrations). Démarrez le serveur local Durable Workflow dans un terminal.

```sh
dw server:start-dev
```

Dans un second terminal, démarrez Laravel depuis le répertoire de l’application.

```sh
laravel dev
```

L’intégration lit les [variables d’environnement communes aux SDK](./sdk-environment.md). Laravel démarre le worker et le recharge lorsque le code Go change. À l’arrêt, le worker cesse d’interroger la file et laisse aux tâches en cours le temps de se terminer. La file de tâches par défaut est `default`. Consultez la [configuration manuelle](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup) et l’[exemple d’approbation](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval) pour les identifiants locaux, l’initialisation personnalisée et les gestionnaires de requêtes.

Utilisez un lien de signal signé pour les demandes d’approbation envoyées par e-mail. L’ouverture du lien affiche un formulaire de confirmation. Si le formulaire est envoyé plusieurs fois, un seul signal est enregistré pour l’exécution sélectionnée. [Liens de signal signés](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## Pour aller plus loin {#further-reading}

- [Site du SDK Go](https://go.durable-workflow.com/)
- [Code source et README du SDK Go](https://github.com/durable-workflow/sdk-go)
- [Ce que prend en charge chaque SDK](/docs/capabilities/)
- [Protocole worker](./worker-protocol.md)
- [Protocole Avro Value](./avro-value-protocol.md)
- [Neutralité des SDK](/docs/sdk-neutrality/)
