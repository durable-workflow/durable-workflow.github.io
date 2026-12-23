---
tags:
  - payloads
  - encryption
---

# Protege las cargas útiles

Usa la protección de cargas útiles si el entorno de ejecución y sus operadores no deben poder leer los datos de negocio de un workflow. Un cliente del SDK configurado cifra los valores compatibles antes de enviarlos a Server nativo. Los workers descifran las entradas y cifran los valores nuevos con claves que custodia tu aplicación. Activa la protección solo en los clientes y workers de la carga de trabajo elegida.

Usa Server nativo 3.33.1 o posterior que anuncie `protected_signal_validation_v1` en la información del clúster, junto con la versión correspondiente del SDK. Los ejemplos inician un workflow protegido con una clave, detienen su worker y arrancan un reemplazo con ambas claves antes de enviar una señal con la nueva clave de escritura.

## Ejecuta un ejemplo de rotación de claves {#run-a-key-rotation-example}

- [Go SDK v0.35.0](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring) con `payloadcrypto` v0.1.0, como se muestra [más abajo](#configure-the-go-sdk)
- [PHP SDK 3.35.0](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK 2.27.0](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK 4.27.0](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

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

Los identificadores, nombres, espacios de nombres, colas, campos de búsqueda, campos de memo y mensajes de error de la aplicación siguen visibles. Los detalles de heartbeat, los checkpoints y la entrada administrada quedan fuera de este alcance. Evita incluir datos sensibles en esos campos y en los registros.
