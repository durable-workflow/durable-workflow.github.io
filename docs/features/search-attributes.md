---
sidebar_position: 10
title: Search Attributes
description: Register typed search attributes on the Durable Workflow Server, set them at start or from workflow code, and filter workflow lists by them, in Go, PHP, Python, Rust and TypeScript.
tags:
  - visibility
  - search-attributes
keywords:
  - search attributes
  - workflow visibility
  - filter workflows
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Search Attributes {#search-attributes}

Search attributes are typed key-value pairs on a workflow run that the Server
indexes. Set them when you start a workflow or from workflow code as the run
progresses, then filter workflow lists by them, such as every order whose
status is `charged`. Use [memo](./memo.md) for values that only need to be
shown, not filtered, and a [query](./queries.md) to ask a running workflow a
question.

Search attribute values are stored and shown as plain text to anyone who can
list or describe workflows in the namespace. Don't put secrets, tokens or
personal data in them.

## Registering attributes {#registering-attributes}

A namespace keeps a list of registered attributes, each with a type.
`POST /api/search-attributes` with a body such as
`{"name": "OrderStatus", "type": "keyword"}` registers one, and needs an admin
token. `GET /api/search-attributes` lists the registered and system attributes,
and `DELETE /api/search-attributes/{name}` removes a registration. The
`dw search-attribute:create` [CLI command](../polyglot/cli-reference.md) does
the same.

| Type | Values |
| --- | --- |
| `keyword` | A string up to 255 characters, compared as a whole. |
| `string` (or `text`) | A string up to 2,048 characters. |
| `int` | A whole number. |
| `float` (or `double`) | A number. |
| `bool` | `true` or `false`. |
| `datetime` | An RFC 3339 timestamp, stored as a UTC instant. |
| `keyword_list` | A list of strings, each up to 255 characters. |

The Server refuses a registration when:

| Refusal | Status and `reason` |
| --- | --- |
| The name doesn't start with a letter, uses characters other than letters, digits and `_`, or is longer than 128 characters. | `422`, with `name` |
| The name is a system attribute, such as `WorkflowType`, `WorkflowId`, `Status` or `StartTime`, an alias of one, or starts with `__`. | `409`, `name_reserved` |
| The name is already registered. | `409`, `attribute_already_exists`, with the existing type |
| The namespace already has `DW_MAX_SEARCH_ATTRIBUTES` custom attributes (100). | `422`, `search_attribute_limit_reached` |

A registered key must carry a value of its type, and a start or an upsert with
the wrong type is refused. A key that isn't registered is still accepted, and
the Server infers its type: a boolean, an integer, a number, a list of strings,
or a string, which is a `keyword` unless it is longer than 255 characters or
contains whitespace. Registering one attribute doesn't affect workflows that
write other keys.

Only registered attributes can be used in a list filter. Deleting a
registration stops checking the key's type and makes filters on it invalid;
stored values stay. To change an attribute's type, register a new name, write
it from your workflows, and filter on it once runs have caught up. A value
stored under the old type isn't converted.

## Set attributes and filter by them {#set-attributes-and-filter-by-them}

At start, a client passes search attributes with the start request. From
workflow code, an upsert command sets or removes keys; the worker sends it with
the task's other commands. The Server merges each upsert into the run's
attributes and records a `SearchAttributesUpserted` event. Setting a key to
`null`, or to an empty string, removes it. Replay reads the recorded event and
sends nothing again.

Each example registers `OrderStatus` as a `keyword`, sets it to `received` at
start where the SDK can, updates it from workflow code around a charge, and
lists the runs where it is `charged`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"fmt"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ProcessOrder = dw.Workflow[Order, string]("orders.process")
	Charge       = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charging")); err != nil {
		return "", err
	}
	receipt, err := workflow.CallActivity(ctx, Charge, order)
	if err != nil {
		return "", err
	}
	if err := workflow.UpsertSearchAttributes(ctx, workflow.SearchAttributeKeyword("OrderStatus", "charged")); err != nil {
		return "", err
	}
	return receipt, nil
}

func StartOrder(ctx context.Context, sdk *client.Client) error {
	_, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
		WorkflowID:       "order-1042",
		TaskQueue:        "orders",
		SearchAttributes: map[string]any{"OrderStatus": "received"},
	}, Order{ID: "1042"})
	return err
}

