import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getReleaseRepoConfig } from "@/config/releaseRepos";
import type { LatestRelease } from "@/utils/githubReleases";
import { Loader2 } from "lucide-react";

export type ReleaseCheckStatus = "loading" | "ready" | "error";

export interface ReleaseCheckOption {
  repo: string;
  status: ReleaseCheckStatus;
  release?: LatestRelease;
  error?: string;
}

interface CheckAvailableDialogProps {
  open: boolean;
  options: ReleaseCheckOption[];
  selected: Set<string>;
  onToggle: (repo: string, checked: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CheckAvailableDialog({
  open,
  options,
  selected,
  onToggle,
  onConfirm,
  onCancel,
}: CheckAvailableDialogProps) {
  const readyCount = options.filter(
    (option) => option.status === "ready" && option.release,
  ).length;
  const confirmDisabled = selected.size === 0 || readyCount === 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <DialogContent
        className="sm:max-w-lg font-mono"
        data-ocid="check_available.dialog"
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            check available
          </DialogTitle>
          <DialogDescription className="text-xs">
            Select the latest releases to import into the editor.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2 max-h-[320px] overflow-y-auto">
          {options.map((option) => {
            const release = option.release;
            const isReady = option.status === "ready" && !!release;
            const repoConfig = getReleaseRepoConfig(option.repo);
            const repoDisplayName = repoConfig?.displayName ?? option.repo;
            const rowTitle =
              repoConfig?.displayName && isReady && release
                ? `${repoDisplayName} (${release.tag})`
                : repoDisplayName;
            return (
              <div
                key={option.repo}
                className="flex items-start gap-3 border border-dashed border-border px-3 py-2.5"
                data-ocid={`check_available.row.${option.repo}`}
              >
                {option.status === "loading" ? (
                  <Loader2 className="size-4 mt-0.5 shrink-0 animate-spin text-muted-foreground" />
                ) : (
                  <Checkbox
                    id={`release-repo-${option.repo}`}
                    checked={isReady && selected.has(option.repo)}
                    disabled={!isReady}
                    onCheckedChange={(checked) =>
                      onToggle(option.repo, checked === true)
                    }
                    data-ocid={`check_available.checkbox.${option.repo}`}
                    className="mt-0.5 rounded-none border-dashed"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor={`release-repo-${option.repo}`}
                    className="block text-xs text-foreground break-words"
                  >
                    {rowTitle}
                  </label>
                  <p className="text-[10px] text-muted-foreground break-all">
                    {option.repo}
                  </p>
                  {option.status === "loading" && (
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      checking latest release…
                    </p>
                  )}
                  {option.status === "error" && (
                    <p className="text-[10px] text-destructive mt-0.5">
                      {option.error ?? "Could not check latest release"}
                    </p>
                  )}
                  {isReady && release && (
                    <p className="text-[10px] text-muted-foreground mt-0.5 break-all">
                      {release.zipName}
                      {release.zipSize > 0
                        ? ` · ${formatBytes(release.zipSize)}`
                        : ""}
                    </p>
                  )}
                  {isReady &&
                    release &&
                    (repoConfig?.links?.length ?? 0) > 0 && (
                      <div className="flex flex-col gap-0.5 mt-1">
                        {(repoConfig?.links ?? []).map((link) => (
                          <a
                            key={link.href}
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-muted-foreground hover:text-foreground underline underline-offset-2 w-fit"
                          >
                            {link.text}
                          </a>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            data-ocid="check_available.cancel_button"
          >
            cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onConfirm}
            disabled={confirmDisabled}
            data-ocid="check_available.confirm_button"
          >
            confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
