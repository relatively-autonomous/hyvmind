import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface ImportConflictInfo {
  folderName: string;
  sourceLabel: string;
}

interface ImportConflictDialogProps {
  conflict: ImportConflictInfo | null;
  onMerge: () => void;
  onReplace: () => void;
  onSkip: () => void;
}

export function ImportConflictDialog({
  conflict,
  onMerge,
  onReplace,
  onSkip,
}: ImportConflictDialogProps) {
  if (!conflict) return null;

  return (
    <Dialog
      open={!!conflict}
      onOpenChange={(isOpen) => {
        if (!isOpen) onSkip();
      }}
    >
      <DialogContent
        className="sm:max-w-md font-mono"
        showCloseButton={false}
        data-ocid="import_conflict.dialog"
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            folder already exists
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            <span className="text-foreground font-medium">
              {conflict.folderName}
            </span>{" "}
            from {conflict.sourceLabel} already exists in the editor. Merge the
            release into it or replace it?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSkip}
            data-ocid="import_conflict.skip_button"
          >
            skip
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReplace}
            data-ocid="import_conflict.replace_button"
          >
            replace
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onMerge}
            data-ocid="import_conflict.merge_button"
          >
            merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
