import { createActor } from "../backend";
import type { ExternalBlob } from "../backend";
import type { GraphData } from "../backend.d";
import type { PublishedGraphSliceActor } from "../utils/publishedGraphFetch";
import { fetchPublishedGraphDataFromActor } from "../utils/publishedGraphFetch";

type WorkerRequest = {
  type: "fetch";
  id: number;
  publishedId: string;
  backendHost?: string;
  backendCanisterId: string;
};

type WorkerResponse =
  | { type: "progress"; id: number; percent: number }
  | { type: "done"; id: number; data: GraphData | null }
  | { type: "error"; id: number; message: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

const unusedUpload = async (_file: ExternalBlob): Promise<Uint8Array> => {
  throw new Error("External blobs are not supported in the graph worker");
};

const unusedDownload = async (_bytes: Uint8Array): Promise<ExternalBlob> => {
  throw new Error("External blobs are not supported in the graph worker");
};

let cachedActor: PublishedGraphSliceActor | null = null;
let cachedActorKey = "";

function getActor(
  backendHost: string | undefined,
  backendCanisterId: string,
): PublishedGraphSliceActor {
  const key = `${backendHost ?? ""}|${backendCanisterId}`;
  if (cachedActor && key === cachedActorKey) return cachedActor;
  const actor = createActor(
    backendCanisterId,
    unusedUpload,
    unusedDownload,
    backendHost ? { agentOptions: { host: backendHost } } : {},
  );
  cachedActor = actor as unknown as PublishedGraphSliceActor;
  cachedActorKey = key;
  return cachedActor;
}

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (!message || message.type !== "fetch") return;
  const { id, publishedId, backendHost, backendCanisterId } = message;

  void (async () => {
    try {
      const actor = getActor(backendHost, backendCanisterId);
      const data = await fetchPublishedGraphDataFromActor(
        actor,
        publishedId,
        (percent) => {
          workerScope.postMessage({ type: "progress", id, percent });
        },
      );
      workerScope.postMessage({ type: "done", id, data });
    } catch (error) {
      workerScope.postMessage({
        type: "error",
        id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  })();
};
