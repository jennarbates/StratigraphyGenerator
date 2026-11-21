// Run with: node poggio_webapp/static/canvas/grid.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  allocatePolygonId,
  assembleEditorSessionState,
  assembleFieldWallPolygonMetadata,
  assembleFinalizeState,
  cancelCurrentPolygon,
  debounce,
  defaultDocumentMetadata,
  deleteClosedPolygon,
  edgeMidpoint,
  fieldWallMetadataFormValues,
  hasSelfIntersection,
  isShapeClosed,
  metersToPixels,
  nearestGridPoint,
  pixelsToMeters,
  reconstructEditorState,
  selectFace,
  serializePolygons,
  undoCurrentPolygonVertex,
  validateBearingDeg,
  validateEditorStateForFinalize,
} from "./grid.mjs";

const pixelsPerMeter = 200;

function test(name, callback) {
  callback();
  console.log(`✓ ${name}`);
}

test("metre values survive a metre-to-pixel-to-metre round trip", () => {
  for (const meters of [0, 0.25, 1, 2.875, -0.5]) {
    const pixels = metersToPixels(meters, pixelsPerMeter);
    const roundTripMeters = pixelsToMeters(pixels, pixelsPerMeter);
    assert.ok(
      Math.abs(roundTripMeters - meters) < Number.EPSILON,
      `${meters}m should survive a metre/pixel round trip`,
    );
  }
});

const spacing = 50;

test("a point exactly on grid lines remains unchanged", () => {
  assert.deepEqual(
    nearestGridPoint(100, 150, spacing),
    { x: 100, y: 150 },
  );
});

test("each coordinate snaps independently to its nearest grid line", () => {
  assert.deepEqual(
    nearestGridPoint(124, 176, spacing),
    { x: 100, y: 200 },
  );
});

test("a halfway point snaps to the higher grid line", () => {
  assert.deepEqual(
    nearestGridPoint(125, 175, spacing),
    { x: 150, y: 200 },
  );
});

test("a negative halfway point also snaps to the higher grid line", () => {
  assert.deepEqual(
    nearestGridPoint(-25, -75, spacing),
    { x: 0, y: -50 },
  );
});

test("non-positive grid spacing is rejected", () => {
  assert.throws(
    () => nearestGridPoint(10, 20, 0),
    RangeError,
  );
});

test("a bow-tie polygon is self-intersecting", () => {
  assert.equal(
    hasSelfIntersection([
      { x: 0, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
      { x: 4, y: 0 },
    ]),
    true,
  );
});

test("a square polygon is not self-intersecting", () => {
  assert.equal(
    hasSelfIntersection([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
    ]),
    false,
  );
});

test("a shape is closed only when its path ends at its first point", () => {
  const openPath = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 4 },
    { x: 0, y: 4 },
  ];
  const closedPath = [...openPath, openPath[0]];

  assert.equal(isShapeClosed(openPath), false);
  assert.equal(isShapeClosed(closedPath), true);
});

test("an edge midpoint is halfway between both endpoints", () => {
  assert.deepEqual(
    edgeMidpoint({ x: 2, y: 6 }, { x: 8, y: 14 }),
    { x: 5, y: 10 },
  );
});

const polygonGeometry = [
  {
    id: 1,
    vertices: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
    ],
  },
  {
    id: 2,
    vertices: [
      { x: 50, y: 50 },
      { x: 150, y: 50 },
      { x: 100, y: 100 },
    ],
  },
  {
    id: 3,
    vertices: [],
  },
];

test("serialization includes every polygon with metadata", () => {
  const serialized = serializePolygons(
    polygonGeometry,
    {
      1: { material: "Soil", note: "Upper layer" },
      2: { material: "Stone", note: "" },
    },
    "ArchaeologicalDiagram",
  );

  assert.deepEqual(
    serialized.map(({ polygonId }) => polygonId),
    [1, 2],
  );
  assert.doesNotThrow(() => JSON.stringify(serialized));
});

test("serialization shapes Archaeological and FieldWall metadata correctly", () => {
  const archaeological = serializePolygons(
    [polygonGeometry[0]],
    { 1: { material: "Tile", note: "Burnt" } },
    "ArchaeologicalDiagram",
  );
  const fieldWall = serializePolygons(
    [polygonGeometry[0]],
    { 1: { locus: "1042", munsell: "10YR 5/3", note: "Compact" } },
    "FieldWallProfile",
  );

  assert.deepEqual(archaeological, [{
    polygonId: 1,
    geometry: polygonGeometry[0].vertices,
    material: "Tile",
    note: "Burnt",
  }]);
  assert.deepEqual(fieldWall, [{
    polygonId: 1,
    geometry: polygonGeometry[0].vertices,
    locus: "1042",
    munsell: "10YR 5/3",
    note: "Compact",
  }]);
});

