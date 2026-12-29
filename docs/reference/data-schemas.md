---
title: Data Schemas
audience: developer
status: current
source_files:
  - poggio_webapp/pipeline/extract_text.py
  - poggio_webapp/pipeline/extract_fieldwall.py
  - poggio_webapp/pipeline/extract_illustrator.py
  - poggio_webapp/pipeline/assign_markers.py
  - poggio_webapp/backend/routes/manual.py
  - poggio_webapp/pipeline/manual_extraction.py
  - poggio_webapp/pipeline/canonical.py
  - poggio_webapp/pipeline/harris_matrix.py
verified_against: ae2fc1d
---

# Data Schemas

This reference documents the Pydantic data models and dataclasses used throughout the application. All schemas validate incoming JSON and represent both user-edited data and extraction results.

```mermaid
flowchart TD
  A[ArchaeologicalDiagram] --> A1[trenchProfiles - already multi-face]
  A1 --> A2[layers identified by material or pattern]
  F[FieldWallProfile] --> F1[one wall per document]
  F1 --> F2[loci and layers, Munsell colour]
  A2 --> Ad[convert_coords adapter]
  F2 --> Ad
  Ad --> Out[interface points with surface names]
  Out --> B[build_gempy]
```

*Two schemas, one downstream form. The adapter is where they converge.*

## Archaeological Diagram Schemas

These schemas represent a multi-face trench drawing created in Adobe Illustrator or similar tools.

### ArchaeologicalDiagram

Root schema for an illustrator-based extraction or manual edit.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `metadata` | Metadata | optional | Drawing provenance, credits, transcriptions |
| `trenchProfiles` | list[TrenchProfile] | required | One or more faces extracted from the drawing |
| `legend` | list[LegendItem] | optional | Pattern-to-material key |
| `inferred_notes` | list[str] | optional | Internal AI reasoning; not user-facing |
| `rawTranscription` | str | optional | Unstructured text from initial extraction |
| `source` | Literal["extraction", "manual_editor"] | optional | Default "extraction" |
| `finds` | list[dict] | optional | Independent artifact records |

### Metadata

Provenance, attribution, and sheet-level information.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `currentFilePath` | str | optional | Working filename (may differ from uploaded name) |
| `suggestedFilename` | str | optional | Proposed output filename |
| `trenchLabel` | str | optional | Site/trench identifier |
| `scale` | Scale | optional | Metric conversion information |
| `credits` | Credits | optional | Illustrator attribution |
| `marginalia` | list[str] | optional | Handwritten notes from the original sheet |

### Scale

Metric conversion from drawing units (usually grid squares) to real meters.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `unit` | str | optional | "grid squares", "cm", "mm", or unit from drawing |
| `valuesMarked` | list[int] | required | Numeric values found on the scale bar (e.g. [0, 1, 2]) |
| `metricConversionAssumption` | str | optional | Explanation of how valuesMarked map to real meters |
| `confidence` | str | optional | AI confidence level |

### Credits

Author and date information.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `attributions` | list[Attribution] | optional | List of people involved |
| `year` | str | optional | Date drawn or transcribed |

### Attribution

A single person's role.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `name` | str | optional | Person's name |
| `role` | str | optional | "illustrator", "recorder", "field supervisor", etc. |

### TrenchProfile

A single archaeological face (vertical section).

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `face` | str | optional | Face label (e.g., "South") |
| `gridLabels` | list[str] | optional | X-axis labels transcribed from grid |
| `gridLabelXMeters` | list[float \\| None] | optional | Computed X-coordinates of grid labels |
| `layers` | list[Layer] | optional | Stratigraphic sequence top to bottom |

### Layer

A single stratigraphic unit within a face.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `layerName` | str | optional | Layer identifier or locus number |
| `inferredMaterial` | str | optional | Material description ("clay", "sand", "stone", etc.) |
| `description` | str | optional | Additional stratigraphic notes |
| `visualPattern` | str | optional | Key to `legend` (e.g., "diagonal_lines", "dots") |
| `featuresInLayer` | list[NotableFeature] | optional | Archaeological finds or disturbances |
| `topBoundary` | list[BoundaryPoint] | optional | Upper edge of this layer (left to right) |
| `bottomBoundary` | list[BoundaryPoint] | optional | Lower edge of this layer (left to right) |

