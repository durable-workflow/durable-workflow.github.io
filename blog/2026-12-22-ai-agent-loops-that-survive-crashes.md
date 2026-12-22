---
slug: ai-agent-loops-that-survive-crashes
title: "AI Agent Loops That Survive Crashes"
description: "Kill an AI agent's worker in the middle of a booking and watch another one finish the job. Complete Python and TypeScript programs, with the real output, and a plain account of what can still run twice."
authors: [richard]
tags: [ai, agents, python, typescript]
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

An AI agent is a loop. Ask the model, run the tool it picked, add the result to the
conversation, and ask again.

The loop usually lives in the memory of one process. When that process dies, on a deploy, an
out-of-memory kill or a lost machine, so does the conversation. You start again from turn one. You pay
for the same model calls again, and the agent books the same flight again.

This post builds an agent whose worker you can kill with `kill -9`, halfway through a booking.
Another worker picks it up and finishes. Then it looks at what's guaranteed and what isn't.

<!-- truncate -->

## The idea

Split the agent in two:

- **The loop is a workflow.** It decides what happens next, and touches nothing outside itself.
- **Each model call and each tool call is an activity.** It does the real work, and the Server records its
  result.

When a worker dies, another one runs the loop again from the top. Every call that already has a recorded
result returns it at once, without calling the model or the tool. The loop reaches the first call with no
result, and goes on from there.

## The whole agent

This is one file with two commands: `worker` runs the agent, and `start` gives it a goal. The model is a
short script, so you can run it without an API key. The tools write to `bookings.json`, so you can see what
really happened.

<Tabs groupId="sdk-language">
<TabItem value="python" label="Python" default>