func ChargedOrders(ctx context.Context, sdk *client.Client) error {
	page, err := sdk.ListWorkflows(ctx, client.ListOptions{Query: `OrderStatus = "charged"`})
	if err != nil {
		return err
	}
	for _, run := range page.Workflows {
		fmt.Println(run.WorkflowID, run.RunID)
	}
	return nil
}
```

A Go client sets search attributes at start with
`client.StartOptions.SearchAttributes` and filters workflow lists by them with
`ListOptions.Query`. In workflow code, `workflow.UpsertSearchAttributes` takes
typed constructors such as `workflow.SearchAttributeKeyword` and
`workflow.SearchAttributeDatetime`, and `workflow.RemoveSearchAttribute`
removes a key. `description.SearchAttributes()` returns the run's current
attributes. The Go SDK doesn't register search attributes; use another SDK's
client, the CLI or the HTTP API to register `OrderStatus`. See
[Memo and search attributes](https://go.durable-workflow.com/sdk/workflow/#UpsertMemo) in
the Go documentation.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Client;
use DurableWorkflow\Worker\WorkflowContext;

final class OrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $context->upsertSearchAttributes(['OrderStatus' => 'charging'], ['OrderStatus' => 'keyword']);
        $receipt = $context->activity('orders.charge', [$orderId]);
        $context->upsertSearchAttributes(['OrderStatus' => 'charged'], ['OrderStatus' => 'keyword']);

        return $receipt;
    }
}

$client = new Client(
    baseUri: getenv('DURABLE_WORKFLOW_SERVER_URL'),
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN'),
);

$client->createSearchAttribute('OrderStatus', 'keyword');
$client->startWorkflow(
    workflowType: 'orders.process',
    workflowId: 'order-1042',
    taskQueue: 'orders',
    input: ['1042'],
    searchAttributes: ['OrderStatus' => 'received'],
);
$page = $client->listWorkflows(query: "OrderStatus = 'charged'");
```

The second argument of `upsertSearchAttributes()` declares each value's type.
`describeWorkflow()` returns the run's `searchAttributes`, and
`listSearchAttributes()` and `deleteSearchAttribute()` manage registrations.
See
[What the client can do](https://php.durable-workflow.com/getting-started/client-setup/#what-the-client-can-do)
in the PHP documentation.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, workflow


@workflow.defn(name="orders.process")
class OrderProcess:
    def run(self, ctx: workflow.WorkflowContext, order_id: str):
        yield ctx.upsert_search_attributes({"OrderStatus": "charging"})
        receipt = yield ctx.schedule_activity("orders.charge", [order_id])
        yield ctx.upsert_search_attributes({"OrderStatus": "charged"})
        return receipt


async def main(client: Client) -> None:
    await client.create_search_attribute("OrderStatus", "keyword")
    await client.start_workflow(
        workflow_type="orders.process",
        task_queue="orders",
        workflow_id="order-1042",
        input=["1042"],
        search_attributes={"OrderStatus": "received"},
    )
    page = await client.list_workflows(query="OrderStatus = 'charged'")
    for run in page.executions:
        print(run.workflow_id)
```

`ctx.upsert_search_attributes()` is a command that workflow code yields.
`describe_workflow()` returns the run's `search_attributes`. See
[Search attributes](https://python.durable-workflow.com/guides/client/#list-workflows) in the Python SDK
documentation.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Client, SearchAttributeUpdate, Worker, WorkflowListOptions};

fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charging")?)?;
        let receipt = ctx.activity("orders.charge", input).await?;
        ctx.upsert_search_attributes(SearchAttributeUpdate::new().keyword("OrderStatus", "charged")?)?;
        Ok(receipt)
    });
}

async fn charged_orders(client: &Client) -> durable_workflow::Result<()> {
    let page = client
        .list_workflows(WorkflowListOptions::new().query("OrderStatus = 'charged'"))
        .await?;
    for run in page.workflows {
        println!("{} {}", run.workflow_id, run.run_id);
    }
    Ok(())
}
```

`SearchAttributeUpdate` sets typed values with `keyword`, `string`, `int`,
`float`, `bool`, `datetime` and `keyword_list`, and removes keys with
`delete`. `WorkflowStartOptions::search_attributes(update)` sets them at
start, where a `delete` is refused before anything is sent. The Rust SDK
doesn't register them. See [Workflow lists and history](https://rust.durable-workflow.com/durable_workflow/guide/operations/index.html#find-runs-and-read-their-history)
in the Rust documentation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="search-attributes.ts"
import { Client } from '@durable-workflow/sdk/client';
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

export const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  ctx.upsertSearchAttributes({ OrderStatus: 'charging' }, { OrderStatus: 'keyword' });
  const receipt = await ctx.activity(charge, orderId);
  ctx.upsertSearchAttributes({ OrderStatus: 'charged' }, { OrderStatus: 'keyword' });
  return receipt;
});

