---
slug: do-frameworks-ever-pay-off-for-ai-coding
title: "Do Frameworks Ever Pay Off for AI Coding?"
description: "An AI agent built the same application twice, in plain PHP and in Laravel, then made the same 28 changes to each. Laravel did not pay off on cost or on correctness."
image: /img/blog/do-frameworks-pay-off-conclusion.jpg
authors: [richard]
tags: [ai, agents, laravel, php, benchmark]
---

There is a popular claim that good frameworks are the reason AI agents can write good code, and that working without one is harder and more expensive.

I tested it. An AI agent built the same application twice, once in plain PHP and once in Laravel, and then made the same 28 changes to each.

**Laravel did not pay off on cost, and it did not pay off on correctness.**

- **Cost:** the Laravel app cost $20.29 to build and grow. The plain PHP app cost $18.74. Laravel's running total was higher after every one of the 29 stages.
- **Correctness:** both finished apps passed all 178 hidden tests. In repeated timing runs, the Laravel app missed one of the spec's time limits in 3 of 8 runs. The plain PHP app missed it in none.
- **Size:** the Laravel app ended with about twice as much PHP.

<!-- truncate -->

## The setup

The application is a helpdesk JSON API with a small HTML customer portal. It started with accounts, tickets and comments. Then came 28 changes, one at a time, including webhooks, multi-tenancy, CSV import, automations, ticket routing, billing, custom permissions, an audit log, rate limits, a live changes feed and the erasure of personal data.

| | Plain PHP | Laravel |
|---|---|---|
| PHP | 8.4 | 8.4 |
| Framework | None | Laravel 13.50, already installed |
| Packages | None | First-party Laravel packages allowed |
| Database | SQLite | SQLite |
| Model | Claude Sonnet 5.6 | Claude Sonnet 5.6 |

- Both got the same specs, word for word.
- Every stage was a fresh agent session with no memory of earlier ones. It got the existing code, the specs and one attempt.
- Nobody helped or answered questions.
- The tests were hidden. The agent was told they existed, but it never saw them or their results.
- The tests used only HTTP, plus checks on the stored data, so they treated both apps alike. They were cumulative: each stage was also tested on everything before it, and on upgrading existing data.
- The specs and tests were written by a different model, Claude Opus 5.6, and not by the agent building the apps.
- Each app was built and grown once. Cost is the API-equivalent price reported by Claude Code.

## Cost

![Line chart of running cost over 29 stages. Laravel is above plain PHP at every stage and ends at $20.29 against $18.74.](/img/blog/do-frameworks-pay-off-cost.jpg)

| Stage | Plain PHP | Laravel | Laravel's extra | Percent |
|---|---|---|---|---|
| First build | $0.35 | $0.59 | +$0.24 | +69% |
| Changes 1–8 | $2.84 | $3.52 | +$0.68 | +24% |
| Changes 9–12 | $2.00 | $2.02 | +$0.02 | +1% |
| Changes 13–18 | $3.86 | $4.00 | +$0.14 | +4% |
| Changes 19–23 | $4.62 | $4.98 | +$0.36 | +8% |
| Changes 24–28 | $5.07 | $5.18 | +$0.11 | +2% |
| **Total** | $18.74 | $20.29 | +$1.55 | +8% |

Each stage's cost is rounded to the cent, and every other figure is calculated from those.

Laravel cost 69% more for the first build. That was never recovered. The gap was $0.24 after the first build and $1.55 at the end.

Plain PHP was cheaper on 23 of the 28 changes. Laravel was cheaper on four: tags, trash, merging tickets and surveys. The last change, erasing personal data, cost the same in both.

The Laravel agent also wrote 20% more output tokens, 788,717 against 657,885.

## Adding to a small app and a large app

A second experiment added the same three features to a small app and to a larger one, in both versions. Each combination was run twice, for 24 sessions in total.

| Average cost per feature | Plain PHP | Laravel | Laravel's extra |
|---|---|---|---|
| Small app (first build only) | $0.27 | $0.38 | 41% |
| Larger app (after 8 changes) | $0.44 | $0.49 | 11% |

Laravel's average was higher for all three features, at both sizes.

## Correctness

