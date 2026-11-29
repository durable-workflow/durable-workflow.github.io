---
tags:
  - payloads
  - encryption
---

# Protéger les charges utiles en mode service

Utilisez la protection des charges utiles pour rendre les données métier d’un workflow illisibles pour l’environnement d’exécution et ses opérateurs. Un client SDK configuré chiffre les valeurs prises en charge avant de les envoyer au serveur natif. Les workers déchiffrent les entrées et chiffrent les nouvelles valeurs avec les clés détenues par votre application. Activez la protection uniquement pour les clients et workers de la charge de travail choisie.

Utilisez Native Server 3.33.1 ou une version ultérieure qui annonce `protected_signal_validation_v1` dans les informations du cluster, ainsi que la version correspondante du SDK. Les exemples démarrent un workflow protégé avec une clé, arrêtent son worker et lancent un remplaçant qui possède les deux clés avant d’envoyer un signal chiffré avec la nouvelle clé d’écriture.

## Exécuter un exemple de rotation des clés

- [PHP SDK 3.35.0](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK 2.27.0](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK 4.27.0](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Changer de clé en gardant la capacité de rejouer

Générez la nouvelle clé et distribuez les deux clés à tous les clients et workers de l’espace de noms. Changez la clé d’écriture active quand tous ces processus peuvent lire les deux versions. Redémarrez ceux qui chargent les clés au démarrage. Le worker de remplacement relit l’entrée conservée avec l’ancienne clé lors du rejeu et chiffre le résultat avec la nouvelle.

Conservez les anciennes clés tant que des historiques, des objets externes ou des sauvegardes nécessaires à une restauration les utilisent. Une clé manquante déclenche `payload_key_unavailable`. Les charges utiles conservées gardent leur texte chiffré et leurs identifiants de clé d’origine.

## Périmètre de la protection

La protection couvre les entrées et résultats persistants des workflows et des activités ordinaires, les résultats enregistrés d’effets de bord ainsi que les valeurs des signaux, des mises à jour et des requêtes exécutées par un worker. Les exécutions enfants et les continuations sous forme de nouvelle exécution héritent de la protection. Le stockage externe reçoit des données chiffrées. Les outils d’exploitation peuvent indiquer qu’une valeur est protégée.

Les identifiants, noms, espaces de noms, files, champs de recherche et de mémo ainsi que les messages d’erreur de l’application restent visibles. Les détails de heartbeat, les checkpoints et l’entrée gérée ne sont pas couverts. Évitez les données sensibles dans ces champs et dans les journaux.
