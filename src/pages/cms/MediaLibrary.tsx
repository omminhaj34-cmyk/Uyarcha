import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, FileImage, Grid2X2, List, Plus } from "lucide-react";
import { toast } from "sonner";
import { CmsConfirm, CmsEmpty, CmsError, CmsField, CmsHeading, CmsLoading, CmsPager, cmsInput, cmsPanel, type ConfirmDetails } from "@/components/cms/CmsControls";
import { MediaInlinePreview, UploadArea } from "@/components/cms/MediaControls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { bucketNames, cmsBuckets, cmsDate, cmsPageSize, deleteMedia, listMedia, publicMediaUrl, type CmsBucket, type MediaFile } from "@/lib/cmsApi";
import { useCmsAccess } from "@/lib/cmsAccess";
import { formatFileSize } from "@/lib/study";
import { requireData, requireRpcData } from "@/lib/studyApi";
import { supabase } from "@/lib/supabase";

async function copyLink(url: string) {
  try { await navigator.clipboard.writeText(url); toast.success("URL copied"); }
  catch { toast.error("Clipboard access is unavailable."); }
}

function LegacyLibrary() {
  const [bucket, setBucket] = useState("Image");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const result = useQuery({
    queryKey: ["cms-legacy-media", bucket, page, search],
    queryFn: async () => {
      const listing = await supabase.storage.from(bucket).list("", {
        limit: cmsPageSize + 1, offset: page * cmsPageSize, search, sortBy: { column: "name", order: "asc" },
      });
      if (bucket === "images" && listing.error?.message.toLowerCase() === "bucket not found") return [];
      return requireData(listing);
    },
  });
  return <div className="space-y-4">
    <div className={`${cmsPanel} grid gap-3 p-4 sm:grid-cols-2`}>
      <CmsField label="Search existing images"><Input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></CmsField>
      <CmsField label="Bucket"><select className={cmsInput} value={bucket} onChange={(event) => { setBucket(event.target.value); setPage(0); }}>
        <option>Image</option><option>images</option>
      </select></CmsField>
    </div>
    <p className="text-sm text-muted-foreground">Existing article, certificate, and job images can be opened or copied from here.</p>
    {result.isPending ? <CmsLoading /> : result.isError ? <CmsError error={result.error} retry={() => result.refetch()} /> : result.data.every((item) => !item.id) ? <CmsEmpty title="No existing images match" /> : (
      <ul className={`${cmsPanel} divide-y divide-border`}>
        {result.data.slice(0, cmsPageSize).filter((item) => item.id).map((item) => {
          const url = supabase.storage.from(bucket).getPublicUrl(item.name).data.publicUrl;
          return <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
            <a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-sm font-medium hover:underline">{item.name}</a>
            <Button size="sm" variant="outline" onClick={() => void copyLink(url)}>Copy URL</Button>
          </li>;
        })}
      </ul>
    )}
    <CmsPager page={page} hasNext={(result.data?.length ?? 0) > cmsPageSize} setPage={setPage} />
  </div>;
}