function createFieldWallEditorState(metadata) {
  return {
    activeFaceIndex: 0,
    faces: [{
      name: "Southern wall",
      gridRegistration: {},
      polygons: [{
        id: 1,
        color: "#b23a48",
        vertices: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
        ],
        closed: true,
      }],
      polygonMetadata: { 1: metadata },
      nextPolygonId: 2,
      currentPolygonId: null,
      selectedVertex: null,
    }],
  };
}

test("raw Munsell notation is trimmed and preserved exactly through assembly", () => {
  const metadata = assembleFieldWallPolygonMetadata({
    locus: " 1042 ",
    munsell: "  10YR 5/3  ",
    description: " Compact ",
  });
  const assembled = assembleFinalizeState(
    createFieldWallEditorState(metadata),
    "FieldWallProfile",
  );

  assert.deepEqual(metadata, {
    locus: "1042",
    munsell: "10YR 5/3",
    description: "Compact",
  });
  assert.equal(assembled.loci[0].munsell.raw, "10YR 5/3");
  assert.equal(assembled.loci[0].munsell.colorName, null);
  assert.equal(assembled.loci[0].description, "Compact");
});

test("textual Munsell hue values are accepted without validation", () => {
  const metadata = assembleFieldWallPolygonMetadata({
    locus: "1042",
    munsell: "10YR 5/3",
    description: "",
  });

  assert.equal(metadata.munsell, "10YR 5/3");
});

test("saved field-wall polygon metadata reconstructs correctly", () => {
  const originalState = createFieldWallEditorState({
    locus: "1042",
    munsell: "10YR 5/3",
    note: "Compact",
  });
  const savedState = assembleEditorSessionState(
    originalState,
    "FieldWallProfile",
  );
  const reconstructed = reconstructEditorState(
    JSON.parse(JSON.stringify(savedState)),
  );

  assert.deepEqual(
    reconstructed.faces[0].polygonMetadata[1],
    originalState.faces[0].polygonMetadata[1],
  );
});

test("editing restored metadata displays the same raw Munsell notation", () => {
  const originalState = createFieldWallEditorState({
    locus: "1042",
    munsell: "10YR 5/3",
    note: "Compact",
  });
  const savedState = assembleEditorSessionState(
    originalState,
    "FieldWallProfile",
  );
  const reconstructed = reconstructEditorState(savedState);
  const formValues = fieldWallMetadataFormValues(
    reconstructed.faces[0].polygonMetadata[1],
  );

  assert.equal(formValues.munsell, "10YR 5/3");
});

test("legacy metadata without Munsell restores to an empty field", () => {
  assert.doesNotThrow(() => fieldWallMetadataFormValues({
    locus: "1042",
    note: "Legacy record",
  }));
  assert.equal(
    fieldWallMetadataFormValues({
      locus: "1042",
      note: "Legacy record",
    }).munsell,
    "",
  );
});

test("a legacy note restores into the description field", () => {
  const formValues = fieldWallMetadataFormValues({
    locus: "1042",
    munsell: "10YR 5/3",
    note: "Legacy record",
  });

  assert.equal(formValues.description, "Legacy record");
});

const chunkThreeArchaeologicalFixture = {
  metadata: {
    currentFilePath: "manual-editor",
    suggestedFilename: "trench_104_2026",
    trenchLabel: "T104",
    scale: {
      unit: "m",
      valuesMarked: [0, 1],
      metricConversionAssumption: null,
      confidence: "certain",
    },
    credits: {
      attributions: [
        {
          name: "A. Recorder",
          role: "illustrator",
        },
      ],
      year: "2026",
    },
    marginalia: [],
  },
  trenchProfiles: [
    {
      face: "south",
      gridLabels: ["A"],
      gridLabelXMeters: [0.0],
      layers: [
        {
          layerName: "Layer 1",
          inferredMaterial: "soil",
          description: "Brown soil",
          visualPattern: "dots",
          featuresInLayer: [],
          topBoundary: [
            {
              xCoordinateMeters: 0.0,
              yCoordinateMeters: 0.0,
              confidence: "human-traced",
              uncertaintyCm: null,
            },
          ],
          bottomBoundary: [
            {
              xCoordinateMeters: 0.0,
              yCoordinateMeters: 0.4,
              confidence: "human-traced",
              uncertaintyCm: null,
            },
          ],
        },
      ],
    },
  ],
  legend: [
    {
      visualPattern: "dots",
      material: "soil",
    },
  ],
  inferred_notes: [],
  rawTranscription: "Manual editor example",
};