const client = new Client({
  endpoint: process.env.DURABLE_WORKFLOW_SERVER_URL ?? 'http://localhost:8080',
  token: process.env.DURABLE_WORKFLOW_AUTH_TOKEN,
});
await client.start(processOrder, {
  workflowId: 'order-1042',
  taskQueue: 'orders',
  args: ['1042'],
  searchAttributes: { OrderStatus: 'received' },
});

const charged = await client.listWorkflows({ query: 'OrderStatus = "charged"' });
console.log(charged.workflows.map((run) => run.workflowId));
```

The TypeScript SDK sets search attributes at start and from workflow code, and
filters workflow lists by them with `client.listWorkflows()` or
`client.workflows()`. It doesn't register attributes. Use another SDK's
client, the CLI or the HTTP API for that. See
[`ctx.upsertSearchAttributes()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#upsertsearchattributes)
and [`client.listWorkflows()`](https://typescript.durable-workflow.com/api/sdk/client/Client/#listworkflows) in the
TypeScript API reference.

</TabItem>
</Tabs>

## Search attribute support by SDK {#search-attribute-support-by-sdk}

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Register, list and delete definitions | No | Yes | Yes | No | No |
| Set at start | Yes | Yes | Yes | Yes | Yes |
| Upsert from workflow code | Yes | Yes | Yes | Yes | Yes |
| Filter workflow lists | Yes | Yes | Yes | Yes | Yes |

## Limits and refusals {#limits-and-refusals}

The Server checks attributes before it writes anything:

- A run holds at most 100 attributes and 65,536 bytes of them in total.
  Strings are limited to 2,048 characters, and keywords and list members to
  255. See [Search attribute size](../constraints/structural-limits.md#search-attribute-size).
- Keys in an upsert are 1 to 64 characters of letters, digits, `_`, `.`, `:`
  or `-`, and not a number. Keys that filters use must also be valid
  registration names, so use letters, digits and `_`, starting with a letter.
- An invalid start is refused with `422` and the failing fields.
- An invalid upsert makes the Server refuse the workflow task completion that
  carries it, with `422` and the failing command field. None of that task's
  commands are recorded, and the run stays where it was until a worker sends a
  valid completion.
- Each upsert adds a `SearchAttributesUpserted` event, so upserting in a loop
  grows history.

## Visibility and filtering {#visibility-and-filtering}

Describing a workflow returns its `search_attributes`, and each upsert appears
in the run's history and history export. To filter, pass a query to
`GET /api/workflows?query=...`, such as
`OrderStatus = "charged" AND StartTime >= "2026-11-14T00:00:00Z"`. The
[Visibility Query Language](../polyglot/visibility-query-language.md) lists the
operators each type supports, quoting rules and pagination.

### Parent and child list filters {#parent-child-list-filters}

A child workflow starts with its parent's search attributes and memo, then can
upsert its own; see
[Search attributes and memo](./child-workflows.md#child-metadata-inheritance).
A filter on an inherited attribute matches the parent and every child that
still carries the value. There is no built-in roots-only or children-only
predicate: `ParentWorkflowId`, `RootWorkflowId` and `IsChildWorkflow` aren't
query fields, and registering an attribute with such a name doesn't fill it
in. To tell parents from children, have the child upsert its own value, such
as `IsChild = true`, or read the run's parent from its description.

## Datetime values {#repair-datetime-search-attributes}

The Server stores a `datetime` value as a UTC instant with microsecond
precision: `2026-10-08T12:34:56.123456+02:00` is stored as
`2026-10-08T10:34:56.123456Z`. Send timestamps with an explicit offset or `Z`;
a timestamp without one is read as UTC. Filters compare instants, so values
written with different offsets compare correctly.

## Continue-as-new {#continue-as-new}

When a run continues as new, the new run starts with the old run's search
attributes and memo, and can upsert from there. A retry of a child workflow
also keeps them. See [Continue-As-New](./continue-as-new.md).

## Search attributes and memo {#search-attributes-vs-memo}

| | Search attributes | Memo |
| --- | --- | --- |
| Set | At start and from workflow code | At start and from workflow code |
| Values | Typed scalars and keyword lists | Any payload value |
| Indexed for list filters | Yes, when registered | No |
| History | `SearchAttributesUpserted` per upsert | `MemoUpserted` per upsert |

For structured values that only need to be shown, use [memo](./memo.md).
Existing embedded Laravel applications move to these calls with
[Move from the Laravel package](/docs/laravel-adoption/).
