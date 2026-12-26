import { useCallback, useRef, useState } from "react";
import type {
  EdgeOperation as BackendEdgeOperation,
  NodeOperation as BackendNodeOperation,
  StagedPublishPreview as BackendStagedPublishPreview,
  backendInterface,
} from "../backend";
import { useSharedActor } from "../providers/ActorProvider";
import type {
  AttributeChange,
  EdgeOperation,
  NodeOperation,
  SourceGraph,
  SourceRef,
  StagedPublishPreview,
} from "../types/sourceGraph";
import { stagePublishInput } from "../utils/publishStaging";
import { sourceGraphToInput } from "./usePublishGraph";
import { usePublishMappings } from "./usePublishMappings";

// Map raw backend NodeOperation to frontend NodeOperation
function mapNodeOperation(raw: BackendNodeOperation): NodeOperation {
  let action: "create" | "update";
  let attributeChanges: AttributeChange[] | undefined;

  if (raw.action.__kind__ === "update") {
    action = "update";
    attributeChanges = raw.action.update.map((c) => ({
      key: c.key,
      newValues: c.newValues,
      oldValues: c.oldValues.map((wv) => ({
        value: wv.value,
        weight: Number(wv.weight),
      })),
      newWeightedValues: c.newWeightedValues?.map((wv) => ({
        value: wv.value,
        weight: Number(wv.weight),
      })),
    }));
  } else {
    action = "create";
  }

  return {
    nodeType: raw.nodeType,
    localName: raw.localName,
    backendId: raw.backendId ?? null,
    parentName: raw.parentName ?? null,
    action,
    attributeChanges,
    sourceChanges: (raw.sourceChanges as unknown as SourceRef[]) ?? [],
    attributes: raw.attributes,
  };
}

// Map raw backend EdgeOperation to frontend EdgeOperation
function mapEdgeOperation(raw: BackendEdgeOperation): EdgeOperation {
  let action: "create" | "update";
  let newLabels: string[] | undefined;

  if (raw.action.__kind__ === "update") {
    action = "update";
    newLabels = raw.action.update.newLabels;
  } else {
    action = "create";
  }

  return {
    sourceName: raw.sourceName,
    targetName: raw.targetName,
    sourceId: raw.sourceId ?? null,
    targetId: raw.targetId ?? null,
    action,
    labels: raw.labels,
    bidirectional: raw.bidirectional,
    newLabels,
  };
}

function mapStagedPreview(
  raw: BackendStagedPublishPreview,
): StagedPublishPreview {
  return {
    summary: {
      nodesToCreate: Number(raw.summary.nodesToCreate),
      nodesToUpdate: Number(raw.summary.nodesToUpdate),
      edgesToCreate: Number(raw.summary.edgesToCreate),
      edgesToUpdate: Number(raw.summary.edgesToUpdate),
      hierarchyEdgesToCreate: Number(raw.summary.hierarchyEdgesToCreate),
      attributesToCreate: Number(raw.summary.attributesAdded),
      sourcesToCreate: Number(raw.summary.sourcesAdded),
    },
    buzzCost: Number(raw.buzzCost),
    perTypeCreates: {
      curation: Number(raw.perTypeCreates.curation),
      swarm: Number(raw.perTypeCreates.swarm),
      location: Number(raw.perTypeCreates.location),
      lawEntity: Number(raw.perTypeCreates.lawEntity),
      interpEntity: Number(raw.perTypeCreates.interpEntity),
    },
    nodeOperationCount: Number(raw.nodeOperationCount),
    edgeOperationCount: Number(raw.edgeOperationCount),
    nodeOpsWithAttributesCount: Number(raw.nodeOpsWithAttributesCount),
    nodeOpsWithSourcesCount: Number(raw.nodeOpsWithSourcesCount),
    targetPublishedGraphId: raw.targetPublishedGraphId,
    baseExtensionIndex:
      raw.baseExtensionIndex != null
        ? Number(raw.baseExtensionIndex)
        : undefined,
  };
}

export function usePublishPreview() {
  const { actor: _rawActor } = useSharedActor();
  const actor = _rawActor as backendInterface | null;
  const [previewResult, setPreviewResult] =
    useState<StagedPublishPreview | null>(null);
  const [stagingId, setStagingId] = useState<string | null>(null);
  const stagingIdRef = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { getMappingsObject } = usePublishMappings();

  const discardStagingId = useCallback(
    (id: string | null) => {
      if (id && actor) {
        void actor.discardPublishStaging(id).catch(() => {
          // Staging entries also expire on the backend.
        });
      }
    },
    [actor],
  );

  async function preview(graph: SourceGraph): Promise<StagedPublishPreview> {
    if (!actor) throw new Error("Actor not available");

    setIsLoading(true);
    setProgress(0);
    setError(null);

    const previousStagingId = stagingIdRef.current;
    if (previousStagingId) {
      stagingIdRef.current = null;
      setStagingId(null);
      discardStagingId(previousStagingId);
    }

    let createdStagingId: string | null = null;
    try {
      const input = sourceGraphToInput(graph);
      const existingMappings = Object.entries(getMappingsObject(graph.id));
      createdStagingId = await stagePublishInput(
        actor,
        input,
        existingMappings,
        setProgress,
      );
      const raw = await actor.previewStagedPublish(createdStagingId);
      const mapped = mapStagedPreview(raw);
      setProgress(100);
      stagingIdRef.current = createdStagingId;
      setStagingId(createdStagingId);
      setPreviewResult(mapped);
      return mapped;
    } catch (e: unknown) {
      if (createdStagingId) {
        discardStagingId(createdStagingId);
      }
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      throw e;
    } finally {
      setIsLoading(false);
      setProgress(0);
    }
  }

  const loadPreviewDetails = useCallback(async () => {
    const id = stagingIdRef.current;
    if (!actor || !id) {
      throw new Error("Preview not available");
    }

    const loadNodes = async () => {
      const ops: NodeOperation[] = [];
      let offset = 0;
      while (true) {
        const page = await actor.getStagedPreviewNodeOps(id, BigInt(offset));
        ops.push(...page.ops.map(mapNodeOperation));
        const nextOffset = Number(page.nextOffset);
        if (page.ops.length === 0 || nextOffset <= offset) break;
        offset = nextOffset;
      }
      return ops;
    };

    const loadEdges = async () => {
      const ops: EdgeOperation[] = [];
      let offset = 0;
      while (true) {
        const page = await actor.getStagedPreviewEdgeOps(id, BigInt(offset));
        ops.push(...page.ops.map(mapEdgeOperation));
        const nextOffset = Number(page.nextOffset);
        if (page.ops.length === 0 || nextOffset <= offset) break;
        offset = nextOffset;
      }
      return ops;
    };

    const [nodeOperations, edgeOperations] = await Promise.all([
      loadNodes(),
      loadEdges(),
    ]);
    return { nodeOperations, edgeOperations };
  }, [actor]);

  const discardCurrentStaging = useCallback(() => {
    const id = stagingIdRef.current;
    stagingIdRef.current = null;
    setStagingId(null);
    setPreviewResult(null);
    discardStagingId(id);
  }, [discardStagingId]);

  function invalidateCache() {
    discardCurrentStaging();
    setError(null);
  }

  return {
    previewResult,
    stagingId,
    isLoading,
    error,
    preview,
    progress,
    loadPreviewDetails,
    discardCurrentStaging,
    invalidateCache,
  };
}
