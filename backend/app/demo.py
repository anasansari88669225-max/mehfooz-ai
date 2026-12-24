from .schemas import Analysis, DEPARTMENTS, ReportInput, Status

DEMO_INCIDENTS = (
    ("Smoke visible above a workshop", "Saddar", 24.8564, 67.0275, "fire", "critical", "under_review",
     "Multiple synthetic reports describe dense smoke and flames near an occupied workshop.",
     "Simulated reports describe active flames near occupied premises. Confirm conditions before changing priority.",
     ("active fire", "workshop", "smoke")),
    ("Exposed cable beside footpath", "North Nazimabad", 24.9362, 67.0382, "electrical", "high", "reported",
     "A damaged utility box reportedly left wiring exposed beside a busy walkway.",
     "The synthetic report describes publicly accessible wiring. Whether it is energized is unknown.",
     ("exposed wiring", "utility box", "footpath")),
    ("Standing water at junction", "Korangi", 24.8461, 67.1470, "flooding", "medium", "in_progress",
     "Standing water is reported across one lane near the junction.",
     "One lane may be affected. Depth and traffic impact have yet to be verified.",
     ("street flooding", "junction", "lane")),
    ("Damaged streetlights near park", "Defence Phase 6", 24.8048, 67.0731, "public_safety", "low", "resolved",
     "Two streetlights are reported out along a park frontage.",
     "The issue affects nighttime visibility. No immediate injuries appear in the synthetic report.",
     ("streetlight outage", "park")),
    ("Broken pavement at crossing", "Clifton", 24.8179, 67.0319, "road", "medium", "under_review",
     "Uneven asphalt is reportedly breaking up around a pedestrian crossing.",
     "The synthetic report suggests a trip hazard at a crossing. The extent is unknown.",
     ("road surface damage", "pedestrian crossing")),
    ("Wall debris beside lane", "Lyari", 24.8732, 66.9929, "public_safety", "high", "in_progress",
     "Loose masonry is reported by the edge of a narrow lane.",
     "The report describes a possible falling-debris hazard in a public passage.",
     ("falling debris", "masonry", "narrow lane")),
    ("Drain overflow near market", "Malir", 24.8896, 67.1988, "flooding", "medium", "reported",
     "A market-side drain is reported to be spilling water onto the footpath.",
     "The synthetic report describes a slip risk. Damage and water depth are unknown.",
     ("drain overflow", "market", "footpath")),
    ("Loose utility cover at stop", "Gulistan-e-Johar", 24.9231, 67.1422, "road", "medium", "under_review",
     "A loose service cover shifts when vehicles approach a neighborhood bus stop.",
     "The cover may affect users of a busy curb lane. The extent of movement is unverified.",
     ("utility cover", "bus stop", "curb lane")),
    ("Tree blocks part of walkway", "Federal B Area", 24.9234, 67.0646, "public_safety", "low", "resolved",
     "A small fallen tree partly blocks a sidewalk.",
     "The reported obstruction limits pedestrian access. No additional hazards are described.",
     ("fallen tree", "sidewalk")),
    ("Damaged footpath outside shops", "Tariq Road", 24.8769, 67.0592, "road", "medium", "reported",
     "Several broken paving slabs are reported along a commercial frontage.",
     "Uneven walking surfaces may affect pedestrians. The report does not describe immediate harm.",
     ("road surface damage", "footpath", "paving slabs")),
    ("Water collects beside crossing", "Shah Faisal Colony", 24.8831, 67.1473, "flooding", "low", "in_progress",
     "A shallow pool is reported beside a local crossing after irrigation runoff.",
     "The reported pooling is localized. No spreading or blocked lanes are described.",
     ("standing water", "pedestrian crossing")),
    ("Scorched cable on utility pole", "Kemari", 24.8253, 66.9816, "electrical", "high", "under_review",
     "A synthetic report describes a hanging cable with discoloration near a utility pole.",
     "The electrical condition is uncertain and the cable is described as accessible from the roadside.",
     ("exposed wiring", "utility pole", "roadside")),
)


def demo_incidents() -> list[tuple[ReportInput, Analysis, Status]]:
    records = []
    for title, label, lat, lng, category, severity, status, description, reason, tags in DEMO_INCIDENTS:
        report = ReportInput(
            description=description, location_label=label, latitude=lat, longitude=lng, synthetic=True,
        )
        analysis = Analysis(
            title=title, summary=description, language="english", category=category,
            severity=severity, risk_reason=reason, department=DEPARTMENTS[category],
            visual_findings=[], audio_summary="", semantic_tags=list(tags),
        )
        records.append((report, analysis, status))
    return records
