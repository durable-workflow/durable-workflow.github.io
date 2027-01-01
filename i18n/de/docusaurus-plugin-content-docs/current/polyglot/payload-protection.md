---
tags:
  - payloads
  - encryption
---

# Nutzdaten schützen

Verwende den Nutzdatenschutz, wenn die Laufzeit und ihre Betreiber die Geschäftsdaten eines Workflows nicht lesen sollen. Ein entsprechend konfigurierter SDK-Client verschlüsselt unterstützte Werte, bevor er sie an den nativen Server sendet. Worker entschlüsseln Eingaben und verschlüsseln neue Werte mit Schlüsseln deiner Anwendung. Aktiviere den Schutz nur für Clients und Worker der vorgesehenen Arbeitslast.

Die Beispiele starten einen geschützten Workflow mit einem Schlüssel, halten seinen Worker an und senden anschließend mit einem neuen Schreibschlüssel ein Signal an den Ersatz-Worker, der beide Schlüssel hat.

## Ein Beispiel zur Schlüsselrotation ausführen {#run-a-key-rotation-example}

- [Go SDK](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring) mit `payloadcrypto`, wie [unten](#configure-the-go-sdk) gezeigt
- [PHP SDK](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Das Go SDK konfigurieren {#configure-the-go-sdk}

Das Go SDK nimmt einen `payload.Codec` in `client.Config` und `worker.Config` entgegen. Das optionale Modul `go.durable-workflow.com/sdk/payloadcrypto` stellt den Schlüsselbund bereit. Für eine Rotation bauen die Ersatzprozesse einen Schlüsselbund, der beide Schlüssel enthält und den neuen als Schreibschlüssel benennt:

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

Setze `Namespace` in beiden Konfigurationen genau auf den Namespace, wie der Server ihn registriert. Jeder Schlüssel besteht aus 32 Bytes aus deinem Geheimnisspeicher. Eine leere Schreibschlüssel-ID ergibt einen Schlüsselbund, der nur lesen kann, zum Beispiel für ein Offline-Replay mit `worker.ReplayOptions.PayloadCodec` und `PayloadNamespace`. Signale mit Anfrageschlüssel und alle Aktualisierungen müssen mit `client.PrepareSignal` oder `client.PrepareUpdate` vorbereitet werden, damit Wiederholungen den ursprünglichen Chiffretext senden. Siehe den [Go-Dokumentation](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring).

## Schlüssel wechseln und Replay-Zugriff behalten {#rotate-without-losing-replay-access}

Erzeuge den neuen Schlüssel und verteile beide Schlüssel an alle Clients und Worker im Namespace. Wechsle den aktiven Schreibschlüssel erst, wenn alle Prozesse beide Schlüssel lesen können. Starte Prozesse neu, die Schlüssel beim Start laden. Der Ersatz-Worker liest gespeicherte Eingaben beim Replay mit dem alten Schlüssel und verschlüsselt sein Ergebnis mit dem neuen.

Bewahre alte Schlüssel auf, solange Verlaufsdaten, externe Objekte oder für die Wiederherstellung benötigte Sicherungen davon abhängen. Fehlt ein Schlüssel, meldet das SDK `payload_key_unavailable`. Aufbewahrte Nutzdaten behalten ihren ursprünglichen Chiffretext und ihre Schlüssel-IDs.

## Schutzumfang {#know-what-is-protected}

Der Schutz umfasst dauerhafte Eingaben und Ergebnisse von Workflows und gewöhnlichen Aktivitäten, gespeicherte Seiteneffektergebnisse sowie Anwendungssignale, Aktualisierungen und von Workern ausgeführte Abfragen. Untergeordnete und mit Continue-as-New fortgesetzte Läufe erben den Schutz. Externe Nutzdatenspeicher erhalten Chiffretext. Betriebswerkzeuge können geschützte Werte kennzeichnen.

IDs, Namen, Namespaces, Warteschlangen, durchsuchbare Felder und Memo-Felder bleiben sichtbar. In Go und PHP bleibt der Text eines Anwendungsfehlers im Worker, der ihn protokolliert: Der Server erhält den Typ des Fehlers und einen festen Satz. Workflows und Clients sollten sich deshalb nach dem Typ richten. Python und Rust senden den Text lesbar; halte dort vertrauliche Werte aus Fehlermeldungen heraus. Die Details eines Fehlers oder eines Heartbeats werden gar nicht gesendet, und der Worker protokolliert das einmal. Verwaltete Eingänge fallen außerhalb dieses Schutzumfangs. Speichere keine vertraulichen Daten in diesen Feldern oder Protokollen.

Einige Schritte sind nicht abgedeckt, weil der Workflow-Code dort Werte einträgt, die lesbar blieben. Bei eingeschaltetem Schutz schlägt ein Workflow fehl, sobald er eine lokale Aktivität ausführt, einem anderen Workflow ein Signal sendet, eine Nexus-Operation aufruft, in einen Workflow-Stream schreibt oder aus einem Nachrichtenstrom liest. Der Fehler nennt den Schritt. Der Workflow-Code kann ihn nicht abfangen, deshalb macht eine Saga die Schritte davor nicht rückgängig. Wenn ein Workflow einen seiner Abbruchbereiche abbricht, lässt der Worker den Grund weg und protokolliert das einmal.

Der Grund, den ein Client beim Abbrechen eines Workflows angibt, ist nicht verschlüsselt, weil Betreiber ihn in Waterline und `dw` sehen.

Wenn beim Einschalten des Schutzes Workflows laufen, erlaube den Workern, unverschlüsselte Payloads zu lesen, bis diese Workflows beendet sind. Die Anleitung deines SDK nennt die Option. Schritte, die sie vorher ausgeführt haben, gelten weiter, und ein Nachrichtenstrom, aus dem sie schon gelesen haben, läuft weiter.