const fixtureEditorState = {
  activeFaceIndex: 0,
  faces: [
    {
      name: "south",
      gridLabels: ["A"],
      gridLabelXMeters: [0.0],
      gridRegistration: {
        originX: 123.5,
        originY: 456.25,
        surfaceZ: 287.8,
        bearing_deg: 90,
      },
      polygons: [
        {
          id: 1,
          closed: true,
          vertices: [{ x: 0, y: 80 }],
        },
      ],
      polygonMetadata: {
        1: {
          layerName: "Layer 1",
          inferredMaterial: "soil",
          description: "Brown soil",
          visualPattern: "dots",
          featuresInLayer: [],
          topBoundary: [
            {
              x: 0,
              y: 0,
              confidence: "human-traced",
            },
          ],
        },
      },
    },
  ],
};

const fixtureDocumentMetadata = {
  metadata: chunkThreeArchaeologicalFixture.metadata,
  legend: chunkThreeArchaeologicalFixture.legend,
  inferred_notes: chunkThreeArchaeologicalFixture.inferred_notes,
  rawTranscription: chunkThreeArchaeologicalFixture.rawTranscription,
};

const archaeologicalDrawingMetadata = {
  trenchLabel: "T104",
  recorders: ["A. Recorder"],
  date: "2026",
  generalNote: "Profile redrawn after cleaning.",
};

const fieldWallDrawingMetadata = {
  trenchLabel: "T104",
  faceLabel: "Southern baulk",
  recorders: ["A. Recorder", "B. Illustrator"],
  date: "2026-07-24",
  northArrowPresent: false,
  generalNote: "Wall profile recorded after rain.",
};

test("document metadata is included in resumable saved state", () => {
  const savedState = assembleEditorSessionState(
    fixtureEditorState,
    "ArchaeologicalDiagram",
    archaeologicalDrawingMetadata,
  );

  assert.deepEqual(
    savedState.resumeState.documentMetadata,
    archaeologicalDrawingMetadata,
  );
  assert.deepEqual(savedState.documentMetadata, archaeologicalDrawingMetadata);
});

test("document metadata survives JSON serialization and reconstruction", () => {
  const savedState = assembleEditorSessionState(
    createFieldWallEditorState({
      locus: "1042",
      munsell: "10YR 5/3",
      note: "Compact",
    }),
    "FieldWallProfile",
    fieldWallDrawingMetadata,
  );
  const reconstructed = reconstructEditorState(
    JSON.parse(JSON.stringify(savedState)),
  );

  assert.deepEqual(
    reconstructed.documentMetadata,
    fieldWallDrawingMetadata,
  );
});

test("archaeological drawing metadata maps into ArchaeologicalDiagram.metadata", () => {
  const assembled = assembleFinalizeState(
    fixtureEditorState,
    "ArchaeologicalDiagram",
    archaeologicalDrawingMetadata,
  );

  assert.deepEqual(assembled.metadata, {
    currentFilePath: "manual-editor",
    suggestedFilename: null,
    trenchLabel: "T104",
    scale: null,
    credits: {
      attributions: [{
        name: "A. Recorder",
        role: "illustrator",
      }],
      year: "2026",
    },
    marginalia: ["Profile redrawn after cleaning."],
  });
});

test("field-wall drawing metadata maps into FieldWallProfile top-level fields", () => {
  const assembled = assembleFinalizeState(
    createFieldWallEditorState({
      locus: "1042",
      munsell: "10YR 5/3",
      note: "Compact",
    }),
    "FieldWallProfile",
    fieldWallDrawingMetadata,
  );

  assert.equal(assembled.trenchLabel, "T104");
  assert.equal(assembled.faceLabel, "Southern baulk");
  assert.deepEqual(
    assembled.illustrators,
    ["A. Recorder", "B. Illustrator"],
  );
  assert.equal(assembled.date, "2026-07-24");
  assert.equal(assembled.northArrowPresent, false);
  assert.deepEqual(
    assembled.marginalia,
    ["Wall profile recorded after rain."],
  );
});

test("a legacy state without documentMetadata loads with defaults", () => {
  const reconstructed = reconstructEditorState({
    schemaType: "FieldWallProfile",
    resumeState: {
      activeFaceIndex: 0,
      faces: createFieldWallEditorState({}).faces,
    },
  });

  assert.deepEqual(
    reconstructed.documentMetadata,
    defaultDocumentMetadata("FieldWallProfile"),
  );
});

test("existing saved-state fixtures still load without document metadata", () => {
  const reconstructed = reconstructEditorState({
    schemaType: "ArchaeologicalDiagram",
    editorState: fixtureEditorState,
  });

  assert.deepEqual(reconstructed.faces, fixtureEditorState.faces);
  assert.deepEqual(
    reconstructed.documentMetadata,
    defaultDocumentMetadata("ArchaeologicalDiagram"),
  );
});

test("field-wall gridSquareCm defaults to 25 when not explicitly supplied", () => {
  const assembled = assembleFinalizeState(
    createFieldWallEditorState({}),
    "FieldWallProfile",
    fieldWallDrawingMetadata,
  );

  assert.equal(assembled.gridSquareCm, 25);
});

