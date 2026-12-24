import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { ContributionView, CreditedContribution } from "../backend.d";
import {
  type PublishedSourceGraphMeta,
  usePublishedGraphData,
} from "../hooks/usePublicGraphs";
import { useBackendActor, useSavePublishedGraph } from "../hooks/useQueries";
import type { TrustBackendExtensions } from "../types/trustExtensions";
import { graphDataToEditorNodes } from "../utils/graphDataToEditorNodes";
import VersionGitGraph from "./VersionGitGraph";

const EMPTY_CONTRIBS: ContributionView[] = [];

interface SaveGraphDialogProps {
  isOpen: boolean;
  onClose: () => void;
  graphName: string;
  graphId: string;
  meta: PublishedSourceGraphMeta;
}

interface ChecklistDialogProps {
  isOpen: boolean;
  onClose: () => void;
  graphName: string;
  meta: PublishedSourceGraphMeta;
  graphDataReady: boolean;
  graphDataProgress: number;
  graphDataError: boolean;
  checkedExtensions: Set<number>;
  selectedExtCount: number;
  handleToggleExtension: (index: number) => void;
  handleSave: () => void;
  handleOpenChange: (open: boolean) => void;
  alertMode: null | "confirm" | "loading" | "result";
  resultData: {
    contributions?: CreditedContribution[];
    noNewTrust?: string;
  } | null;
  onSaveConfirm: () => void;
  onDismissAlert: () => void;
}

