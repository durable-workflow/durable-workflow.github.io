---
sidebar_position: 2
title: Modes de déploiement
description: Exécutez Durable Workflow en mode service avec un Server auto-hébergé, et découvrez ce qui change lorsqu’un déploiement Laravel intégré y passe.
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - modes de déploiement Durable Workflow
  - mode service
  - quitter le mode intégré
---

# Modes de déploiement {#deployment-modes}

Durable Workflow s’exécute en mode service : les applications et les workers
utilisent les SDK pour se connecter à un [Server auto-hébergé](/docs/polyglot/server/),
qui détient l’état durable. À partir de la version 3.52.1, le Server inclut
Waterline, l’interface opérateur. Activez-la avec `DW_WATERLINE_ENABLED=true`.

La bibliothèque Laravel intégrée (`durable-workflow/workflow`), avec laquelle
une application Laravel prenait directement en charge le runtime, est gelée :
elle reçoit des correctifs de sécurité, mais plus de nouvelles fonctionnalités.
Les équipes Laravel qui font évoluer une application existante, depuis Workflow
v1 ou la bibliothèque intégrée, doivent suivre
[Passer une application Laravel en mode service](/docs/laravel-adoption/), qui couvre aussi le pont Laravel du SDK PHP
publié et son fake pour les tests Laravel.

## Choisir un runtime en mode service {#choose-a-service-mode-runtime}

| Choix du runtime | Responsable de l’état durable | Ce que votre équipe exécute | Point de départ |
| --- | --- | --- | --- |
| Server auto-hébergé | Votre équipe déploie, sécurise, dimensionne, sauvegarde et met à niveau Server et sa persistance. | Server, les clients applicatifs et les workers Go, PHP, Python, Rust ou TypeScript. Si nécessaire, activez l’interface Waterline intégrée au Server. | [Server auto-hébergé](/docs/polyglot/server/) |

## Ce qui change lorsqu’un déploiement intégré migre {#same-durable-model-different-boundary}

La bibliothèque intégrée et le mode service utilisent un seul noyau v2. Lorsqu’un
déploiement intégré existant passe en mode service, ce sont l’hébergement,
l’authentification et les frontières de transport qui changent.
En mode service, le même noyau est exposé par les interfaces HTTP+JSON du plan
de contrôle et des workers. gRPC n’est pas obligatoire et il n’y a pas de
second moteur.

| Interface | Mode intégré | Mode service | Contrat commun aux deux modes |
| --- | --- | --- | --- |
| Modèle durable des workflows | Une application Laravel héberge directement le package et écrit l’état des workflows dans son runtime. | Un Server auto-hébergé détient l’état des workflows derrière l’API de service. | Les identifiants de workflow et d’exécution, l’historique typé, les résultats des commandes, les nouvelles tentatives, les règles de réparation et l’export de l’historique suivent le même contrat v2. |
| Plan de contrôle | Les démarrages et les commandes proviennent du code applicatif ou d’outils opérateur propres à l’application. | Les démarrages et les commandes passent par l’API Server, la CLI ou les SDK sur HTTP+JSON, avec une authentification et des en-têtes de protocole explicites. Les clients PHP indépendants des frameworks utilisent `DurableWorkflow\Client` du package `durable-workflow/sdk`. | La politique des démarrages en double, le ciblage d’une exécution, les identifiants de commande et les résultats nommés restent identiques. Envoyez les commandes suivantes au runtime qui a accepté le démarrage. |
| Transport des workers | Les workers des files Laravel exécutent les tâches de workflow et d’activité dans le déploiement de l’application. | Les workers s’enregistrent, attendent les tâches par long polling, envoient des heartbeats et terminent les tâches via le protocole HTTP+JSON. Les workers PHP distants utilisent `DurableWorkflow\Worker` du package `durable-workflow/sdk`. | Les baux des tâches, les marqueurs de compatibilité, les règles de relecture et les politiques de nouvelle tentative des activités restent identiques. |
| Distribution des tâches par défaut | Les tâches sont normalement envoyées à la file Laravel depuis le processus applicatif. | Le runtime du service utilise une distribution par polling pour que les workers externes découvrent les tâches sur HTTP. Les opérateurs d’un Server auto-hébergé peuvent explicitement modifier ce comportement par défaut. | Le cycle prêt/attribué/réparé et le modèle durable des tâches restent identiques. |
| Clés de type des workflows et activités | Les alias PHP peuvent désigner des classes locales de l’application. | Les workers déclarent les clés de type prises en charge lors de leur enregistrement. | Les clés publiques doivent rester stables et indépendantes du langage. Ne faites pas des noms de classes PHP entièrement qualifiés, ni de leurs classes PHP de substitution, le contrat public. |
| Interface opérateur | Le package Waterline intégré ou les outils de l’application lisent l’état durable Laravel dans le même processus. | Activez l’interface Waterline intégrée au Server (3.52.1 et versions ultérieures) avec `DW_WATERLINE_ENABLED=true`. | Les attributs de recherche, les memos, l’état des exécutions, les diagnostics des files et les exports d’historique sont des faits durables du runtime responsable de l’exécution. Waterline ne fusionne pas des runtimes ou des espaces de noms. |
| Authentification et isolation | L’authentification est celle que l’application Laravel expose pour ses routes et sessions. | La sélection de l’espace de noms et les jetons d’authentification du Server sont des frontières obligatoires de l’API. | Les noms des espaces de noms, les files de tâches, les marqueurs de compatibilité et le contrat fixe des données Avro doivent rester stables pendant la transition. |
| Découverte du runtime | L’application résout les services dans son processus ou via sa configuration locale. | Les clients et les workers doivent cibler explicitement une URL distante. | Ne liez pas ces modes à un `APP_URL` ou `APP_KEY` partagé, à des hypothèses sur localhost ou à une découverte dans le même conteneur. |
| Frontière de migration | Les exécutions intégrées existantes continuent là où elles ont démarré. | Les nouvelles exécutions démarrent sur le Server de destination. | Il n’y a pas de migration automatique à chaud des exécutions en cours entre les modes. L’export sert à l’audit et au diagnostic, pas à importer un état actif. |

