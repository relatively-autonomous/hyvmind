import type {
  Curation,
  GraphData,
  GraphEdge,
  InterpretationToken,
  LawToken,
  Location,
  PublishedGraphSlice,
  Swarm,
} from "../backend.d";

export interface PublishedGraphSliceActor {
  getPublishedGraphPageStarts(publishedId: string): Promise<bigint[] | null>;
  getPublishedGraphSlice(
    publishedId: string,
    cursor: bigint,
  ): Promise<PublishedGraphSlice | null>;
}

/**
 * Fetches a published graph through byte-budgeted slices and assembles the
 * full frontend GraphData shape. This avoids both the per-message instruction
 * limit and the 2 MiB response limit for large graphs.
 */
export async function fetchPublishedGraphData(
  actor: PublishedGraphSliceActor,
  publishedId: string,
): Promise<GraphData | null> {
  const pageStarts = await actor.getPublishedGraphPageStarts(publishedId);
  if (!pageStarts || pageStarts.length === 0) return null;

  const slices = await Promise.all(
    pageStarts.map((cursor) =>
      actor.getPublishedGraphSlice(publishedId, cursor),
    ),
  );

  const curations: Curation[] = [];
  const swarms: Swarm[] = [];
  const locations: Location[] = [];
  const lawTokens: LawToken[] = [];
  const interpretationTokens: InterpretationToken[] = [];
  const edges: GraphEdge[] = [];

  for (const slice of slices) {
    if (!slice) return null;
    curations.push(...slice.curations);
    swarms.push(...slice.swarms);
    locations.push(...slice.locations);
    lawTokens.push(...slice.lawTokens);
    interpretationTokens.push(...slice.interpretationTokens);
    edges.push(...slice.edges);
  }

  return {
    curations,
    swarms,
    locations,
    lawTokens,
    interpretationTokens,
    rootNodes: [],
    edges,
    sources: [],
  };
}