function ChecklistDialog({
  isOpen,
  onClose,
  graphName,
  meta,
  graphDataReady,
  graphDataProgress,
  graphDataError,
  checkedExtensions,
  selectedExtCount,
  handleToggleExtension,
  handleSave,
  handleOpenChange,
  alertMode,
  resultData,
  onSaveConfirm,
  onDismissAlert,
}: ChecklistDialogProps) {
  const extCount = meta.extensionLog.length;

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-4xl max-h-[85vh] overflow-y-auto"
        showCloseButton={!alertMode || alertMode === "result"}
      >
        {!alertMode ? (
          <>
            <DialogHeader>
              <DialogTitle>Save Graph to Notes</DialogTitle>
            </DialogHeader>

            <DialogDescription className="text-sm">
              Select extensions from{" "}
              <span className="text-foreground">{graphName}</span> to import
              into your Notes workspace. Core contributions are always imported.
              Trust is credited only when an extension is saved for its creator.
            </DialogDescription>

            <div>
              <p className="text-xs font-semibold mb-2">Version history</p>
              <VersionGitGraph
                meta={meta}
                checkedExtensions={checkedExtensions}
                onToggleExtension={handleToggleExtension}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" onClick={handleSave}>
                Save
                {extCount > 0
                  ? ` (core${selectedExtCount > 0 ? ` + ${selectedExtCount}` : ""})`
                  : ""}
              </Button>
            </DialogFooter>
          </>
        ) : alertMode === "confirm" ? (
          <>
            <DialogHeader>
              <DialogTitle>Save this graph?</DialogTitle>
            </DialogHeader>

            <DialogDescription className="text-sm text-muted-foreground">
              Core by {meta.creatorName}
              {extCount > 0 &&
                selectedExtCount > 0 &&
                ` + ${selectedExtCount} extension${selectedExtCount !== 1 ? "s" : ""} selected`}{" "}
              will be imported into your Notes.
            </DialogDescription>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={onDismissAlert}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={onSaveConfirm}
                disabled={!graphDataReady}
              >
                {graphDataReady
                  ? "Save to Notes"
                  : graphDataError
                    ? "Graph unavailable"
                    : `Loading graph${graphDataProgress > 0 ? ` ${graphDataProgress}%` : "…"}`}
              </Button>
            </DialogFooter>
          </>
        ) : alertMode === "loading" ? (
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <DialogHeader>
              <DialogTitle>Saving...</DialogTitle>
            </DialogHeader>
            <p className="text-muted-foreground text-sm">
              <Loader2 className="mr-2 h-5 w-5 animate-spin inline" />
              Please wait while your graph is being saved.
            </p>
          </div>
        ) : resultData ? (
          <>
            <DialogHeader>
              <DialogTitle>Save Result</DialogTitle>
            </DialogHeader>
            {resultData.noNewTrust ? (
              <DialogDescription className="text-sm">
                {resultData.noNewTrust}
              </DialogDescription>
            ) : resultData.contributions &&
              resultData.contributions.length > 0 ? (
              <div className="max-h-64 overflow-y-auto space-y-2">
                {resultData.contributions.map((c) => (
                  <div
                    key={c.contributionId}
                    className="text-xs border-b border-border pb-1"
                  >
                    <p className="text-foreground">{c.description}</p>
                    <p className="text-muted-foreground">
                      +{(Number(c.earned) / 10_000_000).toFixed(7)} Trust · Save
                      #{c.saveCount.toString()} ·{" "}
                      {(Number(c.buzzAmount) / 10).toFixed(1)} Buzz
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

const ChecklistDialogMemo = memo(ChecklistDialog);

export default function SaveGraphDialog({
  isOpen,
  onClose,
  graphName,
  graphId,
  meta,
}: SaveGraphDialogProps) {
  const savePublishedGraph = useSavePublishedGraph();
  const { actor } = useBackendActor();
  const [graphLoadRequested, setGraphLoadRequested] = useState(false);
  const {
    data: graphData,
    progress: graphDataProgress,
    isError: graphDataError,
    isSuccess: graphDataLoaded,
  } = usePublishedGraphData(graphId, graphLoadRequested);
  const graphDataUnavailable =
    graphDataError || (graphDataLoaded && !graphData);

  const [checkedExtensions, setCheckedExtensions] = useState<Set<number>>(
    new Set(),
  );
  const [alertMode, setAlertMode] = useState<
    null | "confirm" | "loading" | "result"
  >(null);
  const [resultData, setResultData] = useState<{
    contributions?: CreditedContribution[];
    noNewTrust?: string;
  } | null>(null);

  const { data: contributions = EMPTY_CONTRIBS } = useQuery({
    queryKey: ["graphContributions", graphId],
    queryFn: async () => {
      const ext = actor as unknown as TrustBackendExtensions;
      const result = await ext.getGraphContributions(graphId);
      return result ?? [];
    },
    enabled: isOpen && !!graphId && !!actor,
  });

  const ensureMigration = useMutation({
    mutationFn: async () => {
      const ext = actor as unknown as TrustBackendExtensions;
      await ext.ensureContributionsMigrated(graphId);
    },
  });

  useEffect(() => {
    if (isOpen && graphId) {
      ensureMigration.mutate();
    }
  }, [isOpen, graphId, ensureMigration]);

  const coreContribs = useMemo(
    () => contributions.filter((c) => !c.isFromExtension),
    [contributions],
  );

  const extContribsByIndex = useMemo(() => {
    const map = new Map<number, ContributionView[]>();
    for (const c of contributions) {
      if (!c.isFromExtension || c.extensionIndex == null) continue;
      const idx = Number(c.extensionIndex);
      if (!map.has(idx)) map.set(idx, []);
      map.get(idx)!.push(c);
    }
    return map;
  }, [contributions]);

  const coreNodeIds = useMemo(
    () => new Set(coreContribs.map((c) => c.nodeId)),
    [coreContribs],
  );

  const extNodeIdsByIndex = useMemo(() => {
    const map = new Map<number, Set<string>>();
    for (const [idx, contribs] of extContribsByIndex) {
      map.set(idx, new Set(contribs.map((c) => c.nodeId)));
    }
    return map;
  }, [extContribsByIndex]);

  const extContributionIdsByIndex = useMemo(() => {
    const map = new Map<number, Set<string>>();
    for (const [idx, contribs] of extContribsByIndex) {
      map.set(idx, new Set(contribs.map((c) => c.id)));
    }
    return map;
  }, [extContribsByIndex]);

  const selectedExtCount = checkedExtensions.size;

  const handleToggleExtension = useCallback((index: number) => {
    setCheckedExtensions((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }, []);

  const handleSave = useCallback(() => {
    setGraphLoadRequested(true);
    setAlertMode("confirm");
  }, []);

  const handleConfirmSave = async () => {
    if (!graphData) return;
    setAlertMode("loading");
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    try {
      const selectedNodeIds = new Set(coreNodeIds);
      const selectedContributionIds = new Set<string>();
      for (const extIdx of checkedExtensions) {
        const extIds = extNodeIdsByIndex.get(extIdx);
        if (extIds) {
          for (const nodeId of extIds) {
            selectedNodeIds.add(nodeId);
          }
        }
        const extContributionIds = extContributionIdsByIndex.get(extIdx);
        if (extContributionIds) {
          for (const contributionId of extContributionIds) {
            selectedContributionIds.add(contributionId);
          }
        }
      }
      const result = await savePublishedGraph.mutateAsync({
        publishedGraphId: graphId,
        selectedContributionIds: Array.from(selectedContributionIds),
      });
      if ("ok" in result) {
        const { nodes, rootIds: importRootIds } = graphDataToEditorNodes(
          graphData,
          selectedNodeIds,
          graphName,
        );
        window.dispatchEvent(
          new CustomEvent("hyvmind:import-nodes", {
            detail: { nodes, rootIds: importRootIds },
          }),
        );
        setResultData({ contributions: result.ok.contributions });
        setAlertMode("result");
        toast.success("Graph saved to Notes!");
      } else if ("selfAuthor" in result) {
        toast.error(result.selfAuthor.message);
        onClose();
      } else if ("noNewTrust" in result) {
        const { nodes, rootIds: importRootIds } = graphDataToEditorNodes(
          graphData,
          selectedNodeIds,
          graphName,
        );
        window.dispatchEvent(
          new CustomEvent("hyvmind:import-nodes", {
            detail: { nodes, rootIds: importRootIds },
          }),
        );
        setResultData({ noNewTrust: result.noNewTrust.reason });
        setAlertMode("result");
        toast.success("Graph saved to Notes!");
      } else {
        setAlertMode(null);
        toast.error(result.err ?? "Failed to save graph");
      }
    } catch (err) {
      setAlertMode(null);
      console.error("Failed to save graph:", err);
      toast.error(err instanceof Error ? err.message : "Failed to save graph");
    }
  };

  const handleDismissAlert = () => {
    if (alertMode === "loading") return;
    setAlertMode(null);
    setResultData(null);
  };

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        if (alertMode === "loading") return;
        if (alertMode !== null) {
          setAlertMode(null);
          setResultData(null);
          return;
        }
        onClose();
      }
    },
    [onClose, alertMode],
  );

  return (
    <ChecklistDialogMemo
      isOpen={isOpen}
      onClose={onClose}
      graphName={graphName}
      meta={meta}
      graphDataReady={!!graphData}
      graphDataProgress={graphDataProgress}
      graphDataError={graphDataUnavailable}
      checkedExtensions={checkedExtensions}
      selectedExtCount={selectedExtCount}
      handleToggleExtension={handleToggleExtension}
      handleSave={handleSave}
      handleOpenChange={handleOpenChange}
      alertMode={alertMode}
      resultData={resultData}
      onSaveConfirm={handleConfirmSave}
      onDismissAlert={handleDismissAlert}
    />
  );
}
