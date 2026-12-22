---
sidebar_position: 3
description: Warum Aktivitätscode gefahrlos wiederholbar sein muss, mit welchen Kennungen Sie externe Effekte deduplizieren und was Sie über Aktivitätsversuche nicht annehmen sollten.
---

# Aktivitäts-Einschränkungen {#activity-constraints}

In Aktivitäten überschreitet ein Workflow die dauerhafte Grenze zu
Ein-/Ausgabe und Seiteneffekten. Sie werden nicht wie Workflow-Code erneut
abgespielt, aber dieselbe logische Aktivität **kann mehr als einmal laufen**.
Wenn ein Versuch fehlschlägt, einen Timeout überschreitet oder seinen Worker
verliert, startet der Server einen weiteren, sofern die
[Wiederholungsrichtlinie](../polyglot/activity-options.md#default-attempts) das
erlaubt. Selbst ein einziger Versuch kann seine Arbeit erledigen und verloren
gehen, bevor er sich zurückmeldet.

Das ist normales Verhalten, kein Fehlerpfad. Wenn eine Aktivität eine Zahlung
anlegt, eine E-Mail sendet, in ein anderes System schreibt oder eine externe
Ressource ändert, muss die Operation gefahrlos wiederholbar sein.

## Was das in der Praxis bedeutet {#what-this-means-in-practice}

- Jede logische Aktivität hat eine `activity_execution_id`, die über alle ihre
  Wiederholungen hinweg gleich bleibt.
- Jeder Versuch erhält zusätzlich eine eigene `activity_attempt_id` und eine
  Versuchsnummer.
- Ein Worker kann externe Arbeit abschließen, seine Lease verlieren und
  verspätet berichten. Der Server lehnt den verspäteten Bericht ab, weil dieser
  Versuch bereits geschlossen ist, der entfernte Effekt kann aber dennoch
  eingetreten sein.
- Aktivitätscode darf Ein-/Ausgabe, die Uhr, Zufall und veränderlichen
  Prozesszustand verwenden. Workflow-Code darf das nicht. Halten Sie diese
  Grenze klar.

## Bevorzugte Idempotenzmuster {#preferred-idempotency-patterns}

Viele externe APIs akzeptieren einen `Idempotency-Key`. Übergeben Sie die
dauerhafte Identität der Aktivität, wenn der entfernte Dienst einen solchen
Schlüssel unterstützt:

- Verwenden Sie die Aktivitätsausführungs-ID, wenn das entfernte System
  Wiederholungen als dieselbe logische Anfrage behandeln soll.
- Verwenden Sie die Versuchs-ID nur, wenn das entfernte System getrennte
  Versuche derselben logischen Arbeit unterscheiden muss.

Jedes SDK stellt Aktivitätscode diese Werte bereit; siehe
[Aktivitätsidentität in jedem SDK](./execution-guarantees.md#service-activity-identity).

Weitere gute Muster:

- Schreiben Sie auf eine externe Ressource, die vom Workflow oder durch einen
  natürlichen Schlüssel benannt wird.
- Verwenden Sie Upserts oder Deduplizierungstabellen, die über eine dauerhafte
  Kennung geschlüsselt sind.
- Machen Sie die Operation von Natur aus idempotent, sodass der zweite Aufruf
  nichts ändert.

Viele Operationen sind von Natur aus idempotent. Ein zweimal kodiertes Video
ergibt dasselbe Video. Das zweimalige Löschen derselben Datei bewirkt beim
zweiten Mal nichts.

Manche Operationen sind nicht idempotent, aber ein Duplikat kann dennoch der
sicherere Fehlerfall sein. Wenn Sie nicht feststellen können, ob eine E-Mail
den Anbieter verlassen hat, ist eine doppelte E-Mail womöglich besser als eine
stillschweigend verlorene Benachrichtigung. Treffen Sie diese Abwägung bewusst.

## Was Sie nicht annehmen sollten {#what-not-to-assume}

- Nehmen Sie nicht an, dass eine Aktivität immer nur auf einem Worker läuft.
- Nehmen Sie nicht an, dass eine Wiederholung bedeutet, dass der vorherige
  externe Effekt fehlgeschlagen ist.
- Nehmen Sie nicht an, dass ein abgelehnter verspäteter Abschluss bedeutet,
  dass die Aktivität nie gelaufen ist.
- Verlagern Sie keine Seiteneffekte in Workflow-Code, um Wiederholungen zu
  vermeiden; das macht aus einem Idempotenzproblem nur einen
  Determinismusfehler.

Begrenzen Sie jeden Versuch mit einem Start-to-Close-Timeout und senden Sie bei
langen Versuchen Heartbeats, damit der Server einen verlorenen Worker früher
bemerkt; siehe [Aktivitätsoptionen in den SDKs](../polyglot/activity-options.md)
und [Heartbeats](../features/heartbeats.md).

Den vollständigen Vertrag beschreibt
[Ausführungsgarantien und Idempotenz](./execution-guarantees.md); wie der
Server wiederholt und wiederherstellt, beschreibt
[Fehler und Wiederherstellung](../failures-and-recovery.md).