test("full editor state assembles to the exact Chunk 3 finalize fixture", () => {
  const assembled = assembleEditorSessionState(
    fixtureEditorState,
    "ArchaeologicalDiagram",
    fixtureDocumentMetadata,
  );

  assert.deepEqual(
    assembled.finalizeState,
    chunkThreeArchaeologicalFixture,
  );
  assert.deepEqual(assembled.gridConfig, {
    faces: {
      south: {
        originX: 123.5,
        originY: 456.25,
        surfaceZ: 287.8,
        bearing_deg: 90,
      },
    },
  });
});

test("multi-face assembly includes each face and each registered polygon once", () => {
  const multiFaceState = {
    activeFaceIndex: 0,
    faces: [
      fixtureEditorState.faces[0],
      {
        name: "east",
        gridRegistration: {
          originX: 125,
          originY: 458,
          surfaceZ: 288,
          bearing_deg: 180,
        },
        polygons: [
          {
            id: 1,
            closed: true,
            vertices: [{ x: 100, y: 50 }],
          },
        ],
        polygonMetadata: {
          1: {
            layerName: "Layer 2",
            material: "clay",
            note: "East face",
          },
        },
      },
    ],
  };

  const assembled = assembleFinalizeState(
    multiFaceState,
    "ArchaeologicalDiagram",
    fixtureDocumentMetadata,
  );

  assert.deepEqual(
    assembled.trenchProfiles.map(({ face }) => face),
    ["south", "east"],
  );
  assert.deepEqual(
    assembled.trenchProfiles.map(({ layers }) => layers.length),
    [1, 1],
  );
  assert.deepEqual(
    assembled.trenchProfiles[1].layers[0].bottomBoundary,
    [{
      xCoordinateMeters: 0.5,
      yCoordinateMeters: 0.25,
      confidence: "human-traced",
      uncertaintyCm: null,
    }],
  );
});

test("bearing validation rejects values outside 0 through 360", () => {
  assert.equal(validateBearingDeg(0), 0);
  assert.equal(validateBearingDeg(360), 360);
  assert.throws(() => validateBearingDeg(-0.1), RangeError);
  assert.throws(() => validateBearingDeg(360.1), RangeError);
});

function createValidFinalizeFace(name, polygonMetadata) {
  return {
    name,
    gridRegistration: {
      originX: "123.5",
      originY: "456.25",
      surfaceZ: "287.8",
      bearing_deg: "90",
    },
    polygons: [
      {
        id: 3,
        closed: true,
        vertices: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 0, y: 100 },
        ],
      },
      {
        id: 4,
        closed: false,
        vertices: [],
      },
    ],
    polygonMetadata: {
      3: polygonMetadata,
    },
    currentPolygonId: 4,
  };
}

function createValidArchaeologicalFinalizeState() {
  return {
    activeFaceIndex: 0,
    faces: [createValidFinalizeFace(
      "South",
      { layerName: "Layer 1", material: "Soil", description: "Upper layer" },
    )],
  };
}

function createValidFieldWallFinalizeState() {
  return {
    activeFaceIndex: 0,
    faces: [createValidFinalizeFace(
      "Wall",
      { locus: "1042", munsell: "10YR 5/3", note: "Compact" },
    )],
  };
}

function assertCannotFinalize(editorState, schemaType, messagePattern) {
  const validation = validateEditorStateForFinalize(editorState, schemaType);

  assert.equal(validation.canFinalize, false);
  assert.match(validation.message, messagePattern);
}

test("finalization rejects an editor state with no faces", () => {
  assertCannotFinalize(
    { activeFaceIndex: -1, faces: [] },
    "ArchaeologicalDiagram",
    /at least one face/i,
  );
});

test("finalization rejects a face with no completed polygons", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  editorState.faces[0].polygons = [];
  editorState.faces[0].polygonMetadata = {};

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South".*completed polygon/i,
  );
});

test("finalization rejects duplicate face names", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  const duplicateFace = structuredClone(editorState.faces[0]);
  duplicateFace.name = "south";
  editorState.faces.push(duplicateFace);

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /duplicate face name.*south/i,
  );
});

test("finalization rejects a FieldWallProfile with more than one face", () => {
  const editorState = createValidFieldWallFinalizeState();
  const secondFace = structuredClone(editorState.faces[0]);
  secondFace.name = "Wall return";
  editorState.faces.push(secondFace);

  assertCannotFinalize(
    editorState,
    "FieldWallProfile",
    /FieldWallProfile.*one face/i,
  );
});

test("finalization rejects an open polygon", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  editorState.faces[0].polygons[0].closed = false;

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South" polygon 3.*open/i,
  );
});

test("finalization rejects a polygon with fewer than three distinct vertices", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  editorState.faces[0].polygons[0].vertices = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 0 },
  ];

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South" polygon 3.*three distinct vertices/i,
  );
});

