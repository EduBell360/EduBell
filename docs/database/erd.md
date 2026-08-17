# Entity-Relationship Diagram

Generated from `packages/database/prisma/schema.prisma` (Part 2). Enum
columns show their type name rather than the full value list — see
`database-schema.md` for enum member reference.

```mermaid
erDiagram
    ACCOUNT ||--o{ ACCOUNT_MEMBER : has
    ACCOUNT ||--o{ CHILD : has
    ACCOUNT ||--o{ DOCUMENT : uploads
    ACCOUNT ||--o{ NOTIFICATION_PREFERENCE : configures
    ACCOUNT ||--o{ NOTIFICATION_JOB : receives
    ACCOUNT ||--o{ CONSENT_RECORD : grants

    SCHOOL ||--o{ CHILD : "attended by"

    CHILD ||--o{ EVENT : has

    DOCUMENT ||--o{ DOCUMENT_PROCESSING_JOB : "processed via"
    DOCUMENT ||--o{ EVENT : "source of (optional)"

    EVENT ||--o{ EVENT_CHANGE_HISTORY : "audited by"
    EVENT ||--o{ NOTIFICATION_JOB : "referenced by (optional)"

    ACCOUNT {
        uuid id PK
        string auth0_user_id UK
        string phone_number UK
        string display_name
        AccountStatus status
        timestamp deleted_at
    }
    ACCOUNT_MEMBER {
        uuid id PK
        uuid account_id FK
        string role
    }
    SCHOOL {
        uuid id PK
        string name
        string city
        string board
        json metadata
    }
    CHILD {
        uuid id PK
        uuid account_id FK
        uuid school_id FK
        string first_name
        date date_of_birth
        string grade
        ChildStatus status
        timestamp deleted_at
    }
    DOCUMENT {
        uuid id PK
        uuid account_id FK
        string content_hash
        string storage_key_quarantine
        string storage_key_processing
        string storage_key_canonical
        DocumentStatus status
        timestamp deleted_at
    }
    DOCUMENT_PROCESSING_JOB {
        uuid id PK
        uuid document_id FK
        string stage
        int attempt_count
        decimal ocr_confidence
        string ai_model
        string ai_prompt_version
    }
    EVENT {
        uuid id PK
        uuid child_id FK
        uuid source_document_id FK
        string title
        EventType event_type
        timestamp start_datetime
        decimal extraction_confidence
        ConfidenceOutcome confidence_outcome
        CreatedByType created_by
        InputSourceType input_source
        OriginType origin
        ProcessingMethodType processing_method
        EventStatus status
        timestamp deleted_at
    }
    EVENT_CHANGE_HISTORY {
        uuid id PK
        uuid event_id FK
        CreatedByType changed_by
        ChangeType change_type
        string field_name
        string old_value
        string new_value
    }
    NOTIFICATION_PREFERENCE {
        uuid id PK
        uuid account_id FK
        NotificationChannel channel
        EventType event_type
        boolean enabled
        boolean weekly_summary_opt_in
    }
    NOTIFICATION_JOB {
        uuid id PK
        uuid account_id FK
        uuid related_event_id FK
        NotificationChannel channel
        NotificationJobStatus status
        timestamp scheduled_for
    }
    CONSENT_RECORD {
        uuid id PK
        uuid account_id FK
        string consent_type
        string version
        ConsentStatus status
    }
```

`OTP_CHALLENGE`, `AUDIT_LOG`, `SYSTEM_CONFIG`, and `ANALYTICS_DAILY_SNAPSHOT`
are intentionally omitted above — none of them carry a foreign key into the
account/child/event graph (by design: OTP challenges are keyed by phone
number pre-authentication, audit/config/analytics tables are deliberately
decoupled from operational PII per spec §44/§53).
