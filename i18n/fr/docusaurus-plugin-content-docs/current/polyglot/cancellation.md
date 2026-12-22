---
title: Annulation coopérative
description: Demander un nettoyage borné pour un workflow, ses enfants et ses activités.
---

# Annulation coopérative {#cooperative-cancellation}

Server 2.5.0 ajoute l'annulation coopérative via le protocole 1.20. Elle exige
des workers qui activent explicitement la coopération. Vérifiez la découverte
du runtime et les capacités prises en charge par le SDK avant de l'utiliser.

## Demander le nettoyage {#request-cleanup}

Utilisez `requestCancellation()` dans le SDK PHP, `request_cancellation()` en
Python ou Rust, ou la route `request-cancellation` de Server. L'exécution reste
active pendant que le code du workflow traite la demande et effectue le
nettoyage. Un nettoyage réussi termine l'exécution avec l'état `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":30}
```

L'exécution sélectionnée doit toujours être l'exécution courante. Une première
demande acceptée renvoie HTTP 202. Un doublon renvoie HTTP 200 avec l'identité
et l'échéance de la demande d'origine. Modifier le délai dans un doublon ne
prolonge pas le budget de nettoyage.

Le contexte d'annulation immuable expose les identifiants de la demande et de
sa racine, le motif, le demandeur, la source, l'heure d'origine, l'échéance et
la filiation ordonnée. Le code du workflow le reçoit à la frontière de
livraison enregistrée. Les appels terminés auparavant sont relus normalement.
Les fonctions déterministes `deadline()` et `remaining()` permettent au
nettoyage de prendre les mêmes décisions après un redémarrage.

La méthode existante `cancel()` ferme immédiatement une exécution sans
reprendre le nettoyage du workflow. `terminate()` la ferme aussi immédiatement,
avec le résultat `Terminated`.

## Ce que le nettoyage peut utiliser {#cleanup-steps}

Jusqu'à Server 3.74.0 inclus, le nettoyage d'une exécution annulée ne peut
utiliser que certaines étapes :

| Étape | Dans le nettoyage d'une exécution annulée |
| --- | --- |
| Activité, activité locale, temporisateur, effet de bord | Fonctionne |
| Attente d'un workflow enfant démarré avant la demande et qui n'est pas annulé avec l'exécution | Fonctionne |
| Nouveau workflow enfant | Refusée |
| Groupe parallèle ou sélection, par exemple une activité en concurrence avec un temporisateur | Refusée |
| Attente d'une condition ou d'un signal | Refusée |
| Nouvelle portée d'annulation, même protégée | Refusée |
| Mémo, attributs de recherche, marqueur de version | Refusée |

**Une étape refusée fait perdre le reste du nettoyage.** Le Server refuse chaque
tentative de la tâche de workflow, donc aucune étape suivante ne s'exécute. Une
fois le temps de nettoyage écoulé, il ferme l'exécution avec l'état `cancelled`
et le résultat de nettoyage `deadline_expired`.

Pour l'éviter :

- **Exécutez les étapes l'une après l'autre.** Si votre SDK peut démarrer une
  activité sans l'attendre, démarrez-en plusieurs, puis attendez chacune
  d'elles. Elles s'exécutent en même temps sans groupe.
- **Fixez un délai d'expiration à l'activité** au lieu de la mettre en
  concurrence avec un temporisateur.
