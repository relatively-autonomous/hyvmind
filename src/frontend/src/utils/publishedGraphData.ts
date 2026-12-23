import { loadConfig } from "@caffeineai/core-infrastructure";
import type { GraphData } from "../backend.d";
import {
  type PublishedGraphSliceActor,
  fetchPublishedGraphDataFromActor,
} from "./publishedGraphFetch";

export type { PublishedGraphSliceActor } from "./publishedGraphFetch";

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

interface PendingGraphRequest {
  resolve: (data: GraphData | null) => void;
  reject: (error: Error) => void;
  onProgress?: (percent: number) => void;
}

let graphWorker: Worker | null = null;
let workerUnavailable = false;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingGraphRequest>();

let backendConfigPromise: Promise<{
  backendHost?: string;
  backendCanisterId: string;
} | null> | null = null;

function getWorkerBackendConfig(): Promise<{
  backendHost?: string;
  backendCanisterId: string;
} | null> {
  if (!backendConfigPromise) {
    backendConfigPromise = loadConfig()
      .then((config) => ({
        backendHost: config.backend_host,
        backendCanisterId: config.backend_canister_id,
      }))
      .catch(() => null);
  }
  return backendConfigPromise;
}

function failAllPendingRequests(error: Error) {
  for (const pending of pendingRequests.values()) {
    pending.reject(error);
  }
  pendingRequests.clear();
}

function markWorkerUnavailable(worker: Worker, error: Error) {
  workerUnavailable = true;
  if (graphWorker === worker) graphWorker = null;
  worker.terminate();
  failAllPendingRequests(error);
}

function getGraphWorker(): Worker | null {
  if (graphWorker) return graphWorker;
  if (workerUnavailable || typeof Worker === "undefined") {
    workerUnavailable = true;
    return null;
  }
  try {
    const worker = new Worker(
      new URL("../workers/publishedGraphWorker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      const pending = pendingRequests.get(message.id);
      if (!pending) return;
      if (message.type === "progress") {
        pending.onProgress?.(message.percent);
        return;
      }
      pendingRequests.delete(message.id);
      if (message.type === "done") {
        pending.resolve(message.data);
      } else {
        pending.reject(new Error(message.message));
      }
    };
    worker.onerror = (event: ErrorEvent) => {
      markWorkerUnavailable(
        worker,
        new Error(event.message || "Graph worker failed to load"),
      );
    };
    worker.onmessageerror = () => {
      markWorkerUnavailable(worker, new Error("Graph worker message failed"));
    };
    graphWorker = worker;
    return worker;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

export async function fetchPublishedGraphData(
  actor: PublishedGraphSliceActor,
  publishedId: string,
  onProgress?: (percent: number) => void,
): Promise<GraphData | null> {
  const config = await getWorkerBackendConfig();
  const worker = config ? getGraphWorker() : null;
  if (!worker || !config) {
    return fetchPublishedGraphDataFromActor(actor, publishedId, onProgress);
  }

  const requestId = nextRequestId;
  nextRequestId += 1;
  const request: WorkerRequest = {
    type: "fetch",
    id: requestId,
    publishedId,
    backendHost: config.backendHost,
    backendCanisterId: config.backendCanisterId,
  };

  try {
    return await new Promise<GraphData | null>((resolve, reject) => {
      pendingRequests.set(requestId, { resolve, reject, onProgress });
      worker.postMessage(request);
    });
  } catch (error) {
    pendingRequests.delete(requestId);
    if (workerUnavailable) {
      return fetchPublishedGraphDataFromActor(actor, publishedId, onProgress);
    }
    throw error;
  }
}