test("finalization rejects a self-intersecting polygon", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  editorState.faces[0].polygons[0].vertices = [
    { x: 0, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
    { x: 100, y: 0 },
  ];

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South" polygon 3 self-intersects/i,
  );
});

test("finalization rejects a closed polygon without metadata", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  delete editorState.faces[0].polygonMetadata[3];

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South" polygon 3 needs metadata/i,
  );
});

test("finalization rejects an archaeological polygon without material", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  editorState.faces[0].polygonMetadata[3] = {
    layerName: "Layer 1",
    description: "Unlabelled layer",
  };

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South" polygon 3 needs a material/i,
  );
});

test("finalization rejects an archaeological polygon without a layer label", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  editorState.faces[0].polygonMetadata[3] = { material: "Soil" };

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South" polygon 3 needs a layer label/i,
  );
});

test("finalization rejects a field-wall polygon without locus", () => {
  const editorState = createValidFieldWallFinalizeState();
  editorState.faces[0].polygonMetadata[3].locus = " ";

  assertCannotFinalize(
    editorState,
    "FieldWallProfile",
    /Face "Wall" polygon 3 needs a locus/i,
  );
});

test("finalization rejects a field-wall polygon without Munsell notation", () => {
  const editorState = createValidFieldWallFinalizeState();
  delete editorState.faces[0].polygonMetadata[3].munsell;

  assertCannotFinalize(
    editorState,
    "FieldWallProfile",
    /Face "Wall" polygon 3 needs Munsell notation/i,
  );
});

test("finalization rejects incomplete grid registration", () => {
  const editorState = createValidArchaeologicalFinalizeState();
  editorState.faces[0].gridRegistration.surfaceZ = "";

  assertCannotFinalize(
    editorState,
    "ArchaeologicalDiagram",
    /Face "South" has incomplete grid registration/i,
  );
});

test("finalization rejects bearings below 0 or above 360", () => {
  for (const bearing of [-0.1, 360.1]) {
    const editorState = createValidArchaeologicalFinalizeState();
    editorState.faces[0].gridRegistration.bearing_deg = bearing;

    assertCannotFinalize(
      editorState,
      "ArchaeologicalDiagram",
      /Face "South".*Bearing must be a number from 0 through 360/i,
    );
  }
});

test("finalization accepts a valid ArchaeologicalDiagram editor state", () => {
  assert.deepEqual(
    validateEditorStateForFinalize(
      createValidArchaeologicalFinalizeState(),
      "ArchaeologicalDiagram",
    ),
    {
      canFinalize: true,
      message: "All structural checks pass; ready to finalize.",
    },
  );
});

test("finalization accepts a valid FieldWallProfile editor state", () => {
  assert.deepEqual(
    validateEditorStateForFinalize(
      createValidFieldWallFinalizeState(),
      "FieldWallProfile",
    ),
    {
      canFinalize: true,
      message: "All structural checks pass; ready to finalize.",
    },
  );
});

test("switching faces and back preserves polygons without duplication", () => {
  const editorState = {
    activeFaceIndex: 0,
    faces: [
      { name: "south", polygons: [{ id: 1 }] },
      { name: "east", polygons: [{ id: 1 }, { id: 2 }] },
    ],
  };
  const southBeforeSwitch = structuredClone(editorState.faces[0].polygons);
  const eastBeforeSwitch = structuredClone(editorState.faces[1].polygons);

  assert.equal(selectFace(editorState, 1).name, "east");
  assert.equal(selectFace(editorState, 0).name, "south");
  assert.deepEqual(editorState.faces[0].polygons, southBeforeSwitch);
  assert.deepEqual(editorState.faces[1].polygons, eastBeforeSwitch);
});

function createDrawingCorrectionFace() {
  const polygons = [
    {
      id: 1,
      closed: true,
      vertices: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
    },
    {
      id: 2,
      closed: true,
      vertices: [
        { x: 200, y: 200 },
        { x: 300, y: 200 },
        { x: 300, y: 300 },
      ],
    },
    {
      id: 3,
      closed: false,
      vertices: [
        { x: 25, y: 25 },
        { x: 50, y: 50 },
        { x: 75, y: 75 },
      ],
    },
  ];

  return {
    polygons,
    polygonMetadata: {
      1: { material: "Soil", note: "First" },
      2: { material: "Stone", note: "Second" },
    },
    nextPolygonId: 4,
    currentPolygon: polygons[2],
    selectedVertex: { polygonId: 3, vertexIndex: 2 },
  };
}

test("undo removes only the last vertex from the current open polygon", () => {
  const face = createDrawingCorrectionFace();
  const closedPolygonsBefore = structuredClone(face.polygons.slice(0, 2));

  assert.equal(undoCurrentPolygonVertex(face), true);
  assert.deepEqual(face.currentPolygon.vertices, [
    { x: 25, y: 25 },
    { x: 50, y: 50 },
  ]);
  assert.deepEqual(face.polygons.slice(0, 2), closedPolygonsBefore);
});

