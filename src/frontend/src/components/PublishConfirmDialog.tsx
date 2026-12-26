import { useRef, useState } from "react";
import type {
  AttributeChange,
  EdgeOperation,
  NodeOperation,
  SourceRef,
  StagedPublishPreview,
} from "../types/sourceGraph";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  previewResult: StagedPublishPreview;
  graphName: string;
  isPublished: boolean;
  isLoading: boolean;
  comment: string;
  onCommentChange: (value: string) => void;
  loadPreviewDetails: () => Promise<{
    nodeOperations: NodeOperation[];
    edgeOperations: EdgeOperation[];
  }>;
}

function NodeTypeBadge({ type }: { type: string }) {
  const cls = "text-muted-foreground border-border";
  return <span className={`text-xs border px-1 py-0.5 ${cls}`}>{type}</span>;
}

function AttributeChangesView({ changes }: { changes: AttributeChange[] }) {
  if (changes.length === 0) return null;
  return (
    <div className="mt-1 pl-2 border-l border-dashed border-border space-y-1">
      {changes.map((c) => (
        <div key={c.key} className="text-xs">
          <span className="text-muted-foreground">{c.key}: </span>
          <span className="text-muted-foreground">
            {c.oldValues.map((v) => `${v.value}(×${v.weight})`).join(", ")}
          </span>
          {" → "}
          {c.newWeightedValues && c.newWeightedValues.length > 0 ? (
            <span className="text-foreground">
              {c.newWeightedValues
                .map((v) => `${v.value}(×${v.weight})`)
                .join(", ")}
            </span>
          ) : (
            <span className="text-foreground">{c.newValues.join(", ")}</span>
          )}
        </div>
      ))}
    </div>
  );
}

function CollapsibleSection({
  title,
  count,
  children,
  loading = false,
  error = null,
  onOpen,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
  loading?: boolean;
  error?: string | null;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (count === 0) return null;
  return (
    <div className="border border-dashed border-border">
      <button
        type="button"
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((v) => !v);
        }}
        className="w-full flex items-center justify-between px-3 py-2 text-xs text-foreground hover:text-accent-foreground hover:bg-accent transition-colors"
        data-ocid={`publish_dialog.section_toggle.${title.toLowerCase().replace(/\s+/g, "_")}`}
      >
        <span>
          {title} <span className="text-muted-foreground">({count})</span>
        </span>
        <span className="text-muted-foreground">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2 max-h-48 overflow-y-auto">
          {loading ? (
            <div className="text-xs text-muted-foreground py-1">
              loading details...
            </div>
          ) : error ? (
            <div className="text-xs text-destructive py-1">{error}</div>
          ) : (
            children
          )}
        </div>
      )}
    </div>
  );
}

function NodeCreateRow({ op }: { op: NodeOperation }) {
  return (
    <div className="py-1.5 border-b border-dashed border-border/40 last:border-0">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-foreground font-mono">
          {op.localName}
        </span>
        <NodeTypeBadge type={op.nodeType} />
        {op.parentName && (
          <span className="text-xs text-muted-foreground">
            ← {op.parentName}
          </span>
        )}
      </div>
    </div>
  );
}

function EdgeCreateRow({ op }: { op: EdgeOperation }) {
  return (
    <div className="py-1.5 border-b border-dashed border-border/40 last:border-0">
      <div className="text-xs font-mono text-foreground">
        {op.sourceName}{" "}
        <span className="text-muted-foreground">
          {op.bidirectional ? "↔" : "→"}
        </span>{" "}
        {op.targetName}
      </div>
      {op.labels.length > 0 && (
        <div className="text-xs text-muted-foreground mt-0.5">
          {op.labels.join(", ")}
        </div>
      )}
    </div>
  );
}

