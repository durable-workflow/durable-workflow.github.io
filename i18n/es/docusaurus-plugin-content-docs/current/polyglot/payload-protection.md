---
tags:
  - payloads
  - encryption
---

# Protege las cargas útiles

Usa la protección de cargas útiles si el entorno de ejecución y sus operadores no deben poder leer los datos de negocio de un workflow. Un cliente del SDK configurado cifra los valores compatibles antes de enviarlos a Server nativo. Los workers descifran las entradas y cifran los valores nuevos con claves que custodia tu aplicación. Activa la protección solo en los clientes y workers de la carga de trabajo elegida.

Los ejemplos inician un workflow protegido con una clave, detienen su worker y arrancan un reemplazo con ambas claves antes de enviar una señal con la nueva clave de escritura.

## Ejecuta un ejemplo de rotación de claves {#run-a-key-rotation-example}

- [Go SDK](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring) con `payloadcrypto`, como se muestra [más abajo](#configure-the-go-sdk)
- [PHP SDK](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Configura el Go SDK {#configure-the-go-sdk}

El Go SDK acepta un `payload.Codec` en `client.Config` y `worker.Config`. El módulo opcional `go.durable-workflow.com/sdk/payloadcrypto` proporciona el llavero de claves. Para rotar, los procesos de reemplazo construyen un llavero que contiene ambas claves y designa la nueva como clave de escritura:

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

Establece `Namespace` en ambas configuraciones con el espacio de nombres exactamente como lo registra Server. Cada clave tiene 32 bytes procedentes de tu almacén de secretos. Un ID de escritura vacío crea un llavero de solo lectura, por ejemplo para la reproducción sin conexión con `worker.ReplayOptions.PayloadCodec` y `PayloadNamespace`. Las señales con clave y todas las actualizaciones deben prepararse con `client.PrepareSignal` o `client.PrepareUpdate` para que los reintentos envíen el texto cifrado original. Consulta la [documentación de Go](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring).

## Rota las claves y conserva el acceso a la reproducción {#rotate-without-losing-replay-access}

Genera la nueva clave y distribuye ambas claves a todos los clientes y workers del espacio de nombres. Cambia la clave de escritura activa cuando todos esos procesos puedan leer ambas versiones. Reinicia los procesos que cargan las claves al iniciar. El worker de reemplazo usa la clave anterior para reproducir la entrada conservada y cifra su resultado con la nueva.

Conserva las claves antiguas mientras algún historial, objeto externo o copia de seguridad necesaria para una restauración las siga usando. Una clave ausente produce `payload_key_unavailable`. Las cargas conservadas mantienen su texto cifrado y sus identificadores de clave originales.

## Qué se protege {#know-what-is-protected}

La protección abarca entradas y resultados duraderos de workflows y actividades normales, resultados de efectos secundarios registrados y valores de señales, actualizaciones y consultas ejecutadas por workers. Las ejecuciones hijas y las continuaciones como una nueva ejecución heredan la protección. El almacenamiento externo recibe texto cifrado. Las herramientas de operación pueden indicar que un valor está protegido.

Los identificadores, nombres, espacios de nombres, colas, campos de búsqueda y campos de memo siguen visibles. En Go y PHP, el texto de un error de la aplicación se queda en el worker, que lo registra en su log: el Server recibe el tipo del error y una frase fija, así que los workflows y clientes deben guiarse por el tipo. Python y Rust envían el texto legible; no incluyas ahí valores sensibles en los mensajes de error. Los detalles de un error o de un heartbeat no se envían, y el worker lo registra una vez en el log. La entrada administrada queda fuera de este alcance. Evita incluir datos sensibles en esos campos y en los registros.

Algunos pasos no están cubiertos, porque el código del workflow escribe en ellos valores que seguirían siendo legibles. Con la protección activada, un workflow falla en cuanto ejecuta una actividad local, envía una señal a otro workflow, llama a una operación de Nexus, escribe en un flujo de workflow o lee de un flujo de mensajes. El error indica el paso. El código del workflow no puede capturarlo, así que una saga no deshace los pasos anteriores. Cuando un workflow cancela uno de sus ámbitos, el worker omite el motivo y lo registra una vez en el log.

El motivo que da un cliente al cancelar un workflow no se cifra, porque los operadores lo ven en Waterline y `dw`.

Si hay workflows en ejecución cuando activas la protección, permite que los workers lean payloads sin cifrar hasta que esos workflows terminen. La guía de tu SDK indica la opción. Los pasos que dieron antes siguen siendo válidos, y un flujo de mensajes que ya leyeron continúa.
