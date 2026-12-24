# Architecture

```mermaid
flowchart LR
    Citizen[Citizen portal]
    Operator[Command center]
    API[FastAPI request layer]
    Media[Multimodal analysis]
    Gemini[Google Gemini API]
    Offline[Labeled offline analysis]
    Schema[Pydantic response validation]
    Match[Recent and nearby hazard matching]
    DB[(SQLite incident and event records)]
    Intel[Daily aggregate intelligence]
    Tiles[OpenStreetMap basemap tiles]

    Citizen -->|Text, image, voice, optional coordinates| API
    API -->|Tracking ID and public timeline| Citizen
    API -->|Validated input and selected evidence| Media
    Media -->|Live mode| Gemini
    Media -->|Offline mode| Offline
    Gemini --> Schema
    Offline --> Schema
    Schema -->|Summary, severity reason, department suggestion| Match
    Match <-->|Reports and candidate matches| DB
    Operator <-->|Authenticated feed, review, status updates| API
    API <-->|Incident details and status events| DB
    DB -->|Daily aggregates| Intel
    Intel -.->|Optional aggregate-only brief| Gemini
    Intel --> API
    Tiles --> Operator
```

1. The citizen submits evidence and may add a location manually or through permission-based browser geolocation.
2. The backend validates request fields and media, applies rate limits, and selects the configured analysis provider. Gemini analyzes the provided modalities together in live mode. The backend validates the resulting structure before recording it with the incident.
3. The matcher compares timing, location, and hazard evidence. Candidates appear for human review. Each report keeps a separate tracking ID and status history.
4. The authenticated operator uses the dashboard to investigate, review potential matches, and update the simulated incident workflow. The citizen retrieves a public timeline using the tracking ID.
5. Daily counts inform the safety brief. In live mode, optional Gemini summarization uses aggregate activity. Dashboard map tiles come from OpenStreetMap.