test("undo on an empty polygon is a no-op", () => {
  const face = createDrawingCorrectionFace();
  face.currentPolygon.vertices = [];
  const beforeUndo = structuredClone(face);

  assert.equal(undoCurrentPolygonVertex(face), false);
  assert.deepEqual(face, beforeUndo);
});

test("cancel removes only the current open polygon", () => {
  const face = createDrawingCorrectionFace();

  assert.equal(cancelCurrentPolygon(face), true);
  assert.deepEqual(face.polygons.map(({ id }) => id), [1, 2]);
  assert.equal(face.currentPolygon, null);
});

test("cancel preserves previously closed polygons", () => {
  const face = createDrawingCorrectionFace();
  const closedPolygonsBefore = structuredClone(face.polygons.slice(0, 2));
  const metadataBefore = structuredClone(face.polygonMetadata);

  cancelCurrentPolygon(face);

  assert.deepEqual(face.polygons, closedPolygonsBefore);
  assert.deepEqual(face.polygonMetadata, metadataBefore);
});

test("deleting a closed polygon removes its metadata", () => {
  const face = createDrawingCorrectionFace();

  assert.equal(deleteClosedPolygon(face, 1), true);
  assert.equal(face.polygons.some(({ id }) => id === 1), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(face.polygonMetadata, 1),
    false,
  );
});

test("deleting a polygon preserves all other polygons", () => {
  const face = createDrawingCorrectionFace();
  const preservedPolygons = structuredClone(face.polygons.slice(1));

  deleteClosedPolygon(face, 1);

  assert.deepEqual(face.polygons, preservedPolygons);
  assert.deepEqual(face.polygonMetadata[2], {
    material: "Stone",
    note: "Second",
  });
});

test("a deleted polygon id is not reused", () => {
  const face = createDrawingCorrectionFace();

  deleteClosedPolygon(face, 2);
  const nextPolygonId = allocatePolygonId(face);

  assert.equal(nextPolygonId, 4);
  assert.notEqual(nextPolygonId, 2);
});

function createFakeTimers() {
  let nextTimerId = 1;
  const pendingTimers = new Map();
  const timers = {
    setTimeout(callback, delay) {
      const timerId = nextTimerId;
      nextTimerId += 1;
      pendingTimers.set(timerId, { callback, delay });
      return timerId;
    },
    clearTimeout(timerId) {
      pendingTimers.delete(timerId);
    },
  };

  return { pendingTimers, timers };
}

test("flush runs a pending callback immediately", () => {
  const { pendingTimers, timers } = createFakeTimers();
  const calls = [];
  const debounced = debounce((value) => calls.push(value), 2000, timers);

  debounced("pending");
  assert.deepEqual(calls, []);

  debounced.flush();

  assert.deepEqual(calls, ["pending"]);
  assert.equal(pendingTimers.size, 0);
});

test("flush uses the most recent arguments", () => {
  const { timers } = createFakeTimers();
  const calls = [];
  const debounced = debounce((...args) => calls.push(args), 2000, timers);

  debounced("first", 1);
  debounced("latest", 2);
  debounced.flush();

  assert.deepEqual(calls, [["latest", 2]]);
});

test("flush preserves callback this context", () => {
  const { timers } = createFakeTimers();
  const supersededContext = { name: "previous editor" };
  const callbackContext = { name: "editor" };
  let receivedContext;
  const debounced = debounce(function save() {
    receivedContext = this;
  }, 2000, timers);

  debounced.call(supersededContext);
  debounced.call(callbackContext);
  debounced.flush();

  assert.equal(receivedContext, callbackContext);
});

test("flush runs the pending callback at most once", () => {
  const { pendingTimers, timers } = createFakeTimers();
  let callCount = 0;
  const debounced = debounce(() => {
    callCount += 1;
  }, 2000, timers);

  debounced();
  const [{ callback: scheduledCallback }] = pendingTimers.values();
  debounced.flush();
  scheduledCallback();
  debounced.flush();

  assert.equal(callCount, 1);
});

test("flush with no pending callback does nothing", () => {
  const { pendingTimers, timers } = createFakeTimers();
  let callCount = 0;
  const debounced = debounce(() => {
    callCount += 1;
  }, 2000, timers);

  debounced.flush();

  assert.equal(callCount, 0);
  assert.equal(pendingTimers.size, 0);
});

test("cancel removes a pending callback", () => {
  const { pendingTimers, timers } = createFakeTimers();
  const debounced = debounce(() => {}, 2000, timers);

  debounced();
  assert.equal(pendingTimers.size, 1);

  debounced.cancel();

  assert.equal(pendingTimers.size, 0);
});

