import type { PublishSourceGraphInput, backendInterface } from "../backend";

// Keep every staged request well below the IC ingress limit (2 MiB) and the
// Caffeine gateway body limit (4 MiB). 1.5 MB of UTF-8 JSON encodes to
// ~1.5 MB candid at worst, leaving a safe margin under 2 MiB.
const CHUNK_TARGET_BYTES = 1_500_000;

const encoder = new TextEncoder();

function estimateBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length;
}

function chunkItems<T>(items: T[]): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let currentBytes = 0;

  for (const item of items) {
    const itemBytes = estimateBytes(item) + 1;
    if (current.length > 0 && currentBytes + itemBytes > CHUNK_TARGET_BYTES) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(item);
    currentBytes += itemBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

export async function stagePublishInput(
  actor: backendInterface,
  input: PublishSourceGraphInput,
  existingMappings: [string, string][],
  onProgress?: (percent: number) => void,
): Promise<string> {
  const nodeChunks = chunkItems(input.nodes);
  const edgeChunks = chunkItems(input.edges);
  const mappingChunks = chunkItems(existingMappings);
  // begin + all upload chunks + final preview call
  const totalSteps =
    1 + nodeChunks.length + edgeChunks.length + mappingChunks.length + 1;
  let completedSteps = 0;
  const reportProgress = () => {
    onProgress?.(Math.floor((completedSteps / totalSteps) * 100));
  };

  reportProgress();
  const stagingId = await actor.beginPublishStaging();
  completedSteps += 1;
  reportProgress();
  try {
    for (const chunk of nodeChunks) {
      const result = await actor.appendPublishStagingNodes(stagingId, chunk);
      if (result.__kind__ === "err") {
        throw new Error(result.err);
      }
      completedSteps += 1;
      reportProgress();
    }
    for (const chunk of edgeChunks) {
      const result = await actor.appendPublishStagingEdges(stagingId, chunk);
      if (result.__kind__ === "err") {
        throw new Error(result.err);
      }
      completedSteps += 1;
      reportProgress();
    }
    for (const chunk of mappingChunks) {
      const result = await actor.appendPublishStagingMappings(stagingId, chunk);
      if (result.__kind__ === "err") {
        throw new Error(result.err);
      }
      completedSteps += 1;
      reportProgress();
    }
    return stagingId;
  } catch (error) {
    try {
      await actor.discardPublishStaging(stagingId);
    } catch {
      // best-effort cleanup
    }
    throw error;
  }
}
