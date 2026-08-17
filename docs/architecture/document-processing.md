# Document Processing Architecture

> Status: placeholder — filled in with real content and Mermaid diagrams in Part 34 (pipeline stages built out across Parts 15–24).

## Sections to be completed here
- Pipeline stages (upload → validation → quarantine → scan → normalize → OCR → classify → extract → business rules → event)
- Queue topology (document.scan.requested / .completed, document.process.requested / .completed)
- Document state machine
- Failure handling & retries
- Idempotency guarantees