test("a canceled callback never runs", () => {
  const { pendingTimers, timers } = createFakeTimers();
  let callCount = 0;
  const debounced = debounce(() => {
    callCount += 1;
  }, 2000, timers);

  debounced();
  const [{ callback: scheduledCallback }] = pendingTimers.values();
  debounced.cancel();
  scheduledCallback();
  debounced.flush();

  assert.equal(callCount, 0);
});

test("rapid debounced saves run once with the latest state", () => {
  let nextTimerId = 1;
  const pendingTimers = new Map();
  const timers = {
    setTimeout(callback, delay) {
      const timerId = nextTimerId;
      nextTimerId += 1;
      pendingTimers.set(timerId, { callback, delay });
      return timerId;
    },
    clearTimeout(timerId) {
      pendingTimers.delete(timerId);
    },
  };
  const savedStates = [];
  const scheduleSave = debounce(
    (state) => savedStates.push(structuredClone(state)),
    2000,
    timers,
  );

  scheduleSave({ revision: 1, polygons: [{ id: 1 }] });
  scheduleSave({ revision: 2, polygons: [{ id: 1 }, { id: 2 }] });
  scheduleSave({ revision: 3, polygons: [{ id: 3 }] });

  assert.equal(pendingTimers.size, 1);
  const [{ callback, delay }] = pendingTimers.values();
  assert.equal(delay, 2000);
  callback();
  assert.deepEqual(savedStates, [
    { revision: 3, polygons: [{ id: 3 }] },
  ]);
});

test("saved state reconstructs polygons, metadata, and registration exactly", () => {
  const originalState = {
    activeFaceIndex: 1,
    faces: [
      {
        name: "south",
        gridRegistration: {
          originX: "123.5",
          originY: "456.25",
          surfaceZ: "287.8",
          bearing_deg: "90",
        },
        polygons: [
          {
            id: 1,
            color: "#b23a48",
            vertices: [
              { x: 0, y: 0 },
              { x: 100, y: 0 },
              { x: 100, y: 50 },
            ],
            closed: true,
          },
          {
            id: 2,
            color: "#1f6f8b",
            vertices: [{ x: 25, y: 75 }],
            closed: false,
          },
        ],
        polygonMetadata: {
          1: { material: "Soil", note: "Upper layer" },
        },
        nextPolygonId: 3,
        currentPolygonId: 2,
        selectedVertex: { polygonId: 2, vertexIndex: 0 },
      },
      {
        name: "east",
        gridRegistration: {
          originX: "125",
          originY: "458",
          surfaceZ: "288",
          bearing_deg: "180",
        },
        polygons: [
          {
            id: 1,
            color: "#b23a48",
            vertices: [
              { x: 50, y: 50 },
              { x: 150, y: 50 },
              { x: 100, y: 100 },
            ],
            closed: true,
          },
        ],
        polygonMetadata: {
          1: { material: "Clay", note: "East face" },
        },
        nextPolygonId: 2,
        currentPolygonId: null,
        selectedVertex: null,
      },
    ],
  };
  const savedState = assembleEditorSessionState(
    originalState,
    "ArchaeologicalDiagram",
  );
  const backendRoundTrip = JSON.parse(JSON.stringify(savedState));
  const reconstructed = reconstructEditorState(backendRoundTrip);

  assert.equal(reconstructed.activeFaceIndex, originalState.activeFaceIndex);
  assert.deepEqual(
    reconstructed.faces.map(({ polygons }) => polygons),
    originalState.faces.map(({ polygons }) => polygons),
  );
  assert.deepEqual(
    reconstructed.faces.map(({ polygonMetadata }) => polygonMetadata),
    originalState.faces.map(({ polygonMetadata }) => polygonMetadata),
  );
  assert.deepEqual(
    reconstructed.faces.map(({ gridRegistration }) => gridRegistration),
    originalState.faces.map(({ gridRegistration }) => gridRegistration),
  );
});