## Démarrer en mode service {#get-started}

- Un seul Server peut servir plusieurs applications et équipes.
- Les workers, les clients du plan de contrôle et les opérateurs peuvent
  utiliser n’importe quel langage pris en charge.
- Les espaces de noms et les jetons d’authentification établissent une
  frontière distante explicite entre les clients et le moteur de workflows.
- Les nœuds du Server et les workers se dimensionnent séparément.
- Waterline, intégré au Server, est l’interface opérateur pour les espaces de
  noms gérés par Server.

Commencez par le [démarrage rapide](/docs/quickstart/), puis consultez
[Server](/docs/polyglot/server/) et les
[déploiements auto-hébergés](/docs/deployment/). Choisissez ensuite le
[SDK Go](/docs/polyglot/go/), le [SDK PHP](/docs/polyglot/php/), le
[SDK Python](/docs/polyglot/python/), le
[SDK Rust](/docs/polyglot/rust/) ou le
[SDK TypeScript](/docs/polyglot/typescript/). Les opérateurs auto-hébergés peuvent consulter la
[référence de l’API Server](/docs/polyglot/server-api-reference/) et la
[supervision](/docs/monitoring#built-in-waterline) pour activer l’interface
Waterline intégrée.

## Outils de migration vers un service auto-hébergé {#migration-tooling-to-self-hosted-service-mode}

Le passage du mode intégré au mode service se fait par adoption progressive,
sans transfert à chaud de l’état en cours :

- Suivez [Passer une application Laravel en mode service](/docs/laravel-adoption/) pour les modifications de
  l’application, et la
  [migration du mode intégré vers Server](/docs/polyglot/embedded-to-server)
  pour la transition côté Server.
- Utilisez `GET /api/cluster/info` pour vérifier la version et le contrat de
  capacités du Server cible avant de rediriger le trafic.
- Utilisez `POST /api/worker/register` et le protocole des workers pour
  vérifier que les workers externes servent les clés de type stables choisies.
- Utilisez `GET /api/system/operator-metrics`, `dw worker:list` ou les vues
  opérateur Waterline pour vérifier l’enregistrement et la compatibilité du
  parc de workers avant de déplacer le trafic de production.
- Consultez les [capacités des clients et workers](/docs/polyglot/cli-python-parity/)
  pour remplacer les appels locaux au plan de contrôle par une automatisation
  reposant sur Server.
- Utilisez Waterline ou l’export d’historique natif du Server comme preuve
  d’audit. Les exécutions existantes se terminent sur leur runtime source.

Trois règles de migration sont impératives :

1. Les exécutions existantes restent sur le runtime où elles ont démarré.
2. Dès la première transition, les nouvelles exécutions gérées par Server
   utilisent des clés de type, des noms d’espaces de noms et des files de tâches
   stables, ainsi que le contrat fixe des données Avro.
3. Les signaux, requêtes de lecture, mises à jour, réparations, annulations,
   terminaisons et archivages doivent cibler le runtime responsable de
   l’exécution concernée.

## Références associées {#related-references}

[Déplacer les charges entre runtimes](/docs/polyglot/runtime-migration/) explique comment drainer la source et diriger les nouveaux démarrages vers un Server de destination.

- [Passer une application Laravel en mode service](/docs/laravel-adoption/)
- [Server](/docs/polyglot/server)
- [SDK PHP](/docs/polyglot/php)
- [Migration du mode intégré vers Server](/docs/polyglot/embedded-to-server)
- [Référence de configuration Server](/docs/polyglot/server-config-reference)
