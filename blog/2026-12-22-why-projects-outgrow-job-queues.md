---
slug: why-projects-outgrow-job-queues
title: "Why Projects Outgrow Job Queues"
description: "A job queue is the right start for background work. This is how one job turns into a hand-made workflow engine, one sensible fix at a time, and how to tell when to stop."
authors: [richard]
tags: [queues, sagas, python]
---

Nobody sets out to build a workflow engine. You add a job queue, because
sending email inside a web request is slow. It works, so you use it for the
next thing, and the next.

Then one job starts to grow. Every change to it is sensible. A year later it has a
status column, two cron jobs and a page in the runbook. This post follows one job
down that road, and shows where to turn off.

<!-- truncate -->

## Version one: a good job

An order comes in. A job charges the card, reserves the stock and books a courier.

```python
def fulfill_order(order_id):
    charge(order_id)
    reserve(order_id)
    ship(order_id)
```

It's short, it's off the request path, and the queue retries it when it fails.

## Version two: the retry that charged twice

One night the stock service is down. `charge` works, `reserve` raises, and the queue
runs the job again from the top. The customer pays twice.

That isn't a bug in the queue. [Sidekiq](https://github.com/sidekiq/sidekiq/wiki/Best-Practices),
[BullMQ](https://docs.bullmq.io/patterns/idempotent-jobs) and
[Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html)
all tell you to expect a job or message more than once, and to make the work safe to
repeat. So you save how far you got:

```python
def fulfill_order(order_id):
    if step_of(order_id) < 1:
        charge(order_id)
        save_step(order_id, 1)
    if step_of(order_id) < 2:
        reserve(order_id)
        save_step(order_id, 2)
    if step_of(order_id) < 3:
        ship(order_id)
        save_step(order_id, 3)
```

This is a good fix. If your process stays this size, stop here.

## Version three: the wait

Couriers lose parcels. If an order hasn't been delivered in five days, someone should
chase it.

A job can't wait for five days. You could schedule another job for later, but it has to
check whether the parcel arrived in the meantime. So `orders` gets a `status` column and a
`shipped_at` column, and a cron job runs every ten minutes:

```sql
SELECT id FROM orders
WHERE status = 'shipped' AND shipped_at < now() - interval '5 days';
```

Then you need `chased_at`, so nobody is chased twice. Then `locked_by`, because the cron job
once ran on two servers. Then a second query, for the orders the first one misses.

## Version four: nobody knows

Support asks why order 1042 is stuck. The answer is spread over a job, two queries, five
columns and last Tuesday's logs. The one person who understands it is on holiday.

Look at what you've built by now:

- a record of finished steps
- timers that survive a restart
- a lock, so that one process handles each order
- a way to resume after a crash

That's a workflow engine. It has one user, no tests of its own, and you're on call for it.

## The same process as a workflow

Here is all of version three as a [durable workflow](/docs/introduction/) in Python:

```python
from durable_workflow import ActivityRetryPolicy, workflow

FIVE_DAYS = 5 * 86_400


@workflow.defn(name="orders.fulfill")
class FulfillOrder:
    def __init__(self):
        self.delivered = False

    @workflow.signal("delivered")
    def mark_delivered(self):
        self.delivered = True

    def run(self, ctx, order_id):
        retry = ActivityRetryPolicy(max_attempts=10, backoff_seconds=[1, 10, 60])
        yield ctx.schedule_activity("orders.charge", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.reserve", [order_id], retry_policy=retry)
        yield ctx.schedule_activity("orders.ship", [order_id], retry_policy=retry)

        arrived = yield ctx.wait_condition(lambda: self.delivered, key="delivery", timeout=FIVE_DAYS)
        if not arrived:
            yield ctx.schedule_activity("orders.chase", [order_id], retry_policy=retry)
        return "delivered" if arrived else "chased"
```

`charge`, `reserve` and `ship` are the functions you already had. The Server records each result, so
a retry repeats only the step that failed. The five days are a timer on the Server, and no worker
waits for them. When support asks about order 1042, its history lists every step, attempt and
error.

You can write the same workflow in Go, PHP, Rust or TypeScript.

## What it doesn't fix

A workflow engine isn't magic, and you should know what you're buying.

- **A step can still run twice.** If a worker charges the card and dies before it reports back, the
  retry policy runs the charge again. [Give the payment provider an idempotency key](/docs/constraints/execution-guarantees/#default-idempotency-surfaces),
  just as you would with a queue.
- **Workflow code has rules.** It's replayed to rebuild its state, so it
  [must be deterministic](/docs/constraints/workflow-constraints/): no clocks, random numbers or network
  calls outside activities.
- **You run another service.** It has a database to back up, and upgrades to plan.
- **It costs more per step** than a message on a queue, because each step is written to a database.

## When to turn off the road

Keep the queue for work that stands alone: emails, thumbnails, cache refreshes, webhooks. Most jobs
are like that and always will be.

Consider a workflow the first time you catch yourself doing one of these:

- saving a step number so that a retry can skip ahead
- writing a cron job whose task is to find records that got stuck
- re-queueing a job so that it can check again later
- drawing the process on a whiteboard, because no single file contains it

One of these is a fix. Two of them on the same process are a pattern. Move that one process, and leave
the rest of the queue alone.

## Go further

- [Queues vs. workflows](/docs/queues-vs-workflows/) goes through each tipping point, with a program you can
  run in five languages.
- [Workflow patterns](/docs/workflow-patterns/) has code for approvals, status columns and rollbacks.
- [Compare workflow engines](/docs/comparing-workflow-engines/) covers Temporal, Airflow and others, and
  when they're the better choice.