```python title="agent.py"
import asyncio
import json
import sys
from pathlib import Path

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow

SERVER, TOKEN, QUEUE = "http://localhost:8080", "dev-token", "trip-agent-python"
MAX_TURNS = 20
BOOKINGS = Path("bookings.json")

# Stands in for a real model, so the demo needs no API key.
SCRIPT = [
    {"tool": "search_flights", "input": "Lisbon, 3 June"},
    {"tool": "book_flight", "input": "TP 1351"},
    {"tool": "book_hotel", "input": "Alfama, 2 nights"},
    {"tool": "", "answer": "Your flight and hotel are booked."},
]


@activity.defn(name="trip.model")
async def call_model(messages):
    turn = sum(message["role"] == "tool" for message in messages)
    print(f"model  turn {turn + 1}", flush=True)
    return SCRIPT[turn]


@activity.defn(name="trip.tool")
async def run_tool(tool, argument):
    # The ID stays the same when this call is retried.
    key = activity.context().info.activity_execution_id
    bookings = json.loads(BOOKINGS.read_text()) if BOOKINGS.exists() else {}
    if key in bookings:
        print(f"tool   {tool}: already done", flush=True)
        return bookings[key]

    print(f"tool   {tool}: {argument}", flush=True)
    bookings[key] = f"{tool} ok: {argument}"
    BOOKINGS.write_text(json.dumps(bookings, indent=2))
    await asyncio.sleep(3)  # Time to kill the worker after the booking, before it reports back.
    return bookings[key]


@workflow.defn(name="trip.agent")
class TripAgent:
    def run(self, ctx, goal):
        options = {
            "start_to_close_timeout": 10,
            "retry_policy": ActivityRetryPolicy(max_attempts=5, backoff_seconds=[1]),
        }
        messages = [{"role": "user", "content": goal}]
        for _ in range(MAX_TURNS):
            reply = yield ctx.schedule_activity("trip.model", [messages], **options)
            if not reply["tool"]:
                return reply["answer"]
            result = yield ctx.schedule_activity("trip.tool", [reply["tool"], reply["input"]], **options)
            messages = [
                *messages,
                {"role": "assistant", "content": f"{reply['tool']}: {reply['input']}"},
                {"role": "tool", "content": result},
            ]
        return f"Stopped after {MAX_TURNS} turns."


async def main():
    async with Client(SERVER, token=TOKEN) as client:
        if sys.argv[1] == "worker":
            worker = Worker(client, task_queue=QUEUE, workflows=[TripAgent], activities=[call_model, run_tool])
            await worker.run()
        else:
            handle = await client.start_workflow(
                workflow_type="trip.agent",
                task_queue=QUEUE,
                workflow_id=sys.argv[2],
                input=["Book me a trip to Lisbon"],
            )
            print(await handle.result(timeout=120.0))


asyncio.run(main())
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="agent.ts"
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from '@durable-workflow/sdk/client';
import { implementActivity, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const connection = { endpoint: 'http://localhost:8080', token: 'dev-token' };
const taskQueue = 'trip-agent-typescript';
const MAX_TURNS = 20;
const BOOKINGS = 'bookings.json';

type Message = { role: string; content: string };
type Reply = { tool: string; input: string; answer: string };

// Stands in for a real model, so the demo needs no API key.
const script: Reply[] = [
  { tool: 'search_flights', input: 'Lisbon, 3 June', answer: '' },
  { tool: 'book_flight', input: 'TP 1351', answer: '' },
  { tool: 'book_hotel', input: 'Alfama, 2 nights', answer: '' },
  { tool: '', input: '', answer: 'Your flight and hotel are booked.' },
];

const options = { startToCloseTimeout: 10, retryPolicy: { maxAttempts: 5, backoffSeconds: [1] } };
const callModel = defineActivity<[messages: Message[]], Reply>('trip.model', options);
const runTool = defineActivity<[tool: string, input: string], string>('trip.tool', options);

const tripAgent = defineWorkflow('trip.agent', async (ctx, goal: string) => {
  const messages: Message[] = [{ role: 'user', content: goal }];
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const reply = await ctx.activity(callModel, messages);
    if (reply.tool === '') return reply.answer;
    const result = await ctx.activity(runTool, reply.tool, reply.input);
    messages.push({ role: 'assistant', content: `${reply.tool}: ${reply.input}` });
    messages.push({ role: 'tool', content: result });
  }
  return `Stopped after ${MAX_TURNS} turns.`;
});

const model = implementActivity(callModel, (_ctx, messages) => {
  const turn = messages.filter((message) => message.role === 'tool').length;
  console.log(`model  turn ${turn + 1}`);
  return script[turn]!;
});

const tool = implementActivity(runTool, async (ctx, name, input) => {
  // The ID stays the same when this call is retried.
  const key = ctx.info.activityExecutionId;
  const bookings: Record<string, string> = existsSync(BOOKINGS) ? JSON.parse(readFileSync(BOOKINGS, 'utf8')) : {};
  const done = bookings[key];
  if (done !== undefined) {
    console.log(`tool   ${name}: already done`);
    return done;
  }
  console.log(`tool   ${name}: ${input}`);
  const result = `${name} ok: ${input}`;
  writeFileSync(BOOKINGS, JSON.stringify({ ...bookings, [key]: result }, null, 2));
  await sleep(3000); // Time to kill the worker after the booking, before it reports back.
  return result;
});

const [role, workflowId = ''] = process.argv.slice(2);
if (role === 'worker') {
  await new Worker({ ...connection, taskQueue, workflows: [tripAgent], activities: [model, tool] }).run();
} else {
  const handle = await new Client(connection).start(tripAgent, {
    workflowId,
    taskQueue,
    args: ['Book me a trip to Lisbon'],
  });
  console.log(await handle.result());
}
```

</TabItem>
</Tabs>

## Kill it