| | Plain PHP | Laravel |
|---|---|---|
| Hidden tests passed by the final app | 178 of 178 | 178 of 178 |
| Runs where the changes feed missed its 1-second limit | 0 of 8 | 3 of 8 |
| Slowest notification in those runs | 0.61 s | 1.36 s |

The spec says a client waiting on the changes feed must get its answer within one second of something happening. I ran that test eight times on each app, alternating between them, on two machines. The hidden test allows 1.3 seconds, to leave room for measurement. Laravel went over that as well.

To check that the tests catch mistakes, 48 bugs were planted in working code. The tests caught 47. The other did not alter the behaviour being tested.

## Code size

| | Plain PHP | Laravel |
|---|---|---|
| Lines of PHP, without tests | 9,142 | 18,383 |

The Laravel figure includes its configuration and language files, but not the framework itself. Counting only its application, route and database folders, it is 16,188 lines.

## The answer

Do frameworks ever pay off for AI coding? Here is what happened in this test:

- The framework cost more at the start.
- It cost more in total after every stage.
- It did not produce a more correct app.
- At no point had it paid for itself.

![Summary of the results: total cost, correctness and timing, code size and output tokens, and feature cost by application size. Laravel did not lower cost, reduce code size or improve correctness.](/img/blog/do-frameworks-pay-off-conclusion.jpg)

## Every stage

| # | Stage | Plain PHP | Laravel | Laravel's total extra so far |
|---|---|---|---|---|
| 0 | First build | $0.35 | $0.59 | +$0.24 |
| 1 | Attachments | $0.26 | $0.37 | +$0.35 |
| 2 | Search and filters | $0.26 | $0.31 | +$0.40 |
| 3 | Outgoing webhooks | $0.42 | $0.48 | +$0.46 |
| 4 | Inbound email | $0.33 | $0.39 | +$0.52 |
| 5 | Organizations | $0.37 | $0.44 | +$0.59 |
| 6 | Account security | $0.38 | $0.47 | +$0.68 |
| 7 | History and bulk changes | $0.34 | $0.41 | +$0.75 |
| 8 | Customer portal | $0.48 | $0.65 | +$0.92 |
| 9 | Tags | $0.38 | $0.31 | +$0.85 |
| 10 | Response deadlines | $0.49 | $0.50 | +$0.86 |
| 11 | Custom fields | $0.46 | $0.58 | +$0.98 |
| 12 | Trash | $0.67 | $0.63 | +$0.94 |
| 13 | API keys | $0.72 | $0.73 | +$0.95 |
| 14 | Macros | $0.39 | $0.47 | +$1.03 |
| 15 | Merging tickets | $0.58 | $0.50 | +$0.95 |
| 16 | CSV import and export | $0.79 | $0.81 | +$0.97 |
| 17 | Automations | $0.73 | $0.76 | +$1.00 |
| 18 | Teams and routing | $0.65 | $0.73 | +$1.08 |
| 19 | Time and billing | $0.42 | $0.52 | +$1.18 |
| 20 | Roles and permissions | $0.95 | $1.07 | +$1.30 |
| 21 | Safe retries | $0.73 | $0.78 | +$1.35 |
| 22 | Audit log | $1.21 | $1.28 | +$1.42 |
| 23 | Three languages | $1.31 | $1.33 | +$1.44 |
| 24 | Help articles | $0.76 | $0.89 | +$1.57 |
| 25 | Surveys | $1.07 | $0.81 | +$1.31 |
| 26 | Rate limits | $0.50 | $0.63 | +$1.44 |
| 27 | Live changes feed | $1.38 | $1.49 | +$1.55 |
| 28 | Erasing personal data | $1.36 | $1.36 | +$1.55 |

## Notes for skeptics

What the article actually proved (for this setup): For one model, one harness, one app, and one test suite, a framework did not lower cost, reduce code size, or improve test pass rates.

What we actually know about the rest: Nothing verified. Training-data priors, security-audit predictability, and multi-agent convergence are hypotheses, not demonstrated advantages.

Until someone actually produces data showing frameworks lower cost or raise correctness for AI agents, the general claim isn't backed.

Pre-AI engineering priors (like "frameworks amortize complexity and protect correctness") are unearned defaults until someone tests them under agentic conditions.
