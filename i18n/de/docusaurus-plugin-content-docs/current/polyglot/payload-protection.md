---
tags:
  - payloads
  - encryption
---

# Nutzdaten im Service-Modus schützen

Verwende den Nutzdatenschutz, wenn die Laufzeit und ihre Betreiber die Geschäftsdaten eines Workflows nicht lesen sollen. Ein entsprechend konfigurierter SDK-Client verschlüsselt unterstützte Werte, bevor er sie an den nativen Server sendet. Worker entschlüsseln Eingaben und verschlüsseln neue Werte mit Schlüsseln deiner Anwendung. Aktiviere den Schutz nur für Clients und Worker der vorgesehenen Arbeitslast.

Verwende Native Server ab Version 3.33.1, der `protected_signal_validation_v1` in den Clusterinformationen meldet, und die passende SDK-Version. Die Beispiele starten einen geschützten Workflow mit einem Schlüssel, halten seinen Worker an und senden anschließend mit einem neuen Schreibschlüssel ein Signal an den Ersatz-Worker, der beide Schlüssel hat.

## Ein Beispiel zur Schlüsselrotation ausführen

- [PHP SDK 3.35.0](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK 2.27.0](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK 4.27.0](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Schlüssel wechseln und Replay-Zugriff behalten

Erzeuge den neuen Schlüssel und verteile beide Schlüssel an alle Clients und Worker im Namespace. Wechsle den aktiven Schreibschlüssel erst, wenn alle Prozesse beide Schlüssel lesen können. Starte Prozesse neu, die Schlüssel beim Start laden. Der Ersatz-Worker liest gespeicherte Eingaben beim Replay mit dem alten Schlüssel und verschlüsselt sein Ergebnis mit dem neuen.

Bewahre alte Schlüssel auf, solange Verlaufsdaten, externe Objekte oder für die Wiederherstellung benötigte Sicherungen davon abhängen. Fehlt ein Schlüssel, meldet das SDK `payload_key_unavailable`. Aufbewahrte Nutzdaten behalten ihren ursprünglichen Chiffretext und ihre Schlüssel-IDs.

## Schutzumfang

Der Schutz umfasst dauerhafte Eingaben und Ergebnisse von Workflows und gewöhnlichen Aktivitäten, gespeicherte Seiteneffektergebnisse sowie Anwendungssignale, Aktualisierungen und von Workern ausgeführte Abfragen. Untergeordnete und mit Continue-as-New fortgesetzte Läufe erben den Schutz. Externe Nutzdatenspeicher erhalten Chiffretext. Betriebswerkzeuge können geschützte Werte kennzeichnen.

IDs, Namen, Namespaces, Warteschlangen, durchsuchbare Felder, Memo-Felder und Anwendungsfehlermeldungen bleiben sichtbar. Aktivitäts-Heartbeats, Checkpoints und verwaltete Eingänge fallen außerhalb dieses Schutzumfangs. Speichere keine vertraulichen Daten in diesen Feldern oder Protokollen.