### NotableFeature

An archaeological feature (pit, post hole, artifact concentration, etc.) within a layer.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `feature` | str | optional | Feature type or label |
| `description` | str | optional | Additional context |
| `shapePoints` | list[BoundaryPoint] | optional | Polygon outline (if traced) |
| `approxXMeters` | float | optional | Center X position |
| `approxYMeters` | float | optional | Center or top depth |
| `approxWidthMeters` | float | optional | Horizontal extent |
| `approxHeightMeters` | float | optional | Vertical extent |
| `confidence` | str | optional | AI confidence level |

### LegendItem

A single entry in the pattern key.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `visualPattern` | str | optional | Pattern identifier used in layers |
| `material` | str | optional | Material this pattern represents |

### BoundaryPoint (Illustrator)

A coordinate on a layer or feature boundary.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `xCoordinateMeters` | float | optional | Horizontal distance (left to right on section) |
| `yCoordinateMeters` | float | optional | Vertical distance (depth, positive downward) |
| `confidence` | str | optional | AI confidence level for this point |
| `uncertaintyCm` | float | optional | The site's ± error in centimetres; a ranged reading is a midpoint plus half the range. Never invented |

---

## Field Wall Schemas

These schemas represent a single-face field-wall drawing with loci and Munsell readings.

### FieldWallProfile

Root schema for a field-wall extraction or manual edit.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `trenchLabel` | str | optional | Trench or section identifier |
| `faceLabel` | str | optional | Face or wall direction |
| `illustrators` | list[str] | optional | People who recorded this wall |
| `date` | str | optional | Recording date |
| `northArrowPresent` | bool | optional | Whether a north arrow appeared on the drawing |
| `gridSquareCm` | float | optional | Side length of grid squares in centimeters |
| `gridTiePoints` | list[GridTiePoint] | optional | Reference grid cells for scale verification |
| `loci` | list[Locus] | optional | Stratigraphic units with color readings |
| `layers` | list[LocusLayer] | optional | Same units organized by depth order |
| `marginalia` | list[str] | optional | Handwritten notes |
| `textCandidates` | GeminiFieldWallTextCandidates | optional | Writing-review proposals (see below); excluded when Python reserialises the profile |
| `source` | Literal["extraction", "manual_editor"] | optional | Default "extraction" |
| `finds` | list[dict] | optional | Added by the human finds workflow, never by Gemini |

### Locus

A stratigraphic unit with Munsell soil color.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `locusNumber` | str | optional | Locus identifier (unique within face) |
| `munsell` | MunsellColor | optional | Soil color reading |
| `description` | str | optional | Additional stratigraphic context |
| `confidence` | str | optional | AI confidence level |

### MunsellColor

A Munsell soil color reading.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `raw` | str | optional | Original text transcribed from field notes |
| `colorName` | str | optional | Normalized color (e.g., "10YR 4/3") |

### LocusLayer

A locus positioned within the stratigraphic sequence.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `locusNumber` | str | optional | Locus identifier |
| `topBoundary` | list[BoundaryPoint] | optional | Upper edge (left to right) |
| `bottomBoundary` | list[BoundaryPoint] | optional | Lower edge (left to right) |
| `featuresInLayer` | list[FieldFeature] | optional | Archaeological features within this locus |

### FieldFeature

An archaeological feature (pit, post hole, find, etc.) within a field-wall layer.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `feature` | str | optional | Feature type or identifier |
| `description` | str | optional | Context and interpretation |
| `shapePoints` | list[BoundaryPoint] | optional | Feature boundary (if traced) |
| `approxXMeters` | float | optional | Center X position on wall |
| `approxDepthMeters` | float | optional | Center or top depth |
| `approxWidthMeters` | float | optional | Horizontal extent |
| `approxHeightMeters` | float | optional | Vertical extent |
| `confidence` | str | optional | AI confidence level |

