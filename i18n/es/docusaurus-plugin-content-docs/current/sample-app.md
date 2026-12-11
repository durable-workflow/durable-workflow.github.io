---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - aplicación de ejemplo
  - consumidor Laravel
  - ejemplo de workflow de IA
  - panel de Waterline
---

# Aplicación de ejemplo {#sample-app}

https://github.com/durable-workflow/sample-app

La aplicación de ejemplo contiene aplicaciones estándar, una por cada lenguaje
y framework. Cada aplicación usa el SDK de Durable Workflow de su lenguaje contra
un Durable Workflow Server, y todas implementan el mismo workflow de aprobación
de pedidos, de modo que puedes compararlas.

| Aplicación | Lenguaje | Framework |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel para Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel, modo servicio |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel para Rust |

Clona el repositorio o
[ábrelo en GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
y ejecuta una aplicación con `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # Server + Waterline, then the app and its worker
```

El README de cada aplicación indica qué archivos leer primero. El
[README de las aplicaciones](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
describe el escenario compartido y el contrato que implementa cada aplicación.
Para un primer workflow con un SDK, usa el
[inicio rápido de Durable Workflow 2.0](/docs/quickstart/).

## Galería de Laravel integrado {#embedded-laravel-gallery}

El resto de esta página documenta la galería de Laravel integrado: una aplicación
Laravel 13 sobre el motor integrado de Durable Workflow 2.0. Se retiró de la rama
principal del repositorio, y estas instrucciones usan el commit
[`181454c`](https://github.com/durable-workflow/sample-app/tree/181454c522448ea756ef1dc4e40137585f296ce2),
el último que la contiene. La galería ya no cambia. La biblioteca Laravel
integrada sobre la que funciona está congelada: recibe correcciones de
seguridad, pero no funciones nuevas. Para llevar una aplicación integrada al
modo servicio, sigue [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

> ¿Buscas la versión de Laravel 12 / Durable Workflow 1.x? Se conserva en la [rama `Laravel-12`](https://github.com/durable-workflow/sample-app/tree/Laravel-12). Los artículos y tutoriales antiguos que usan patrones de v1 (por ejemplo, `Workflow\Workflow`, `yield activity(...)`, `Workflow\Activity`) corresponden a esa rama.

### Galería de ejemplos {#sample-gallery}

Cada entrada identifica el patrón que enseña, la clase de workflow que lo
ejercita, el comando Artisan que lo ejecuta y la pantalla de Waterline que
demuestra que la ejecución se confirmó.

| Patrón | Clase de workflow | Comando | Pantalla de Waterline |
|---------|----------------|---------|------------------|
| Workflow v2 determinista mínimo | `App\Workflows\Simple\SimpleWorkflow` | `php artisan app:workflow` | Lista de ejecuciones → detalle con dos eventos de actividad y un evento `WorkflowCompleted` |
| Medición duradera del tiempo transcurrido sin desviación al reproducir | `App\Workflows\Elapsed\ElapsedTimeWorkflow` | `php artisan app:elapsed` | Detalle con dos eventos `SideEffectRecorded` de lecturas del reloj con `sideEffect` antes y después de un evento `TimerFired` |
| Coordinación entre aplicaciones Laravel | `App\Workflows\Microservice\MicroserviceWorkflow` | `php artisan app:microservice` | Detalle con eventos de actividad enrutados mediante colas de tareas entre los workers de la aplicación y del microservicio |
| Automatización del navegador con artefactos capturados | `App\Workflows\Playwright\CheckConsoleErrorsWorkflow` | `php artisan app:playwright` | Detalle con las actividades de Playwright, FFmpeg y limpieza, en ese orden |
| Workflow iniciado por webhook con espera de señal | `App\Workflows\Webhooks\WebhookWorkflow` | `php artisan app:webhook` | Detalle con `WorkflowStarted` desde la entrada del webhook y un evento `SignalReceived` para `ready` |
| Bucle de actividad de IA con reintentos y validación duraderos | `App\Workflows\Prism\PrismWorkflow` | `php artisan app:prism` | Detalle con intentos repetidos de actividad y el `ActivityCompleted` que satisface el validador |
| Agente de IA dirigido por señales con compensación de saga | `App\Workflows\Ai\AiWorkflow` | `php artisan app:ai` | Detalle con una referencia de flujo de mensajes, historial de actualizaciones y las actividades de compensación registradas tras fallar una saga |
| Conversación de larga duración con aprobación humana y continuación como nueva ejecución | `App\Workflows\Conversation\ConversationWorkflow` | `php artisan app:conversation` | Lista de ejecuciones con una ejecución por generación; detalle con eventos `SignalReceived` para `message` y `decision`, las actividades del modelo y de la respuesta, y una ejecución continuada |

La columna de Waterline indica los eventos esperados en una ejecución correcta.
Si falta alguno en tu ejecución local, esa carencia ayuda a localizar un problema
del worker o del entorno.

### Enlaces a páginas de patrones {#pattern-page-cross-links}

Las páginas de patrones enlazan directamente al workflow de ejemplo que ejercita
cada funcionalidad. Usa esta tabla para pasar de una página de patrón al workflow
ejecutable correspondiente.

| Página del patrón | Workflow de ejemplo |
|--------------|-----------------|
| [Sagas](/docs/features/sagas) | `App\Workflows\Ai\AiWorkflow` (`php artisan app:ai`) |
| [Señales](/docs/features/signals) | `App\Workflows\Webhooks\WebhookWorkflow` (`php artisan app:webhook`) |
| [Flujos de mensajes](/docs/features/message-streams) | `App\Workflows\Ai\AiWorkflow` (`php artisan app:ai`) |
| [Continuar como nueva ejecución](/docs/features/continue-as-new) | `App\Workflows\Conversation\ConversationWorkflow` (`php artisan app:conversation`) |
| [Referencia de workflows conversacionales](/docs/conversational-workflows) | `App\Workflows\Conversation\ConversationWorkflow` (`php artisan app:conversation`) |
| [Workflows hijos](/docs/features/child-workflows) | Todavía no hay una entrada específica en la galería. Usa la guía de workflows hijos. |
| [Efectos secundarios](/docs/features/side-effects) | `App\Workflows\Elapsed\ElapsedTimeWorkflow` (`php artisan app:elapsed`) |
| [Webhooks](/docs/features/webhooks) | `App\Workflows\Webhooks\WebhookWorkflow` (`php artisan app:webhook`) |
| [Workflows MCP](/docs/mcp-workflows) | Todas las entradas de la galería, expuestas mediante `config/workflow_mcp.php` |

**Paso 1**

Haz un fork de este repositorio. Sube a tu fork una rama que apunte al commit
`181454c` y luego crea un codespace en tu fork a partir de esa rama.

```bash
git clone https://github.com/<your-account>/sample-app.git
cd sample-app
git push origin 181454c522448ea756ef1dc4e40137585f296ce2:refs/heads/embedded-laravel
```

![Creación del codespace](https://user-images.githubusercontent.com/1130888/233664377-f300ad50-5436-4bb8-b172-c52e12047264.png)

**Paso 2**

Espera a que termine la preparación del codespace. Debería tardar entre 5 y 10 minutos.

**Paso 3**

Al terminar verás el editor y el terminal en la parte inferior.

![Editor y terminal](https://user-images.githubusercontent.com/1130888/233665550-1a4f2098-2919-4108-ac9f-bef1a9f2f47c.png)

**Paso 4**

Ejecuta composer install.

```bash
composer install
```

**Paso 5**

Ejecuta el comando de inicialización para configurar la aplicación, instalar dependencias adicionales y ejecutar las migraciones.

```bash
php artisan app:init
```

La ruta `php artisan migrate` de la aplicación de ejemplo carga directamente las migraciones de los paquetes Workflow y Waterline. Todas las tablas y vistas guardadas de Waterline quedan listas tras la instalación normal.

**Paso 6**

Inicia el worker de colas para procesar workflows y actividades.

```bash
php artisan queue:work
```

En tu propia aplicación, configura el tiempo límite de jobs del worker como se describe en [Tiempo límite del worker](/docs/installation/#worker-timeout).

Para comprobar el propio ciclo de reparación sin esperar a que un worker ocupado llegue a otro ciclo `Looping`, ejecuta una pasada explícita de recuperación desde un segundo terminal:

```bash
php artisan workflow:v2:repair-pass
```

Este comando usa la misma exploración y política de espera progresiva que el bucle del worker. Resulta útil tras corregir un problema local de cola o backend, al validar una tarea perdida en la aplicación de ejemplo o cuando un codespace con poco tráfico tardaría en realizar otra pasada. Añade `--run-id=...` para limitarla a una o más ejecuciones seleccionadas durante un experimento, o `--instance-id=...` para abarcar toda la instancia.

**Paso 7**

Crea una ventana de terminal nueva.

![Nuevo terminal](https://user-images.githubusercontent.com/1130888/233666917-029247c7-9e6c-46de-b304-27473fd34517.png)

**Paso 8**

Inicia el workflow de ejemplo en el terminal nuevo.

```bash
php artisan app:workflow
```

**Paso 9**

Puedes abrir el panel de Waterline en https://[your-codespace-name]-80.preview.app.github.dev/waterline/dashboard.

![Panel de Waterline](https://user-images.githubusercontent.com/1130888/233669600-3340ada6-5f73-4602-8d82-a81a9d43f883.png)

Waterline muestra el estado duradero. Permite ver si un workflow arrancó, qué
ejecución es la actual, qué eventos tipados se confirmaron, qué esperas están
abiertas y qué acciones de operador hay disponibles. La telemetría del worker
es independiente: la latencia de sondeo, duración de tareas, configuración de
exportadores, métricas personalizadas y errores del proceso proceden de los
registros del worker PHP o del endpoint de métricas del SDK de un worker externo.

| Interfaz | Qué permite conocer | Comprobación de ejemplo |
| --- | --- | --- |
| Waterline y exportación del historial | Estado duradero del workflow, historial, reintentos, esperas, señales, actualizaciones, fallos y acciones de operador | Abre `/waterline/dashboard` y exporta el historial de la ejecución seleccionada |
| Registros del worker | Errores del proceso del worker de colas PHP y líneas del registro de la aplicación | Sigue `storage/logs/laravel.log` mientras se ejecuta `php artisan queue:work` |
| Métricas del SDK | Recuentos de peticiones del worker/cliente externo, latencia de sondeo y duración de tareas | Recoge el endpoint Prometheus/OpenMetrics del worker del SDK |

Para un worker Python, instala el extra de Prometheus y expón las métricas
desde el propio proceso:

```bash
pip install 'durable-workflow[prometheus]'
```

```python
from prometheus_client import start_http_server

from durable_workflow import Client, PrometheusMetrics, Worker

metrics = PrometheusMetrics()
start_http_server(9102)

async with Client("http://localhost:8080", token="secret", metrics=metrics) as client:
    worker = Worker(
        client,
        task_queue="default",
        workflows=[GreeterWorkflow],
        activities=[greet],
        metrics=metrics,
    )
    await worker.run()
```

Sustituye `GreeterWorkflow` y `greet` por los manejadores de workflow y actividad
registrados en ese worker.

Recoge `:9102/metrics` para obtener las series `durable_workflow_worker_*` y
`durable_workflow_client_*`. Estas métricas explican el rendimiento del worker.
Waterline sigue siendo la referencia para el historial de workflow confirmado.

La pantalla de detalle de Waterline incluye la acción «Export History» para la ejecución seleccionada. Si muestra la ejecución actual de la instancia, usa la ruta de exportación de ejecución actual de la instancia. El detalle de una ejecución histórica sigue usando la ruta explícita `/runs/{runId}/history-export`. También puedes exportar el mismo paquete de reproducción y depuración desde el terminal:

```bash
php artisan workflow:v2:history-export {workflow-instance-id} --run-id={workflow-run-id} --output=storage/app/workflow-history/example.json --pretty
```

La exportación incluye una suma de integridad SHA-256. Configura `DW_V2_HISTORY_EXPORT_SIGNING_KEY` y `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` en el entorno de la aplicación si otro sistema necesita verificar el paquete con una firma HMAC.

El bloque `selected_run` exportado incluye `waits_projection_source`, `timeline_projection_source`, `timers_projection_source` y `lineage_projection_source`. El bloque `links` incluye además `projection_source`. Las secciones `links.parents` / `links.children` proceden primero del historial tipado de relaciones de la ejecución seleccionada, por lo que las relaciones de workflows hijos y continue-as-new siguen visibles aunque las filas de enlaces mutables se hayan desviado en un experimento local. Cuando una relación solo sobrevive en datos antiguos de compatibilidad mutables, el paquete la marca con `history_authority = mutable_open_fallback` y `diagnostic_only = true`, en vez de rehidratar silenciosamente metadatos adicionales al exportar.

### Flujos de mensajes de workflows de IA {#ai-workflow-message-streams}

Los workflows repetidos de IA o entrada humana deben usar la fachada de flujos
de mensajes v2 como patrón de creación:

```php
$reply = $this->inbox('ai.assistant')->receiveOne();

$this->outbox('ai.assistant')->sendReference(
    targetInstanceId: $this->workflowId(),
    payloadReference: $storedReplyReference,
    correlationId: $requestId,
);
```

Mantén el almacenamiento de cargas grandes de petición/respuesta en la
aplicación y pasa la referencia almacenada por el flujo. Los ejemplos nuevos no
deben enseñar a escribir directamente `workflow_messages`, `MessageStreamCursor`
ni llamadas a `MessageService`. Consulta [Flujos de mensajes](/docs/features/message-streams)
para ver el contrato estable de inbox/outbox v2.

**Paso 10**

Ejecuta las pruebas de workflows y actividades.

```bash
vendor/bin/phpunit
```

Ya puedes crear y probar workflows.

### Servidor MCP para clientes de IA {#ai-client-mcp-server}

La aplicación también expone un servidor MCP de Laravel en `/mcp/workflows`. Es la interfaz de referencia para clientes de IA de Durable Workflow v2: ofrece a los agentes descubrimiento estructurado de workflows, inicio, estado, salida, historial tipado reciente y datos de fallos sin extraer información de las páginas de Waterline.

Para el contrato detallado del endpoint y las herramientas MCP, consulta
[Interfaz de workflows MCP](/docs/mcp-workflows). Para el contrato general de
desarrollo asistido por IA, incluidos los manifiestos LLM de v2, códigos de
salida de CLI, exportaciones de Waterline y referencias de SDK, consulta
[Desarrollo asistido por IA](/docs/ai-assisted-development).

El paquete Laravel MCP registra el servidor desde `routes/ai.php`. Las claves de workflow expuestas están en `config/workflow_mcp.php`. Cada entrada puede incluir la clase y metadatos de descubrimiento, como descripción, requisitos de credenciales y argumentos esperados.

Herramientas predeterminadas:

| Herramienta | Función |
| --- | --- |
| `list_workflows` | Enumera las claves de workflow configuradas, requisitos de credenciales, estados de v2 y, opcionalmente, ejecuciones recientes. |
| `start_workflow` | Inicia un workflow v2 configurado y devuelve `workflow_id`, `run_id`, estado, clave de negocio y resultado del comando. |
| `get_workflow_result` | Sondea la ejecución actual o seleccionada y devuelve estado, salida, metadatos de visibilidad y resumen del último fallo. |
| `get_workflow_history` | Devuelve un tramo final acotado de eventos tipados del historial v2 y los últimos fallos duraderos para depuración. |
| `diagnose_workflow` | Clasifica una ejecución seleccionada con datos estructurados, causa raíz, solución y siguientes acciones. |
| `repair_workflow` | Solicita el comando de reparación integrado de v2 y devuelve un resultado de mutación estructurado: aceptado, rechazado o innecesario. |

Un ciclo habitual de agente es:

```json
{"tool": "list_workflows", "arguments": {"show_recent": true, "limit": 5}}
{"tool": "start_workflow", "arguments": {"workflow": "simple", "business_key": "demo-001"}}
{"tool": "get_workflow_result", "arguments": {"workflow_id": "<workflow_id>"}}
{"tool": "get_workflow_history", "arguments": {"run_id": "<run_id>", "limit": 25}}
```

Usa `simple` o `elapsed` para comprobaciones básicas sin credenciales. El workflow `prism` se expone como ejemplo de IA, pero requiere `OPENAI_API_KEY` para que un worker pueda completarlo.