test("assembled fixture validates through finalize_editor_session", () => {
  const assembled = assembleEditorSessionState(
    fixtureEditorState,
    "ArchaeologicalDiagram",
    fixtureDocumentMetadata,
  );
  const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
  const virtualEnvironmentPython = join(repoRoot, ".venv", "bin", "python");
  const python = existsSync(virtualEnvironmentPython)
    ? virtualEnvironmentPython
    : "python3";
  const script = `
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / "poggio_webapp"))
from pipeline import editor

state = json.load(sys.stdin)
with tempfile.TemporaryDirectory() as jobs_directory:
    editor.JOBS_DIR = Path(jobs_directory)
    job_id = editor.create_editor_session("ArchaeologicalDiagram")
    editor.save_editor_state(job_id, state)
    result = editor.finalize_editor_session(job_id)
    assert result.model_dump(exclude={"source"}) == {**state, "finds": []}
    print(f"validated {type(result).__name__}, source={result.source}")
`;
  const result = spawnSync(python, ["-c", script], {
    cwd: repoRoot,
    input: JSON.stringify(assembled.finalizeState),
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /validated ArchaeologicalDiagram, source=manual_editor/,
  );
});

test("dialog metadata reaches the finalize layer with label, pattern, and description", () => {
  const editorState = {
    activeFaceIndex: 0,
    faces: [{
      name: "south",
      gridRegistration: {},
      polygons: [{
        id: 1,
        closed: true,
        vertices: [
          { x: 0, y: 0 },
          { x: 600, y: 0 },
          { x: 600, y: 100 },
          { x: 0, y: 100 },
        ],
      }],
      polygonMetadata: {
        1: {
          layerName: "Locus 6",
          material: "Clay",
          visualPattern: "stipple",
          description: "Compact clay",
        },
      },
    }],
  };

  const assembled = assembleFinalizeState(editorState, "ArchaeologicalDiagram");
  const layer = assembled.trenchProfiles[0].layers[0];

  assert.equal(layer.layerName, "Locus 6");
  assert.equal(layer.inferredMaterial, "Clay");
  assert.equal(layer.visualPattern, "stipple");
  assert.equal(layer.description, "Compact clay");
});

function canonicalizeFinalizeState(finalizeState) {
  const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
  const virtualEnvironmentPython = join(repoRoot, ".venv", "bin", "python");
  const python = existsSync(virtualEnvironmentPython)
    ? virtualEnvironmentPython
    : "python3";
  const script = `
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / "poggio_webapp"))
from pipeline.canonical import canonicalize

canonical, warnings = canonicalize(json.load(sys.stdin))
print(json.dumps({"canonical": canonical, "warnings": warnings}))
`;
  const result = spawnSync(python, ["-c", script], {
    cwd: repoRoot,
    input: JSON.stringify(finalizeState),
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function createTwoLocusFieldWallState(metadataByPolygonId) {
  return {
    activeFaceIndex: 0,
    faces: [{
      name: "Southern wall",
      gridRegistration: {},
      polygons: [
        {
          id: 1,
          closed: true,
          vertices: [
            { x: 0, y: 0 },
            { x: 600, y: 0 },
            { x: 600, y: 100 },
            { x: 0, y: 100 },
          ],
        },
        {
          id: 2,
          closed: true,
          vertices: [
            { x: 0, y: 100 },
            { x: 600, y: 100 },
            { x: 600, y: 200 },
            { x: 0, y: 200 },
          ],
        },
      ],
      polygonMetadata: metadataByPolygonId,
      nextPolygonId: 3,
      currentPolygonId: null,
      selectedVertex: null,
    }],
  };
}

test("the dialog-shaped field-wall output canonicalizes with derived tops", () => {
  // E3: the dialog stores no boundaries, so serialized tops are null and the
  // canonicalizer materializes them from the polygon above, saying so.
  const finalizeState = assembleFinalizeState(
    createTwoLocusFieldWallState({
      1: { locus: "1", munsell: "10YR 5/3", description: "Ploughsoil" },
      2: { locus: "2", munsell: "7.5YR 4/4", description: "Compact fill" },
    }),
    "FieldWallProfile",
  );
  const { canonical, warnings } = canonicalizeFinalizeState(finalizeState);
  const layers = canonical.faces[0].layers;

  assert.deepEqual(layers[0].topBoundary, []);
  assert.equal(layers[1].topBoundaryDerived, true);
  assert.deepEqual(layers[1].topBoundary, layers[0].bottomBoundary);
  assert.deepEqual(warnings, [
    "Locus 1 has no top boundary and nothing above it to derive one from",
    "Locus 2 has no top boundary of its own; derived it from the bottom of Locus 1",
  ]);
  assert.equal(layers[0].surfaceId, "Locus 1");
  assert.equal(layers[0].munsell.raw, "10YR 5/3");
  assert.equal(layers[0].description, "Ploughsoil");
});

test("a boundary-complete serialized shape canonicalizes without warnings", () => {
  const sharedBoundary = [{ x: 0, y: 100 }, { x: 600, y: 100 }];
  const finalizeState = assembleFinalizeState(
    createTwoLocusFieldWallState({
      1: {
        locus: "1",
        munsell: "10YR 5/3",
        description: "Ploughsoil",
        topBoundary: [{ x: 0, y: 0 }, { x: 600, y: 0 }],
        bottomBoundary: sharedBoundary,
      },
      2: {
        locus: "2",
        munsell: "7.5YR 4/4",
        description: "Compact fill",
        topBoundary: sharedBoundary,
        bottomBoundary: [{ x: 0, y: 200 }, { x: 600, y: 200 }],
      },
    }),
    "FieldWallProfile",
  );
  const { canonical, warnings } = canonicalizeFinalizeState(finalizeState);
  const layers = canonical.faces[0].layers;

  assert.deepEqual(warnings, []);
  assert.equal(layers[1].topBoundaryDerived, false);
  assert.deepEqual(layers[1].topBoundary, layers[0].bottomBoundary);
});