### GridTiePoint

A reference to a grid cell for scale verification.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `rawText` | str | optional | Grid label transcribed from drawing |
| `approxXMeters` | float | optional | Computed X-coordinate of this grid cell |

### BoundaryPoint (Field Wall)

A coordinate on a field-wall layer or feature boundary.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `xMeters` | float | optional | Horizontal distance on the wall |
| `depthMeters` | float | optional | Vertical distance (positive downward) |
| `confidence` | str | optional | AI confidence level for this point |
| `uncertaintyCm` | float | optional | The site's ± error in centimetres; a ranged reading is a midpoint plus half the range. Never invented |

---

## Marker Detection Schemas

These schemas represent marker-detection results and assignments.

### MarkerAssignment

A single marker's assigned role.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `markerId` | int | required | Unique marker identifier from detection |
| `kind` | str | required | "top", "base", or "noise" |
| `locusNumber` | str | optional | Locus this marker belongs to (if kind is "top" or "base") |

| Assignment Kind | Meaning |
|---|---|
| `"top"` | Top boundary of a locus |
| `"base"` | Final boundary below the deepest locus |
| `"noise"` | Not a boundary (stone, hatch mark, stray dot) |

### MarkerAssignmentResult

The complete output of marker assignment: per-marker classifications plus the
label-reading parts of an ordinary field-wall extraction (geometry
deliberately absent).

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `trenchLabel` | str | optional | Trench identifier |
| `faceLabel` | str | optional | Face identifier |
| `illustrators` | list[str] | optional | Recorder names |
| `date` | str | optional | Recording date |
| `northArrowPresent` | bool | optional | Whether a north arrow appeared |
| `gridSquareCm` | float | optional | Grid square side length in centimetres |
| `gridTiePoints` | list[GridTiePoint] | optional | Transcribed grid labels |
| `loci` | list[Locus] | optional | Loci with Munsell readings |
| `marginalia` | list[str] | optional | Handwritten notes |
| `assignments` | list[MarkerAssignment] | required | One entry per detected marker |

---

## Canonical section document

`poggio_webapp/pipeline/canonical.py` maps both capture schemas onto one shape,
so that later steps do not need to know which medium recorded a section.
`canonicalize(doc)` returns the document and a list of warnings. It never writes
to disk.

| Key | Contents |
|-----|----------|
| `canonicalVersion` | `1` |
| `sourceSchema` | `FieldWallProfile` or `ArchaeologicalDiagram` |
| `source` | Copied from the capture document, default `"extraction"` |
| `document` | Sheet-level details: trench label, recorders, date, scale, legend and notes |
| `faces` | One entry per wall face, each with `face`, `gridRefs` and `layers` |
| `finds` | Copied through unchanged |

Each layer has a `surfaceId`, which identifies its surface in the model. A field
sheet uses `Locus <number>`; an illustrator sheet uses the layer name, or the
inferred material when there is no name. A layer with neither is named by its
position, with a warning. A Munsell reading is never used as the name.

Boundary points use `xMeters` and `depthMeters`. When a layer has no top
boundary, the bottom of the layer above is used, and the other way round.
`topBoundaryDerived` and `bottomBoundaryDerived` mark those cases.

---

## Coordinate Transformation Schemas

### Calibration (Manual Editor)

Three-click calibration used to transform pixel coordinates to section
meters. The browser sends `origin_px`, `ref_px`, `lowest_px`, and
`ref_meters`; `make_calibration` in `pipeline/manual_extraction.py` derives a
frozen `Calibration` dataclass from them:

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `origin_x`, `origin_y` | float | required | Pixel coordinates of the first click (the section origin) |
| `ux`, `uy` | float | required | Unit vector along the section's top edge, in pixel space |
| `vx`, `vy` | float | required | Perpendicular unit vector, oriented toward the lowest click (down the section) |
| `px_per_m` | float | required | Pixels per metre, from the reference distance |
| `ref_x`, `ref_y` | float | required | Pixel coordinates of the second click |

---

## Shared Field Patterns

