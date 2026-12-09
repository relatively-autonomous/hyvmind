import { FolderPlus, Upload } from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface GettingStartedProps {
  onCreate: () => void;
  onImport: () => void;
}

// ---------------------------------------------------------------------------
// GettingStarted
// ---------------------------------------------------------------------------

export function GettingStarted({ onCreate, onImport }: GettingStartedProps) {
  return (
    <div
      className="flex-1 flex flex-col items-center justify-center gap-5 bg-background p-8 font-mono"
      data-ocid="getting_started.panel"
    >
      <div className="w-14 h-14 border border-dashed border-border flex items-center justify-center">
        <FolderPlus
          className="w-7 h-7 text-muted-foreground"
          strokeWidth={1.5}
        />
      </div>

      <div className="text-center space-y-2 max-w-sm">
        <h2 className="text-sm font-semibold text-foreground">
          Create your first curation
        </h2>
        <p className="text-xs text-muted-foreground leading-relaxed">
          A curation holds swarms, locations and law tokens. Start from scratch
          or import a folder of markdown files.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={onCreate}
          data-ocid="getting_started.create_button"
          className="flex items-center gap-2 border border-dashed border-border px-3 py-1.5 text-xs text-foreground hover:border-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
        >
          <FolderPlus size={13} />
          new curation
        </button>
        <button
          type="button"
          onClick={onImport}
          data-ocid="getting_started.import_button"
          className="flex items-center gap-2 border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
        >
          <Upload size={13} />
          import zip
        </button>
      </div>
    </div>
  );
}