- **Annulez une portée plutôt que l'exécution** si le nettoyage a besoin de
  plus. Après l'annulation d'une [portée](#cancellation-scopes), toutes ces
  étapes fonctionnent. Faites le travail dans une portée et annulez-la depuis un
  gestionnaire de signal ou de mise à jour. L'exécution se ferme alors comme
  terminée, et non comme annulée, sauf si le workflow la fait échouer.

Un mémo, des attributs de recherche, un marqueur de version et une nouvelle
portée sont aussi refusés entre la demande et la prochaine attente du workflow.
Le workflow ne reçoit alors jamais l'annulation.

## Choisir les politiques des opérations {#choose-operation-policies}

| Politique | Workflow enfant | Activité distante | Activité locale |
| --- | --- | --- | --- |
| TryCancel | Demander le nettoyage de l'enfant et poursuivre celui du parent | Demander l'arrêt du callback et poursuivre le nettoyage du workflow | Arrêter le callback supervisé et poursuivre le nettoyage |
| WaitCancellationCompleted | Attendre le résultat terminal enregistré de l'enfant | Attendre le reçu durable d'arrêt du callback d'origine | Attendre le reçu durable d'arrêt du callback d'origine |
| Abandon | Laisser l'enfant indépendant | Laisser l'activité indépendante sous son délai total fini d'origine | Rejetée avant admission |

La fermeture du parent possède sa propre politique. `RequestCancellation`
transmet une demande coopérative avec la filiation d'annulation d'origine et
une échéance bornée. `RequestCancel` conserve son comportement historique
d'annulation immédiate.

Chaque enfant coopératif hérite de l'identité de la demande racine et du budget
de nettoyage. Un enfant peut recevoir une échéance plus courte, mais ne peut
pas augmenter ce budget. Une opération abandonnée possède une durée de vie
indépendante et ne participe pas à cette attente de nettoyage.

## Supervision et reprise {#supervision-and-recovery}

Les workers coopératifs observent l'annulation indépendamment des heartbeats
des activités de l'application. PHP utilise des processus de callback
supervisés. Python supervise les callbacks asynchrones et synchrones. Rust
supervise les futures des callbacks asynchrones. Les tâches détachées et les
services en aval nécessitent leur propre comportement d'annulation et
d'idempotence.

Le nettoyage peut utiliser un bouclier d'annulation pour effectuer des
activités durables et des temporisateurs ; voir
[ce que le nettoyage peut utiliser](#cleanup-steps). Le bouclier
conserve l'échéance d'origine. Si un worker meurt, son remplaçant relit la même
frontière de livraison et les appels de nettoyage terminés avant de reprendre.
L'expiration ou la terminaison révoque l'autorité d'exécution restante.

La compensation des sagas dans les SDK PHP et Python s’exécute automatiquement sous un bouclier.

Une ancienne tentative d'activité ne peut plus publier de résultat après la
révocation de son autorité. Les effets externes déjà acceptés nécessitent
toujours une idempotence ou une réconciliation au niveau de l'application.

## Portées d'annulation {#cancellation-scopes}

Une portée d'annulation regroupe des activités, des temporisateurs et des
workflows enfants afin que le code du workflow puisse les annuler ensemble
pendant que l'exécution se poursuit. Les portées exigent un worker coopératif
et un Server qui annonce `server_capabilities.cancellation_scopes` en
version 1 : Native Server 3.58.0 et versions ultérieures. Les SDK lisent
cette capacité lors de l'enregistrement du worker.

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Ouvrir une portée | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` ou `ctx.open_cancellation_scope(shield_parent)` |
| L'annuler | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| La protéger | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| L'appel en attente reçoit | `*workflow.CancellationError` avec `ScopeID` renseigné | `WorkflowCancelled` avec un `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Les activités, temporisateurs et workflows enfants démarrés dans la portée
  en sont les membres. Annuler la portée enregistre une commande
  `request_scope_cancellation` à la fin de la tâche de workflow. Rien n'est
  levé à ce moment-là. Un délai de nettoyage facultatif va de 1 seconde à
  1 heure, 30 secondes par défaut.
- Lors d'une tâche de workflow ultérieure, l'appel de la portée sur lequel le
  workflow attend reçoit l'annulation. Le Server révoque l'autorité des
  activités et temporisateurs de la portée et demande à chaque workflow enfant
  de s'annuler selon sa politique d'annulation. Un enfant avec
  `WaitCancellationCompleted` retient la livraison jusqu'à sa clôture.
  Interceptez l'annulation de la portée pour continuer après celle-ci.
- L'historique enregistre la demande et sa livraison, si bien que la relecture
  lève l'annulation au même appel.
- Les portées s'imbriquent. Annuler une portée atteint ses portées internes
  non protégées. Une portée protégée n'est atteinte ni par l'annulation de sa
  portée parente ni par l'annulation de l'exécution, si bien que ses membres
  s'exécutent jusqu'au bout.
- L'annulation de l'exécution atteint toujours chaque portée non protégée. Une
  fois l'annulation d'une exécution demandée, aucune nouvelle portée ne
  s'ouvre. Les portées appartiennent à une seule exécution : une exécution
  issue d'un continue-as-new démarre sans aucune portée.
- Avec Native 3.67.0 et versions ultérieures, une activité dans une portée peut
  utiliser `Abandon` dans Go 1.17.0, PHP 3.62.0, Python 2.54.0 et Rust 6.6.0, lorsque le
  Server liste
  `abandon` dans `cancellation_scopes.activity_cancellation_policies`.
  L'annulation de la portée laisse l'activité s'exécuter jusqu'à ce qu'elle se
  termine ou que son délai schedule-to-close expire, et son résultat est
  enregistré comme d'habitude. Une attente ultérieure sur cette activité ne
  renvoie ce résultat que si l'historique l'a enregistré avant la livraison de
  l'annulation de la portée.
- Avec Native 3.63.0 et versions ultérieures, les attentes de signal et de
  condition rejoignent une portée dans Go 1.14.0, PHP 3.60.0, Python 2.51.0 et
  Rust 6.4.0. PHP et Python n'ont pas d'attente de signal distincte, donc seules
  leurs attentes de condition la rejoignent. Les workflows PHP attendent les
  signaux au moyen de conditions sur `signals()`. Go 1.13.0 exécute aussi les
  activités locales dans une portée, via le chemin préparé de Native. Chaque SDK
  documente sa propre prise en charge.
- Un gestionnaire de mise à jour peut annuler la portée dans laquelle le
  workflow attend : en Go avec `workflow.CurrentCancellationScope(ctx).Cancel`,
  en PHP 3.59.0 et versions ultérieures avec
  `QueryContext::requestScopeCancellation()`, en Python 2.53.0 et versions
  ultérieures avec `ctx.request_scope_cancellation()`, et en Rust 6.3.0 et
  versions ultérieures avec `QueryContext::request_scope_cancellation`.

Face à un Server sans cette capacité, l'ouverture d'une portée échoue avec
`cancellation_scope_execution_not_supported` et rien n'est enregistré. Go,
Python et Rust renvoient cette erreur au code du workflow. PHP fait plutôt
échouer la tâche de workflow, si bien que l'exécution reprend une fois le
Server mis à niveau.

Chaque SDK documente ses propres limites. En Go, les membres d'une portée
s'exécutent un par un, et `Parallel`, `All` et `Select` sont refusés dans une
portée. En PHP, le Server décide quels membres une sélection peut associer et
les liste dans `selection_member_pairs`. Avec Native 3.67.0 et versions
ultérieures, PHP 3.62.0 associe aussi un temporisateur à un workflow enfant, à
un groupe d'enfants ou à une attente de condition. En Python, une sélection dans
une portée associe une activité à un
temporisateur, ou un workflow enfant à une attente de condition. Python 2.54.0
avec Native 3.67.0 et versions ultérieures associe aussi un temporisateur à un
workflow enfant, à un groupe d'enfants ou à une attente de condition. Avant
Native 3.63.0, une attente de condition doit être engagée avant l'ouverture de
la portée, et le handle d'un membre de la sélection ne reçoit pas l'annulation.
En Rust, comme en PHP, le Server décide quels membres une sélection peut
associer. Rust 6.6.0 avec Native 3.67.0 et versions ultérieures associe aussi un
temporisateur à un workflow enfant, à un groupe d'enfants ou à une attente de
condition. Consultez le
[guide Go](/docs/polyglot/go#cancellation-scopes), les sites des SDK
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) et
[Rust](https://rust.durable-workflow.com/), ainsi que le README de chaque SDK.

## Inspecter la cascade {#inspect-the-cascade}

Les diagnostics d'exécution exposent `cancellation_cascade`, avec la demande
racine, les exécutions participantes, les tentatives d'activité, les
politiques, les reçus d'arrêt, les échéances et les résultats du nettoyage.
La CLI et Waterline présentent la même vue.

Le cycle de vie distingue `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` et `terminated`. Une vue incomplète indique ce qui ne peut
pas être vérifié au lieu de considérer l'absence d'un reçu comme une réussite.

Une demande visant une attribution active à un worker incompatible renvoie un
refus de capacité explicite sans enregistrer d'annulation partielle. Mettre à
jour une inscription ne met pas à jour une attribution déjà émise.

## Périmètre de la version {#release-boundary}

Les demandes portant sur une exécution entière, les politiques des enfants et
activités, le nettoyage protégé borné, la reprise et l'inspection des cascades
constituent la version prise en charge.

Les [portées d'annulation](#cancellation-scopes) exigent Native Server 3.58.0
ou ultérieur et une version du SDK qui les inclut : Go v1.7.0, PHP 3.58.0,
Python 2.50.0 ou Rust 6.1.0 et versions ultérieures.

Consultez la [spécification du protocole worker](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
pour les formes exactes des demandes, reçus et capacités. Les guides d'écriture
propres aux langages se trouvent dans le [guide Go](/docs/polyglot/go) et sur
les sites des SDK [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) et
[Rust](https://rust.durable-workflow.com/).
