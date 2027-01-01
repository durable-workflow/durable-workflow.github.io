---
tags:
  - payloads
  - encryption
---

# Protéger les charges utiles

Utilisez la protection des charges utiles pour rendre les données métier d’un workflow illisibles pour l’environnement d’exécution et ses opérateurs. Un client SDK configuré chiffre les valeurs prises en charge avant de les envoyer au serveur natif. Les workers déchiffrent les entrées et chiffrent les nouvelles valeurs avec les clés détenues par votre application. Activez la protection uniquement pour les clients et workers de la charge de travail choisie.

Les exemples démarrent un workflow protégé avec une clé, arrêtent son worker et lancent un remplaçant qui possède les deux clés avant d’envoyer un signal chiffré avec la nouvelle clé d’écriture.

## Exécuter un exemple de rotation des clés {#run-a-key-rotation-example}

- [Go SDK](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring) avec `payloadcrypto`, comme indiqué [ci-dessous](#configure-the-go-sdk)
- [PHP SDK](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Configurer le Go SDK {#configure-the-go-sdk}

Le Go SDK accepte un `payload.Codec` dans `client.Config` et `worker.Config`. Le module facultatif `go.durable-workflow.com/sdk/payloadcrypto` fournit le trousseau de clés. Pour effectuer une rotation, les processus de remplacement construisent un trousseau qui contient les deux clés et désigne la nouvelle comme clé d’écriture :

```go
keyring, err := payloadcrypto.NewKeyring("orders-2026-12", []payloadcrypto.Key{
	{ID: "orders-2026-06", Bytes: oldKey},
	{ID: "orders-2026-12", Bytes: newKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}
clientConfig.PayloadCodec = codec
workerConfig.PayloadCodec = codec
```

Dans les deux configurations, définissez `Namespace` sur l’espace de noms exactement tel que le serveur l’enregistre. Chaque clé fait 32 octets et provient de votre stockage de secrets. Un identifiant d’écriture vide produit un trousseau en lecture seule, par exemple pour un rejeu hors ligne avec `worker.ReplayOptions.PayloadCodec` et `PayloadNamespace`. Les signaux avec clé et toutes les mises à jour doivent être préparés avec `client.PrepareSignal` ou `client.PrepareUpdate` afin que les nouvelles tentatives envoient le texte chiffré d’origine. Consultez le [documentation Go](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring).

## Changer de clé en gardant la capacité de rejouer {#rotate-without-losing-replay-access}

Générez la nouvelle clé et distribuez les deux clés à tous les clients et workers de l’espace de noms. Changez la clé d’écriture active quand tous ces processus peuvent lire les deux versions. Redémarrez ceux qui chargent les clés au démarrage. Le worker de remplacement relit l’entrée conservée avec l’ancienne clé lors du rejeu et chiffre le résultat avec la nouvelle.

Conservez les anciennes clés tant que des historiques, des objets externes ou des sauvegardes nécessaires à une restauration les utilisent. Une clé manquante déclenche `payload_key_unavailable`. Les charges utiles conservées gardent leur texte chiffré et leurs identifiants de clé d’origine.

## Périmètre de la protection {#know-what-is-protected}

La protection couvre les entrées et résultats persistants des workflows et des activités ordinaires, les résultats enregistrés d’effets de bord ainsi que les valeurs des signaux, des mises à jour et des requêtes exécutées par un worker. Les exécutions enfants et les continuations sous forme de nouvelle exécution héritent de la protection. Le stockage externe reçoit des données chiffrées. Les outils d’exploitation peuvent indiquer qu’une valeur est protégée.

Les identifiants, noms, espaces de noms, files et champs de recherche et de mémo restent visibles. En Go et en PHP, le texte d’une erreur de l’application reste dans le worker, qui l’écrit dans son journal : le Server reçoit le type de l’erreur et une phrase fixe, donc les workflows et les clients doivent se fier au type. Python et Rust envoient le texte en clair ; n’y mettez pas de valeurs sensibles dans les messages d’erreur. Les détails d’une erreur ou d’un heartbeat ne sont pas envoyés, et le worker le signale une fois dans son journal. L’entrée gérée n’est pas couverte. Évitez les données sensibles dans ces champs et dans les journaux.

Certaines étapes ne sont pas couvertes, car le code du workflow y écrit des valeurs qui resteraient lisibles. Avec la protection activée, un workflow échoue dès qu’il exécute une activité locale, envoie un signal à un autre workflow, appelle une opération Nexus, écrit dans un flux de workflow ou lit un flux de messages. L’erreur nomme l’étape. Le code du workflow ne peut pas l’intercepter : une saga n’annule donc pas les étapes précédentes. Quand un workflow annule l’une de ses portées, le worker omet le motif et le signale une fois dans son journal.

Le motif qu’un client donne en annulant un workflow n’est pas chiffré, car les opérateurs le voient dans Waterline et `dw`.

Si des workflows sont en cours quand vous activez la protection, autorisez les workers à lire les payloads non chiffrés jusqu’à la fin de ces workflows. Le guide de votre SDK indique l’option. Les étapes déjà exécutées restent valables, et un flux de messages déjà lu continue.