### Field Naming Conventions

The application uses two related coordinate systems within sections:

- Illustrator diagrams use `xCoordinateMeters` and `yCoordinateMeters`
- Field-wall diagrams use `xMeters` and `depthMeters` (synonym for y)

Both represent the same conceptual space; the application converter handles both naming conventions.

### Confidence Fields

When AI extractions are involved, confidence fields may contain:

- `"high"`
- `"medium"`
- `"low"`
- `null` or empty (unknown or manual)

### Null Strings

The validator scans all fields for literal strings like `"null"`, `"None"`, or `"n/a"`. These are reported as warnings because they typically indicate data trapped in text rather than proper JSON nulls.

---

## Harris Matrix schema version 1

A persisted matrix is independent of drawing-job JSON. Unknown fields are
rejected. All timestamps are timezone-aware ISO 8601 values.

| Field | Type | Required | Notes |
|---|---|---|---|
| `schema_version` | literal `1` | yes | Current persisted and export version |
| `matrix_id` | string | yes | Exactly 12 lowercase hexadecimal characters |
| `revision` | non-negative integer | yes | Incremented by each successful save |
| `title` | string | yes | Editable matrix title |
| `site` | string | yes | May be empty |
| `trench` | string | yes | May be empty |
| `notes` | string | yes | Matrix-level notes |
| `source_job_ids` | array[string] | yes | Imported 12-hex job IDs |
| `units` | array[HarrisUnit] | yes | Imported or manual units |
| `relations` | array[HarrisRelation] | yes | Saved younger-to-older assertions |
| `correlations` | array[HarrisCorrelation] | yes | Same-unit interpretations |
| `suggestions` | array[HarrisSuggestion] | yes | Pending, accepted, and rejected proposals |
| `created_at` | datetime | yes | Preserved after creation |
| `updated_at` | datetime | yes | Advanced on save |

Object IDs use exactly 12 lowercase hexadecimal characters after their
prefix: `unit-`, `rel-`, `corr-`, or `suggestion-`. Imported unit IDs are
deterministically derived from `job_id | schema_type | face | layer_index`;
renaming an imported unit does not change its ID.

### HarrisUnit and SourceRef

| HarrisUnit field | Type | Notes |
|---|---|---|
| `id` | unit ID | Required |
| `label` | non-empty string | Editable matrix label |
| `unit_type` | enum | `deposit`, `cut`, `structure`, `interface`, `natural`, or `unknown` |
| `description` | string or null | Editable description |
| `source_refs` | array[SourceRef] | Empty for a manual unit |

| SourceRef field | Type | Notes |
|---|---|---|
| `job_id` | 12-hex string | Source job identifier |
| `schema_type` | enum | Exactly `FieldWallProfile` or `ArchaeologicalDiagram` |
| `face` | string | Empty only when no face was recorded |
| `layer_index` | non-negative integer | Zero-based source index |
| `source_label` | string or null | Original label, preserved unchanged |

Source references never contain an absolute path.

### HarrisRelation

Every relation stores `younger_id -> older_id`; the kind does not reverse the
edge.

| Field | Type | Notes |
|---|---|---|
| `id` | relation ID | Required |
| `younger_id` | unit ID | Chronologically younger endpoint |
| `older_id` | unit ID | Chronologically older endpoint |
| `kind` | enum | `above`, `cuts`, `fills`, `precedes`, or `other` |
| `evidence` | string | Human-entered or proposal reason |
| `source` | enum | `manual` or `suggestion` |
| `notes` | string or null | Optional interpretation note |

### HarrisCorrelation

| Field | Type | Notes |
|---|---|---|
| `id` | correlation ID | Stable once stored |
| `unit_ids` | array[unit ID] | At least two distinct units |
| `notes` | string or null | Optional interpretation note |

A unit may belong to at most one stored correlation group. Overlapping edit
operations merge into one normalized group. A chronological relationship
within a correlation is invalid.

### HarrisSuggestion