export default function MediaLibrary() {
  const { role } = useCmsAccess();
  const client = useQueryClient();
  const [bucket, setBucket] = useState<CmsBucket | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"grid" | "table" | "legacy">("grid");
  const [preview, setPreview] = useState<MediaFile | null>(null);
  const [replacement, setReplacement] = useState<MediaFile | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadBucket, setUploadBucket] = useState<CmsBucket>("blog-images");
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmDetails | null>(null);
  const assets = useQuery({ queryKey: ["cms-media", page, search, bucket], queryFn: () => listMedia(page, search, bucket), enabled: view !== "legacy" });
  const usage = useQuery({ queryKey: ["cms-media", "usage"], queryFn: async () => requireRpcData<{ files: number; bytes: number }>(await supabase.rpc("cms_media_usage")) });
  const canManageImages = role !== "contributor";
  const remove = useMutation({
    mutationFn: (id: string) => deleteMedia(id),
    onSuccess: () => {
      toast.success("File removed");
      setPage(0);
      void client.invalidateQueries({ queryKey: ["cms-media"] });
      void client.invalidateQueries({ queryKey: ["cms-activity"] });
    },
    onError: (error) => {
      toast.error(error.message);
      void client.invalidateQueries({ queryKey: ["cms-media"] });
    },
  });
  const files = assets.data?.slice(0, cmsPageSize) ?? [];

  function openUpload(asset?: MediaFile) {
    setReplacement(asset ?? null);
    setUploadBucket(asset?.bucket ?? (bucket || "blog-images"));
    setUploadOpen(true);
  }

  function confirmRemove(asset: MediaFile, replacing = false) {
    setConfirm({
      title: replacing ? "Remove the previous upload?" : "Delete this file?", label: "Delete file", dangerous: true,
      description: `${asset.name} can be deleted when no content references it.`,
      run: () => remove.mutate(asset.id),
    });
  }

  function actions(asset: MediaFile) {
    const url = publicMediaUrl(asset);
    return <div className="flex flex-wrap items-center gap-1">
      <Button size="sm" variant="ghost" disabled={asset.removal_pending} onClick={() => setPreview(asset)}>Preview</Button>
      {url && !asset.removal_pending && <Button size="sm" variant="ghost" onClick={() => void copyLink(url)}><Copy size={13} className="mr-1" /> Copy URL</Button>}
      {!asset.removal_pending && <Button size="sm" variant="ghost" onClick={() => openUpload(asset)}>Replace</Button>}
      <Button size="sm" variant="ghost" className="text-destructive" disabled={remove.isPending} onClick={() => confirmRemove(asset)}>
        {asset.removal_pending ? "Retry removal" : "Delete"}
      </Button>
    </div>;
  }

  return <div className="space-y-5">
    <CmsHeading title="Media library" description={usage.data ? `${usage.data.files.toLocaleString()} managed files · ${formatFileSize(usage.data.bytes)} stored` : "Manage website images."}
      action={canManageImages && <Button onClick={() => openUpload()}><Plus size={16} className="mr-2" /> Upload image</Button>} />
    {usage.error && <CmsError error={usage.error} retry={() => usage.refetch()} />}
    <div className="flex flex-wrap gap-2" aria-label="Media views">
      <Button variant={view === "grid" ? "default" : "outline"} aria-pressed={view === "grid"} onClick={() => setView("grid")}><Grid2X2 size={16} className="mr-2" /> Grid</Button>
      <Button variant={view === "table" ? "default" : "outline"} aria-pressed={view === "table"} onClick={() => setView("table")}><List size={16} className="mr-2" /> Table</Button>
      {role !== "contributor" && <Button variant={view === "legacy" ? "default" : "outline"} aria-pressed={view === "legacy"} onClick={() => setView("legacy")}>Existing images</Button>}
    </div>
    {view === "legacy" ? <LegacyLibrary /> : <>
      <div className={`${cmsPanel} grid gap-3 p-4 sm:grid-cols-2`}>
        <CmsField label="Search filename"><Input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></CmsField>
        <CmsField label="File category"><select className={cmsInput} value={bucket} onChange={(event) => { setBucket(event.target.value as CmsBucket | ""); setPage(0); }}>
          <option value="">All images</option>{cmsBuckets.map((id) => <option key={id} value={id}>{bucketNames[id]}</option>)}
        </select></CmsField>
      </div>
      {assets.isPending ? <CmsLoading /> : assets.isError ? <CmsError error={assets.error} retry={() => assets.refetch()} /> : !files.length ? <CmsEmpty title="No files found" /> : view === "grid" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {files.map((asset) => <article key={asset.id} className={`${cmsPanel} flex min-w-0 flex-col gap-3 p-4`}>
            <div className="flex h-24 items-center justify-center overflow-hidden rounded-lg bg-muted/50">
              {publicMediaUrl(asset) && !asset.removal_pending
                ? <img src={publicMediaUrl(asset)} loading="lazy" className="h-full w-full object-contain" alt="" />
                : <FileImage size={27} className="text-muted-foreground" />}
            </div>
            <h2 className="break-all text-sm font-semibold">{asset.name}</h2>
            <p className="mt-auto text-xs text-muted-foreground">{bucketNames[asset.bucket]} · {formatFileSize(asset.size)}{asset.removal_pending ? " · Removal pending" : ""}</p>
            {actions(asset)}
          </article>)}
        </div>
      ) : (
        <div className={`${cmsPanel} overflow-x-auto`}><table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/60 text-muted-foreground"><tr>{["Filename", "Type", "Size", "Uploaded", "Actions"].map((label) => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
          <tbody className="divide-y">{files.map((asset) => <tr key={asset.id}>
            <th scope="row" className="min-w-40 break-all p-3 font-medium">{asset.name}</th>
            <td className="p-3">{asset.mime_type}</td><td className="whitespace-nowrap p-3">{formatFileSize(asset.size)}</td>
            <td className="whitespace-nowrap p-3">{cmsDate(asset.created_at)}</td><td className="min-w-40 p-3">{actions(asset)}</td>
          </tr>)}</tbody>
        </table></div>
      )}
      <CmsPager page={page} hasNext={(assets.data?.length ?? 0) > cmsPageSize} setPage={setPage} />
    </>}
    <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{preview?.name}</DialogTitle>
          <DialogDescription>{preview && `${preview.mime_type} · ${formatFileSize(preview.size)} · ${cmsDate(preview.created_at)}`}</DialogDescription></DialogHeader>
        {preview && <MediaInlinePreview asset={preview} />}
      </DialogContent>
    </Dialog>
    <Dialog open={uploadOpen} onOpenChange={(open) => { if (!uploading) setUploadOpen(open); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{replacement ? "Upload a replacement" : "Upload media"}</DialogTitle>
          <DialogDescription>{replacement ? "The new file gets its own URL. Update linked content through its editor." : "Choose a category and select a file."}</DialogDescription></DialogHeader>
        <CmsField label="File category"><select className={cmsInput} disabled={Boolean(replacement) || uploading} value={uploadBucket} onChange={(event) => setUploadBucket(event.target.value as CmsBucket)}>
          {cmsBuckets.map((id) => <option key={id} value={id}>{bucketNames[id]}</option>)}
        </select></CmsField>
        <UploadArea key={uploadBucket} bucket={uploadBucket} busy={uploading}
          onBusy={setUploading} onUpload={() => {
            setUploadOpen(false);
            if (replacement) confirmRemove(replacement, true);
          }} />
      </DialogContent>
    </Dialog>
    <CmsConfirm details={confirm} close={() => setConfirm(null)} />
  </div>;
}