Start the local Server and install the SDK, as the [Quickstart](/docs/quickstart/#2-start-the-local-server)
shows. Then start the worker in one terminal, and the agent in another:

<Tabs groupId="sdk-language">
<TabItem value="python" label="Python" default>

```bash
python agent.py worker
python agent.py start trip-1
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```bash
node agent.ts worker
node agent.ts start trip-1
```

Node.js runs this file directly from version 22.18.

</TabItem>
</Tabs>

As soon as the worker prints `book_flight`, kill it with `kill -9`. That gives it no chance to clean up:

```text
model  turn 1
tool   search_flights: Lisbon, 3 June
model  turn 2
tool   book_flight: TP 1351
Killed
```

This is the worst moment. The flight is booked, but the worker died before it could tell anyone. Start a
new worker:

```text
tool   book_flight: already done
model  turn 3
tool   book_hotel: Alfama, 2 nights
model  turn 4
```

And the other terminal, which was waiting all along, prints the answer:

```text
Your flight and hotel are booked.
```

`bookings.json` has one flight and one hotel. That's the real output of both programs against Server
3.73.0.

In TypeScript, you may also see an extra `already done` line. With SDK 0.4.0 and earlier, a worker starts a call
again if that call is running when the worker sends its heartbeat, every 10 seconds. The bookings stay right,
because the tool looks up its ID first.

## What happened

**Turn 1 wasn't repeated.** Neither was the model call of turn 2. The new worker replayed the loop and read those
results from the history. With a real model, that's money and time you don't spend twice.

**The interrupted tool ran again.** The Server can't know whether the flight was booked. It only knows that no
answer came within the 10 seconds that `start_to_close_timeout` allows (`startToCloseTimeout` in TypeScript), so
the retry policy gave the call to another worker. [Without a policy](/docs/polyglot/activity-options/#default-attempts),
a call gets one attempt, and the agent would have failed here. That's why the new worker is quiet for a few seconds.

**The flight was booked once, because the tool checked.** Every retry of a call has the same activity execution
ID. The tool saves its result under that ID, sees it on the second try, and returns it. A real tool passes the ID to
the booking service as an idempotency key.

Take that check out, and you get two flights. The engine keeps trying until the call finishes or its attempts run
out, which is five here. Making the call safe to repeat is up to you.

## What survives, and what doesn't

| | After a crash |
| --- | --- |
| Finished model and tool calls | Kept. Their results come from the history. |
| The conversation | Rebuilt from those results. |
| A call that was running | Runs again, up to its retry limit. If every attempt fails, so does the agent, unless your code handles it. A model may answer differently this time. |
| Anything a tool did without an idempotency key | May happen twice. |
| The Server's database | It's the record. Back it up. |

A bug in the loop is a different kind of failure. If you change the loop while an agent is running, its history
may no longer match the code. [Versioning](/docs/features/versioning/) covers that.

## Before you ship it

- **Limit the turns.** The loop stops at 20. Without a limit, a confused model keeps spending.
- **Retry only what can work.** A rate limit is worth another try. A bad API key isn't: raise a
  [non-retryable error](/docs/failures-and-recovery/) for it.
- **Watch the size of the conversation.** Each model call records the messages it was sent, so a long conversation is
  stored again on every turn. Keep big documents elsewhere and pass a reference, or use
  [external payload storage](/docs/features/external-payload-storage/). For agents that run for days,
  [continue as new](/docs/features/continue-as-new/).
- **Send heartbeats from slow tools,** so that a dead worker is noticed in seconds.
  See [Heartbeats](/docs/features/heartbeats/).
- **Ask a person before anything you can't undo.** An
  [approval with a deadline](/docs/workflow-patterns/#approval-with-deadline) fits right before the tool call.

## Go further

- [Workflow patterns](/docs/workflow-patterns/#ai-agent-loop) has this loop in Go, PHP, Python, Rust and TypeScript.
- [Workflow streams](/docs/polyglot/workflow-streams/) show tokens to a user while the agent works.
- [Compare workflow engines](/docs/comparing-workflow-engines/) if you're still choosing.