| Field | Type | Notes |
|---|---|---|
| `id` | suggestion ID | Deterministic proposal identifier |
| `suggestion_type` | enum | `ordering` or `correlation` |
| `status` | enum | `pending`, `accepted`, or `rejected` |
| `younger_id` | unit ID or null | Required only for ordering |
| `older_id` | unit ID or null | Required only for ordering |
| `relation_kind` | relation kind or null | Required only for ordering |
| `correlation_unit_ids` | array[unit ID] | At least two for correlation; empty for ordering |
| `reason` | string | Human-readable proposal basis |
| `source_refs` | array[SourceRef] | Provenance for the proposal |

Suggestions do not affect the graph while pending or rejected. Equal labels
may generate a correlation proposal across jobs or faces, but are never
merged automatically.

### Minimal version 1 example

```json
{
  "schema_version": 1,
  "matrix_id": "a1b2c3d4e5f6",
  "revision": 0,
  "title": "T123 Harris Matrix",
  "site": "Poggio Civitate",
  "trench": "T123",
  "notes": "",
  "source_job_ids": [],
  "units": [],
  "relations": [],
  "correlations": [],
  "suggestions": [],
  "created_at": "2026-07-28T08:00:00+00:00",
  "updated_at": "2026-07-28T08:00:00+00:00"
}
```

See [Build and review a Harris Matrix](../workflows/harris-matrix.md) for
validation codes, review rules, provenance, and export behavior.

---

## Text candidate schemas

These back [check the writing](../workflows/03-alternative-import-and-ai.md),
the optional step that reads a field sheet's written labels. They are
deliberately separate from `FieldWallProfile` itself: a candidate is a
*proposal* awaiting human review, not a recorded value. A reviewed sheet keeps
them under `FieldWallProfile.textCandidates`, so the proposal and the accepted
value stay distinguishable after the fact.

### GeminiFieldWallTextCandidates

The envelope returned for one sheet.

| Field | Type | Notes |
|---|---|---|
| `schemaVersion` | `int` | Envelope version |
| `sheetType` | literal | Fixed for field-wall sheets |
| `document` | `GeminiDocumentTextCandidates` | Sheet-level labels |
| `loci` | `list[GeminiLocusTextCandidate]` | One entry per locus read |

### GeminiDocumentTextCandidates

Sheet-level labels: `trenchLabel`, `faceLabel`, `date`, `gridSquareCm`,
`northArrowPresent`, `illustrators`, `gridTiePoints`, `marginalia`, and
`otherText`. Each scalar is a candidate object rather than a bare value.

### GeminiLocusTextCandidate

One locus as read from the sheet: `locusNumber`, `munsellRaw`, `description`.
All three are optional, because a sheet may record only some of them.

### The three candidate value types

`GeminiTextCandidate`, `GeminiNumberCandidate`, and `GeminiBooleanCandidate`
share one shape:

| Field | Type | Notes |
|---|---|---|
| `raw` | `str` | Exactly what was read off the sheet |
| `proposed` | text, number, or boolean | The parsed value, or null when unreadable |
| `confidence` | literal | How sure the read was |
| `bbox` | box or null | Where on the sheet it was found |
| `notes` | `str` or null | Why a read is uncertain |

Keeping `raw` beside `proposed` is what makes review possible: a reviewer can
see the characters on the sheet next to the interpretation of them, and correct
either. A candidate whose `proposed` is null is not a failure. It is the
extractor declining to guess.

## Validation and Conversion

After a user completes an extraction or manual edit, the data flows through:

1. JSON-Schema validation: Pydantic checks required fields and types
2. Normalization: null-like strings become real nulls and duplicated
   feature outlines are dropped
3. Custom validation: `validator.py` checks geometric plausibility
4. Coordinate conversion: Section-local coordinates become site-wide

All Pydantic models use the Python `|` union syntax (Python 3.10+) for optional field types.

---

## Under the Hood

All schemas are defined using Python `pydantic.BaseModel`. Extraction schemas (AI-generated) and manual-editor schemas coexist in the same data structures, distinguished by the `source` field.

The application converts between naming conventions and coordinate systems programmatically; documentation always uses the naming from the user's chosen workflow.
