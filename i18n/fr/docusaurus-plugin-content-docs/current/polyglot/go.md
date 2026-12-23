---
sidebar_position: 6
title: SDK Go
description: Installez le SDK Go, exécutez et testez un worker, et découvrez ce qui change par rapport aux autres langages.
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

Si vous débutez, suivez d’abord le [démarrage
rapide](/docs/quickstart/#choose-one-language) et [Votre deuxième
workflow](/docs/second-workflow/), tous deux en Go. Cette page présente un
worker complet pour un vrai service et ce qui est différent en Go. La
[documentation Go](https://go.durable-workflow.com/) contient toutes les
fonctions et tous les types.

## Installer {#install}

```sh
%%artifact.goGetCommand%%
```

Le SDK a besoin de Go 1.26 ou plus récent.

## Se connecter et exécuter un worker {#worker}

Le SDK ne lit aucune variable d’environnement de lui-même. Lisez-les dans votre
programme, avec les [noms communs à tous les SDK](./sdk-environment.md) :

```go title="main.go"
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	OrderID string `json:"order_id"`
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Ship         = dw.Activity[Order, string]("orders.ship")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	return workflow.CallActivityWithOptions(ctx, Ship, order, workflow.ActivityOptions{
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts: 5,
			Backoff:     []time.Duration{2 * time.Second},
		},
	})
}

func ship(ctx context.Context, order Order) (string, error) {
	return "label for " + order.OrderID, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if len(os.Args) > 1 && os.Args[1] == "start" {
		if err := start(ctx); err != nil {
			log.Fatal(err)
		}
		return
	}

	var registry worker.Registry
	if err := errors.Join(
		worker.RegisterWorkflow(&registry, ProcessOrder, processOrder),
		worker.RegisterActivity(&registry, Ship, ship),
	); err != nil {
		log.Fatal(err)
	}
	host, err := os.Hostname()
	if err != nil {
		log.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"), // "default" if empty
		TaskQueue: "orders",
		WorkerID:  "orders-" + host,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}

func start(ctx context.Context) error {
	sdk, err := client.New(client.Config{
		Endpoint:  os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:     os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		Namespace: os.Getenv("DURABLE_WORKFLOW_NAMESPACE"),
	})
	if err != nil {
		return err
	}
	handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID: "order-1042",
		TaskQueue:  "orders",
	}, Order{OrderID: "order-1042"})
	if err != nil {
		return err
	}
	result, err := handle.Result(ctx)
	if err != nil {
		return err
	}
	fmt.Println(result)
	return nil
}
```

`go run .` démarre le worker, et `go run . start` démarre une commande et attend
son résultat.

- **Noms :** chaque workflow, activité, signal, requête de lecture et mise à
  jour a un nom et des types Go, définis une seule fois avec `dw.Workflow`,
  `dw.Activity`, etc. C’est le nom qui compte. Vous pouvez renommer la fonction
  Go, et un worker dans un autre langage peut utiliser le même nom.
- **`WorkerID` :** chaque processus en cours a besoin du sien. Avec deux workers
  sur une même machine, ajoutez autre chose au nom d’hôte. Si deux processus
  partagent un ID, chacun perturbe les activités de l’autre.
- **Ce qui s’exécute en même temps :** dix tâches de workflow et dix activités
  par défaut.
- **Arrêt :** après un SIGTERM ou Ctrl+C, le worker n’accepte plus de nouvelles
  tâches et laisse 20 secondes à celles en cours pour se terminer. Laissez un
  peu plus de temps à votre conteneur avant de le tuer.

## Tester {#testing}

Le module `workflowtest` démarre un vrai Server pour chaque test. La première
fois, il télécharge `dw` :

```sh
go get go.durable-workflow.com/sdk/workflowtest@latest
```

```go title="main_test.go"
package main

import (
	"testing"

	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflowtest"
)

func TestProcessOrder(t *testing.T) {
	server := workflowtest.StartDevServer(t)

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		t.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, Ship, ship); err != nil {
		t.Fatal(err)
	}
	w := worker.New(&registry, worker.Config{
		Endpoint: server.Endpoint(), Token: server.Token(), TaskQueue: "orders", WorkerID: "test",
	})
	go w.Run(t.Context())

	sdk, err := client.New(client.Config{Endpoint: server.Endpoint(), Token: server.Token()})
	if err != nil {
		t.Fatal(err)
	}
	handle, err := client.Start(t.Context(), sdk, ProcessOrder,
		client.StartOptions{WorkflowID: "order-1", TaskQueue: "orders"}, Order{OrderID: "order-1"})
	if err != nil {
		t.Fatal(err)
	}
	result, err := handle.Result(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if result != "label for order-1" {
		t.Errorf("result is %q", result)
	}
}
```

## Ce qui est différent en Go {#differences}

### Du code qui peut être rejoué {#replay-safe-code}

Après un redémarrage, le worker exécute de nouveau votre workflow depuis le
début, avec les résultats enregistrés. Il doit alors suivre les mêmes étapes
dans le même ordre. Dans un workflow, écrivez :

| Au lieu de | Ceci |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep` | `workflow.Sleep` |
| `rand`, une bibliothèque d’UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| `go`, `sync.WaitGroup` | `workflow.Parallel` |
| `select` | `workflow.Select` |
| un `range` sur une map qui démarre des étapes | des clés triées |
| HTTP, des fichiers, une base de données | une activité |

Avant de changer les étapes d’un workflow qui a des exécutions ouvertes, lisez
[Modifier un workflow pendant que des exécutions sont
ouvertes](../features/versioning.md).

### Trouver ces erreurs en CI {#workflowcheck}

`workflowcheck` signale la plupart de ces erreurs. Exécutez-le sur les paquets
qui contiennent vos workflows :

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@latest
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./...
```

Il ne voit pas le code d’autres paquets que votre workflow appelle.

### Une seule struct en entrée {#typed-references}

Un workflow, une activité ou un signal prend une seule struct. S’il n’y a pas
d’entrée ou pas de résultat, utilisez `dw.Unit`. Les tags `json` déterminent les
noms de champs que voient les workers dans d’autres langages.

### Attendre la première de plusieurs étapes {#selection}

`workflow.Select` prend deux étapes, et seulement certaines paires, comme une
activité et un minuteur. [La liste
complète](https://go.durable-workflow.com/sdk/workflow/#Select) se trouve dans
la documentation Go.

## Pour aller plus loin dans la documentation Go {#more}

| Vous voulez savoir | Paquet ou fonction |
| --- | --- |
| Toutes les opérations possibles dans un workflow | [`workflow`](https://go.durable-workflow.com/sdk/workflow/) |
| Comment démarrer et trouver des exécutions, envoyer des signaux et des mises à jour, et gérer les planifications et les espaces de noms | [`client`](https://go.durable-workflow.com/sdk/client/) |
| Les réglages d’un worker, et les heartbeats dans les longues activités | [`worker`](https://go.durable-workflow.com/sdk/worker/) |
| Les types d’erreur, et vos propres erreurs | [`dw`](https://go.durable-workflow.com/sdk/#ApplicationError) |
| Comment rejouer des exécutions enregistrées avant une mise en production | [`worker.ReplayDirectory`](https://go.durable-workflow.com/sdk/worker/#ReplayDirectory) |
| Les métriques | [`metrics`](https://go.durable-workflow.com/sdk/metrics/) |
| Le traçage avec OpenTelemetry | [`otel`](https://go.durable-workflow.com/sdk/otel/) |
| Comment chiffrer les entrées et les résultats | [`payloadcrypto`](https://go.durable-workflow.com/sdk/payloadcrypto/) |

Ce qui fonctionne de la même façon dans tous les langages, comme les signaux,
les minuteurs et les workflows enfants, se trouve sous [Créer des
workflows](../defining-workflows/workflows.md), avec des exemples en Go.

## Laravel Go {#laravel-go}

Dans une application [Laravel Go](https://laravel.com/go), l’installateur ajoute
le SDK et une fonction `durable.Register` pour vos workflows et vos activités.
Avec `--dry-run`, il montre seulement ce qu’il changerait :

```sh
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@latest
```

Il faut Go 1.27 ou une version ultérieure.

Exécutez `dw server:start-dev` dans un terminal et `laravel dev` dans un autre.
Le worker démarre avec votre application. Le
[README](https://github.com/durable-workflow/sdk-go/tree/main/integrations/laravel#readme)
décrit les réglages et donne un exemple avec une approbation par e-mail.

## Mettre à niveau depuis v0 {#upgrade}

[Mise à niveau vers
v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
énumère les changements depuis v0.33.

## Essayer l’application d’exemple {#try-the-sample-app}

[`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp)
n’utilise que la bibliothèque standard, et
[`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel)
est une application Laravel Go. Dans un clone de la Sample App :

```bash
scripts/dev go-nethttp
```