function EdgeUpdateRow({ op }: { op: EdgeOperation }) {
  return (
    <div className="py-1.5 border-b border-dashed border-border/40 last:border-0">
      <div className="text-xs font-mono text-foreground">
        {op.sourceName}{" "}
        <span className="text-muted-foreground">
          {op.bidirectional ? "↔" : "→"}
        </span>{" "}
        {op.targetName}
      </div>
      {op.newLabels && op.newLabels.length > 0 && (
        <div className="text-xs text-foreground mt-0.5">
          + {op.newLabels.join(", ")}
        </div>
      )}
    </div>
  );
}

export default function PublishConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  previewResult,
  graphName,
  isPublished,
  isLoading,
  comment,
  onCommentChange,
  loadPreviewDetails,
}: Props) {
  const [showCostBreakdown, setShowCostBreakdown] = useState(false);
  const [nodeOperations, setNodeOperations] = useState<NodeOperation[] | null>(
    null,
  );
  const [edgeOperations, setEdgeOperations] = useState<EdgeOperation[] | null>(
    null,
  );
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const detailsStartedRef = useRef(false);

  if (!isOpen) return null;

  const { summary, perTypeCreates } = previewResult;
  const noChanges = summary.nodesToCreate === 0 && summary.edgesToCreate === 0;
  const detailsLoaded = nodeOperations !== null && edgeOperations !== null;
  const allNodeOperations = nodeOperations ?? [];
  const allEdgeOperations = edgeOperations ?? [];

  const ensureDetails = () => {
    if (detailsStartedRef.current) return;
    detailsStartedRef.current = true;
    setDetailsLoading(true);
    setDetailsError(null);
    loadPreviewDetails()
      .then((details) => {
        setNodeOperations(details.nodeOperations);
        setEdgeOperations(details.edgeOperations);
      })
      .catch((err) => {
        detailsStartedRef.current = false;
        setDetailsError(
          err instanceof Error ? err.message : "Failed to load details",
        );
      })
      .finally(() => {
        setDetailsLoading(false);
      });
  };

  const hasCurationConflict =
    detailsLoaded &&
    allNodeOperations.some(
      (op) => op.action === "update" && op.nodeType === "curation",
    );

  const nodesToCreate = allNodeOperations.filter(
    (op) => op.action === "create",
  );
  const edgesToCreate = allEdgeOperations.filter(
    (op) => op.action === "create",
  );
  const edgesToUpdate = allEdgeOperations.filter(
    (op) => op.action === "update",
  );

  const nodesWithNewAttributes = allNodeOperations.filter((op) =>
    op.action === "create"
      ? op.attributes.length > 0
      : (op.attributeChanges?.length ?? 0) > 0,
  );
  const nodesWithNewSources = allNodeOperations.filter(
    (op) => (op.sourceChanges?.length ?? 0) > 0,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      data-ocid="publish_dialog.dialog"
    >
      <div className="bg-background border border-dashed border-border w-full max-w-2xl max-h-[80vh] overflow-y-auto mx-4 font-mono shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-dashed border-border bg-card">
          <h2 className="text-sm text-foreground">
            {isPublished ? "Update Graph" : "Publish Graph"}:{" "}
            <span className="text-muted-foreground">{graphName}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            data-ocid="publish_dialog.close_button"
          >
            ×
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Conflict warning */}
          {hasCurationConflict && (
            <div
              className="px-3 py-2 border border-dashed border-border text-foreground text-xs"
              data-ocid="publish_dialog.curation_conflict_warning"
            >
              ⚠ This curation name already exists. Your changes will be
              appended.
            </div>
          )}

          {/* Extension lineage */}
          {previewResult.targetPublishedGraphId && (
            <div
              className="px-3 py-2 border border-dashed border-border text-xs text-muted-foreground"
              data-ocid="publish_dialog.extension_lineage"
            >
              Appends to an existing published graph
              {previewResult.baseExtensionIndex != null &&
                ` — forks Extension #${previewResult.baseExtensionIndex + 1}`}
              .
            </div>
          )}

          {/* Summary */}
          <div
            className="px-3 py-2 border border-dashed border-border text-xs text-muted-foreground space-y-0.5"
            data-ocid="publish_dialog.summary"
          >
            <div className="flex gap-4 flex-wrap">
              <span>
                <span className="text-foreground">{perTypeCreates.swarm}</span>{" "}
                new swarms
              </span>
              <span>
                <span className="text-foreground">
                  {perTypeCreates.location}
                </span>{" "}
                new locations
              </span>
              <span>
                <span className="text-foreground">
                  {perTypeCreates.lawEntity}
                </span>{" "}
                new law tokens
              </span>
              <span>
                <span className="text-foreground">
                  {perTypeCreates.interpEntity}
                </span>{" "}
                new interpretation tokens
              </span>
              <span>
                <span className="text-foreground">{summary.edgesToCreate}</span>{" "}
                cross-ref new
              </span>
              <span>
                publish cost:{" "}
                <span className="text-foreground">
                  {(previewResult.buzzCost / 10).toFixed(1)}
                </span>{" "}
                buzz
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground cursor-pointer ml-2 bg-transparent border-none p-0"
                  onClick={() => setShowCostBreakdown((v) => !v)}
                >
                  {showCostBreakdown ? "[hide]" : "[see breakdown]"}
                </button>
              </span>
            </div>
            {showCostBreakdown && (
              <div className="text-xs font-mono text-muted-foreground space-y-0.5 mt-1 pl-2">
                {perTypeCreates.curation > 0 && (
                  <div>
                    curation: {perTypeCreates.curation} × 1.0 ={" "}
                    {((perTypeCreates.curation * 10) / 10).toFixed(1)}
                  </div>
                )}
                {perTypeCreates.swarm > 0 && (
                  <div>
                    swarm: {perTypeCreates.swarm} × 2.0 ={" "}
                    {((perTypeCreates.swarm * 20) / 10).toFixed(1)}
                  </div>
                )}
                {perTypeCreates.location > 0 && (
                  <div>
                    location: {perTypeCreates.location} × 3.0 ={" "}
                    {((perTypeCreates.location * 30) / 10).toFixed(1)}
                  </div>
                )}
                {perTypeCreates.lawEntity > 0 && (
                  <div>
                    law token: {perTypeCreates.lawEntity} × 4.0 ={" "}
                    {((perTypeCreates.lawEntity * 40) / 10).toFixed(1)}
                  </div>
                )}
                {perTypeCreates.interpEntity > 0 && (
                  <div>
                    interp token: {perTypeCreates.interpEntity} × 5.0 ={" "}
                    {((perTypeCreates.interpEntity * 50) / 10).toFixed(1)}
                  </div>
                )}
                {(summary.edgesToCreate ?? 0) > 0 && (
                  <div>
                    cross-refs: {summary.edgesToCreate} × 0.1 ={" "}
                    {(summary.edgesToCreate / 10).toFixed(1)}
                  </div>
                )}

                <div className="border-t border-dashed border-muted-foreground/40 my-0.5" />
                <div className="text-foreground">
                  total: {(previewResult.buzzCost / 10).toFixed(1)} buzz
                </div>
              </div>
            )}
          </div>

          {/* One-line publication / extension comment */}
          <div
            className="px-3 py-2 border border-dashed border-border space-y-1.5"
            data-ocid="publish_dialog.comment_section"
          >
            <label
              htmlFor="publish-comment-input"
              className="block text-xs text-foreground"
            >
              {isPublished
                ? "Add a one-line comment for this extension"
                : "Add a one-line comment for this publication"}
            </label>
            <input
              id="publish-comment-input"
              type="text"
              value={comment}
              onChange={(e) =>
                onCommentChange(e.target.value.replace(/[\r\n]+/g, " "))
              }
              maxLength={200}
              placeholder={
                isPublished
                  ? "What does this extension add?"
                  : "What is this curation about?"
              }
              className="w-full bg-background border border-dashed border-border px-3 py-2 text-xs text-foreground font-mono focus:outline-none focus:border-foreground"
              data-ocid="publish_dialog.comment_input"
            />
            <p className="text-xs text-muted-foreground">
              Shown next to your name on the public card.
            </p>
          </div>

          {noChanges && (
            <div
              className="px-3 py-2 border border-dashed border-border text-xs text-muted-foreground text-center"
              data-ocid="publish_dialog.no_changes_state"
            >
              No changes detected — graph is already up to date.
            </div>
          )}

          {/* Collapsible sections */}
          <div className="space-y-2">
            <CollapsibleSection
              title="nodes to create"
              count={summary.nodesToCreate}
              loading={detailsLoading}
              error={detailsError}
              onOpen={ensureDetails}
            >
              {nodesToCreate.map((op) => (
                <NodeCreateRow key={op.localName} op={op} />
              ))}
            </CollapsibleSection>

            <CollapsibleSection
              title="edges to create"
              count={summary.edgesToCreate}
              loading={detailsLoading}
              error={detailsError}
              onOpen={ensureDetails}
            >
              {edgesToCreate.map((op) => (
                <EdgeCreateRow
                  key={`${op.sourceName}-${op.targetName}`}
                  op={op}
                />
              ))}
            </CollapsibleSection>

            <CollapsibleSection
              title="edges to update"
              count={summary.edgesToUpdate}
              loading={detailsLoading}
              error={detailsError}
              onOpen={ensureDetails}
            >
              {edgesToUpdate.map((op) => (
                <EdgeUpdateRow
                  key={`${op.sourceName}-${op.targetName}`}
                  op={op}
                />
              ))}
            </CollapsibleSection>

            <CollapsibleSection
              title="attributes to add"
              count={previewResult.nodeOpsWithAttributesCount}
              loading={detailsLoading}
              error={detailsError}
              onOpen={ensureDetails}
            >
              {nodesWithNewAttributes.map((op) => (
                <div
                  key={op.localName}
                  className="py-1.5 border-b border-dashed border-border/40 last:border-0"
                >
                  <div className="text-xs font-mono text-foreground">
                    {op.localName} <NodeTypeBadge type={op.nodeType} />
                  </div>
                  {op.action === "create" ? (
                    <div className="mt-0.5 pl-2 space-y-0.5">
                      {op.attributes.map(([k, vals]) => (
                        <div key={k} className="text-xs text-muted-foreground">
                          + {k}: {vals.join(", ")}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <AttributeChangesView changes={op.attributeChanges ?? []} />
                  )}
                </div>
              ))}
            </CollapsibleSection>

            <CollapsibleSection
              title="sources to add"
              count={previewResult.nodeOpsWithSourcesCount}
              loading={detailsLoading}
              error={detailsError}
              onOpen={ensureDetails}
            >
              {nodesWithNewSources.map((op) => (
                <div
                  key={op.localName}
                  className="py-1.5 border-b border-dashed border-border/40 last:border-0"
                >
                  <div className="text-xs font-mono text-foreground">
                    {op.localName} <NodeTypeBadge type={op.nodeType} />
                  </div>
                  <div className="mt-0.5 pl-2 space-y-0.5">
                    {(op.sourceChanges ?? []).map((s) => (
                      <div
                        key={s.name}
                        className="text-xs text-muted-foreground"
                      >
                        + {s.name}
                        {s.url ? ` (${s.url})` : ""}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </CollapsibleSection>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-4 py-3 border-t border-dashed border-border bg-card">
          <button
            type="button"
            onClick={onClose}
            className="text-xs border border-dashed border-border px-3 py-1.5 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors"
            data-ocid="publish_dialog.cancel_button"
          >
            cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading || noChanges}
            className="text-xs border border-dashed border-border px-3 py-1.5 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            data-ocid="publish_dialog.confirm_button"
          >
            {isLoading ? "working..." : isPublished ? "update" : "publish"}
          </button>
        </div>
      </div>
    </div>
  );
}
