import { cloneElement, isValidElement, useId, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const cmsInput = "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
export const cmsPanel = "rounded-xl border border-border bg-card shadow-sm";

export function CmsHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function CmsField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const labelId = useId();
  const field = isValidElement<{ "aria-labelledby"?: string }>(children)
    ? cloneElement(children, { "aria-labelledby": children.props["aria-labelledby"] ?? labelId })
    : children;
  return <label className={cn("block min-w-0 space-y-1.5 text-sm font-medium", className)}><span id={labelId}>{label}</span>{field}</label>;
}

export function CmsEmpty({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className={cn(cmsPanel, "px-5 py-10 text-center")}>
      <FileQuestion aria-hidden="true" className="mx-auto mb-3 size-7 text-muted-foreground" />
      <p className="text-sm font-semibold">{title}</p>
      {detail && <p className="mt-1 text-sm text-muted-foreground">{detail}</p>}
    </div>
  );
}

export function CmsError({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-card p-4 text-sm">
      <p className="flex-1 text-destructive">{error instanceof Error ? error.message : "The request could not be completed."}</p>
      {retry && <Button variant="outline" size="sm" onClick={retry}>Retry</Button>}
    </div>
  );
}

export function CmsLoading() {
  return <div aria-busy="true" aria-label="Loading" className="space-y-3">
    <Skeleton className="h-12 w-full" />
    <Skeleton className="h-40 w-full" />
    <Skeleton className="h-20 w-full" />
  </div>;
}

export function CmsPager({ page, hasNext, setPage, label }: { page: number; hasNext: boolean; setPage: (page: number) => void; label?: string }) {
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <p>{label ?? `Page ${page + 1}`}</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
          <ChevronLeft size={15} aria-hidden="true" /> Previous
        </Button>
        <Button variant="outline" size="sm" disabled={!hasNext} onClick={() => setPage(page + 1)}>
          Next <ChevronRight size={15} aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

export interface ConfirmDetails {
  title: string; description: string; label: string; run: () => void; dangerous?: boolean;
}

export function CmsConfirm({ details, close }: { details: ConfirmDetails | null; close: () => void }) {
  return (
    <AlertDialog open={Boolean(details)} onOpenChange={(open) => { if (!open) close(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{details?.title}</AlertDialogTitle>
          <AlertDialogDescription>{details?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction className={details?.dangerous ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
            onClick={() => details?.run()}>{details?.label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

