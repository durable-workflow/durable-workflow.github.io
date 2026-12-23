---
title: Appels de service entre espaces de noms
description: Publier une opération de service et l’appeler durablement depuis un autre espace de noms.
---

import SdkSupport from '@site/src/components/SdkSupport';

# Appels de service entre espaces de noms {#cross-namespace-service-calls}

Une opération de service, également appelée opération Nexus, est l’appel durable pris en charge entre espaces de noms d’un même cluster Durable Workflow. Elle est adressée par l’espace de noms cible et le triplet endpoint/service/opération. Un workflow enfant ou un signal ordinaire reste dans son espace de noms. Ni le nom d’une file ni un autre langage ne change cette règle.

## Choisir une interface prise en charge {#choose-a-supported-authoring-surface}

Prise en charge dans le code de workflow : <SdkSupport feature="service_calls" />.

| Appelant | Interface publiée | Espace de noms cible |
| --- | --- | --- |
| Go SDK | Avec Native Server 3.64.0 ou version ultérieure : `workflow.CallServiceOperation(...)` ([Go SDK #295](https://github.com/durable-workflow/sdk-go/issues/295)) | `workflow.ServiceOperationOptions{Namespace: "billing"}` |
| PHP SDK | `WorkflowContext::serviceOperation()` | Option de tableau `['namespace' => 'billing']` |
| Python SDK | `yield context.call_nexus_service(...)` | Argument nommé `target_namespace='billing'` |
| Rust SDK | `ctx.call_nexus_service_with_options(...)` | `options.target_namespace = Some("billing".into())` sur un `NexusServiceOptions::new()` ([documentation Rust](https://rust.durable-workflow.com/durable_workflow/struct.NexusServiceOptions.html)) |
| TypeScript SDK | Depuis 0.6.0 : `ctx.serviceOperation(...)` ([référence de l’API TypeScript](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#serviceoperation)) | Option `namespace: 'billing'` |

:::note Transporteurs invocables
Le Server exécute les appels de service écrits dans le code du workflow à partir de la version 3.64.0. À partir de la version 3.68.0, il exécute aussi les opérations liées à un transporteur invocable (`invocable_http`) : il envoie l'appel à un transporteur que l'opérateur déclare dans le fichier désigné par `DW_INVOCABLE_CARRIERS_PATH`, et le résultat du transporteur termine l'appel ou le fait échouer. L'entrée du workflow ne fournit jamais de point de terminaison. La liaison nomme un transporteur configuré, et ce transporteur doit lister le namespace cible de l'appel. Un appel dont la liaison ne nomme aucun transporteur configuré, y compris tout appel à un transporteur sur une version antérieure, échoue immédiatement avec `invocable_carrier_unavailable`, que le workflow peut intercepter. Consultez [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) dans la référence du Server pour le fichier des transporteurs, ses règles de sécurité sortante et ses limites.
:::

:::note Données de requête stockées par référence
À partir de la version 3.68.0, un appel de service peut transmettre des données de requête stockées par référence (`{codec, external_payload}`). Une cible workflow ou activité reçoit une copie dans le stockage de son propre namespace lorsque sa politique stocke par référence une valeur de cette taille, et sinon les octets en ligne. Les cibles signal, mise à jour et requête ainsi que les transporteurs invocables reçoivent toujours les octets en ligne. Les versions antérieures font échouer un tel appel avec `external_request_payload_unsupported`.
:::

Utilisez la [documentation Go](https://go.durable-workflow.com/sdk/workflow/#CallServiceOperation) pour son appel typé, l’[exemple du PHP SDK](https://php.durable-workflow.com/build/workflows-activities/) pour son API de worker séquentielle ou la [référence des workflows Python](https://python.durable-workflow.com/reference/workflow/) pour les générateurs. Avant de déployer un appelant, vérifiez le contrat des opérations de service annoncé par le runtime connecté. Une API de gestion du client ne prouve pas à elle seule la prise en charge par un worker de workflows.

Dans le PHP SDK, l’option de tableau est actuellement la voie de création des appels entre espaces de noms. L’option typée équivalente est suivie dans [PHP SDK #193](https://github.com/durable-workflow/sdk-php/issues/193).

## Publier l’opération cible {#publish-the-target-operation}

L’espace de noms cible possède l’endpoint, le service, l’opération et le worker du gestionnaire. Créez d’abord cet espace et lancez un worker qui enregistre le type de workflow cible sur la file choisie. Ce catalogue utilise l’espace `billing`, le type `billing.invoice` et la file `billing`.

Les modifications du catalogue nécessitent des identifiants administrateur. Le runtime vérifie séparément l’autorité de l’appelant lorsqu’un workflow détenant un bail émet sa commande de service.

```bash
curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"endpoint_name":"billing"}'

curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints/billing/services" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"service_name":"invoices"}'

curl --fail-with-body -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/service-endpoints/billing/services/invoices/operations" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"operation_name":"create","operation_mode":"sync","handler_binding_kind":"start_workflow","handler_target_reference":"billing.invoice","handler_binding":{"workflow_type":"billing.invoice","queue":"billing"},"deadline_policy":{"timeout_seconds":30}}'
```

Les noms du catalogue sont normalisés en minuscules. Les enregistrements d’endpoint et de service organisent l’opération sans remplacer son gestionnaire réel. Gardez un worker compatible disponible dans l’espace de noms cible. L’enregistrement ne prouve pas que du travail a été exécuté.

## Attente et résultats enregistrés {#waiting-and-recorded-results}

Le PHP SDK utilise par défaut `mode_override=sync` et `wait_for=completed`. Python utilise `mode='sync'` et `wait_for='completed'`. Les deux suspendent l’exécution jusqu’à une issue terminale durable du service puis rejouent le résultat enregistré ou l’échec typé au point d’appel d’origine. Un appel en attente ou démarré n’est pas un résultat métier réussi.

Pour attendre seulement l’admission, PHP utilise `wait_for='accepted'` ou `mode_override='async'`; Python prend en charge `wait_for='accepted'`, `mode='async'` et la fonction auxiliaire `start_nexus_operation()`. TypeScript dispose de `ctx.startServiceOperation()`. Conservez l’id renvoyé pour l’inspection. Une fin ultérieure ne remplace pas l’admission d’origine enregistrée pour l’appelant. Attendez la fin lorsque les décisions du workflow nécessitent le résultat cible.

Bornez l’exécution du service avec la `deadline_policy` du catalogue, comme ci-dessus. Elle accepte exactement un entier positif `timeout_seconds` ou un `deadline_at` RFC3339 avec décalage horaire. Le runtime enregistre un unique `call_deadline_at` depuis l’acceptation d’origine. La relecture, les nouvelles tentatives et les modifications ultérieures du catalogue ne le réinitialisent pas. Une politique null ne crée pas de nouvelle échéance de service.

N’utilisez pas le `wait_timeout_seconds` de l’appelant comme timeout d’exécution. Une option d’attente d’une seconde sans échéance de catalogue peut tout de même livrer le résultat d’une cible terminant après trois secondes. Après un timeout, inspectez l’appel d’origine et la cible liée. L’expiration ne prouve pas l’absence d’effets externes; l’annulation de la cible relève d’une politique distincte.

## Échecs, nouvelles tentatives et idempotence {#failures-retries-and-idempotency}

PHP expose les échecs terminaux du service via `ServiceOperationFailed`; Python lève `NexusOperationFailed` au point de yield. TypeScript lève `ServiceOperationFailure`. Conservez les détails typés et l’id de l’appel lors du traitement d’une erreur. Le workflow peut gérer les échecs métier attendus; les autres peuvent rester des échecs de workflow.

Le runtime possède la politique enregistrée de nouvelles tentatives du service. N’ajoutez pas une seconde boucle de tentatives HTTP dans le workflow. PHP et Python déduisent des clés stables pour les appels habituels. Si l’application fournit une clé, gardez la même cible, requête et opération prévue pour les tentatives et la relecture. Une nouvelle clé est une nouvelle requête métier, pas la récupération d’un accusé de réception perdu.

Gardez stables l’espace cible, le triplet du catalogue, le payload et les options d’attente dans les historiques ouverts. Utilisez une branche de version du workflow lorsque cette intention durable change.

## Appliquer la frontière de l’espace de noms {#enforce-the-namespace-boundary}

La valeur par défaut entre espaces de noms est `allow`. L’authentification, les vérifications de rôles, les autres politiques de frontière et l’autorisation d’espace de noms continuent de s’appliquer. L’identité de l’appelant provient du workflow détenant le bail; les données applicatives ne peuvent pas usurper un autre espace appelant.

Vous ne pouvez pas faire passer cette valeur par défaut à `deny`. Pour refuser les appelants d’autres espaces de noms, listez-les dans `deny_callers`, ou listez les seuls appelants admis dans `allow_callers`, dans la `boundary_policy` de l’opération. Ces listes s’appliquent aussi aux appelants de l’espace de noms de la cible : une liste d’autorisation doit donc le nommer. Pour une opération de `orders-prod` qui n’admet que son propre espace de noms et `billing-prod` :

```json
{"allow_callers": ["orders-prod", "billing-prod"]}
```

La politique refuse l’appel avant l’envoi au gestionnaire, avec `caller_namespace_denied` ou `caller_namespace_not_allowed`. Les appels dans le même espace et les autres politiques de frontière restent à examiner. Une liste d’appelants ne remplace ni les identifiants ni les ACL des locataires.

## Inspecter l’appel d’origine {#inspect-the-original-call}

Utilisez l’[API de détail des appels et du catalogue](./server-api-reference.md#service-catalog-admin-apis) ou l’[inspection des appels de service du CLI](./cli-reference.md#service-call-describe). Conservez ensemble les ids de workflow/exécution appelants et celui de l’appel de service cible. Une inspection en lecture seule ne demande aucune nouvelle exécution. Réutilisez l’id d’origine pour vérifier une réponse perdue ou un remplacement de worker.
