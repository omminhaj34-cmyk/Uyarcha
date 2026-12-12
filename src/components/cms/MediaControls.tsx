import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { CmsError } from "@/components/cms/CmsControls";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { publicMediaUrl, uploadMedia, type CmsBucket, type MediaFile } from "@/lib/cmsApi";

export function UploadArea({ bucket, busy, onBusy, onUpload }: {
  bucket: CmsBucket; busy: boolean; onBusy: (busy: boolean) => void;
  onUpload: (asset: MediaFile) => void;
}) {
  const id = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const client = useQueryClient();
  async function send(file?: File) {
    if (!file || busy) return;
    onBusy(true);
    setUploading(true);
    setError(null);
    setProgress(0);
    try {
      const asset = await uploadMedia(file, bucket, setProgress);
      void client.invalidateQueries({ queryKey: ["cms-media"] });
      onUpload(asset);
      toast.success("File uploaded");
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error("Upload failed."));
    } finally {
      if (id.current) id.current.value = "";
      setUploading(false);
      setProgress(null);
      onBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className={`flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-5 text-center ${over ? "border-ring bg-accent/10" : "border-border bg-muted/30"}`}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); void send(event.dataTransfer.files[0]); }}>
        <UploadCloud aria-hidden="true" className="size-6 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Drop a JPEG, PNG, WebP, or GIF up to 5 MB</p>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => id.current?.click()}>Choose file</Button>
        <input ref={id} type="file" tabIndex={-1} className="sr-only" aria-label="Choose image"
          disabled={busy} accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(event) => void send(event.target.files?.[0])} />
      </div>
      {uploading && <div className="space-y-1" aria-live="polite">
        <p className="text-xs text-muted-foreground">{progress === 99 ? "Validating and registering file…" : `Uploading ${progress ?? 0}%`}</p>
        <Progress value={progress} aria-label="Upload progress" />
      </div>}
      {error && <CmsError error={error} />}
    </div>
  );
}

export function MediaInlinePreview({ asset }: { asset: MediaFile }) {
  const url = publicMediaUrl(asset);
  return (
    <div className="space-y-2">
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold underline">
        Open in a new tab <ExternalLink size={13} aria-hidden="true" />
      </a>
      <img src={url} referrerPolicy="no-referrer" alt={asset.name} className="max-h-[54vh] max-w-full rounded-lg object-contain" />
    </div>
  );
}
