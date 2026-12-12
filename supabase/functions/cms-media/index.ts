import { cmsActor, cmsCors, cmsService } from "../_shared/cmsAuth.ts";
import { cmsBuckets, detectMediaType, imageBytesLimit, type CmsBucket } from "../_shared/mediaValidation.ts";

class MediaError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function readUpload(request: Request, limit: number) {
  if (!request.body) throw new MediaError(400, "A file is required.");
  if (Number(request.headers.get("content-length")) > limit) throw new MediaError(413, "The file exceeds the upload limit.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new MediaError(413, "The file exceeds the upload limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const file = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    file.set(chunk, position);
    position += chunk.byteLength;
  }
  return file;
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

Deno.serve(async (request) => {
  const headers = cmsCors(request);
  if (!headers) return new Response(null, { status: 403 });
  if (request.method === "OPTIONS") return new Response(null, { headers });
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { headers, status });

  try {
    if (!["POST", "DELETE"].includes(request.method)) return reply({ message: "Method is unavailable." }, 405);
    const actor = await cmsActor(request);
    if (!actor) return reply({ message: "Sign in to the CMS and complete MFA." }, 401);
    const params = new URL(request.url).searchParams;
    const service = cmsService();

    if (request.method === "DELETE") {
      const id = params.get("id") || "";
      if (!uuid.test(id)) return reply({ message: "Choose a valid upload." }, 400);
      const claim = await service.rpc("cms_claim_media", { p_id: id, p_actor: actor.id });
      if (claim.error) return reply({ message: claim.error.message }, claim.error.code === "23503" ? 409 : 403);
      const asset = Array.isArray(claim.data) ? claim.data[0] : claim.data;
      if (!asset?.id) return reply({ removed: true });
      const storage = await service.storage.from(asset.bucket).remove([asset.path]);
      if (storage.error) throw new MediaError(503, "Storage deletion failed. Retry this pending removal.");
      const deleted = await service.rpc("cms_finish_media_removal", { p_id: id, p_actor: actor.id });
      if (deleted.error) throw new MediaError(503, "The file was removed. Retry to clear the pending record.");
      return reply({ removed: true });
    }

    const bucket = params.get("bucket") as CmsBucket;
    if (!cmsBuckets.includes(bucket)) return reply({ message: "Choose a supported media bucket." }, 400);
    if (actor.role === "contributor") return reply({ message: "This upload requires an Editor." }, 403);
    const name = (params.get("name") || "").trim();
    if (!name || name.length > 255 || /[\u0000-\u001f\u007f]/.test(name)) return reply({ message: "Choose a valid filename." }, 400);
    const id = crypto.randomUUID();
    const file = await readUpload(request, imageBytesLimit);
    const detected = detectMediaType(file);
    if (!detected) return reply({ message: "Upload a JPEG, PNG, WebP, or GIF image." }, 415);
    const path = `uploads/${id}.${detected.extension}`;
    const upload = await service.storage.from(bucket).upload(path, file, {
      contentType: detected.mime, cacheControl: "180", upsert: false,
    });
    if (upload.error) throw new MediaError(503, "Storage could not accept this upload. Try again.");
    const record = await service.from("media_files").insert({
      id, bucket, path, name, mime_type: detected.mime, size: file.byteLength, uploaded_by: actor.id,
    }).select("*").single();
    if (record.error) {
      const cleanup = await service.storage.from(bucket).remove([path]);
      if (cleanup.error) console.error("CMS orphaned upload", id);
      throw new MediaError(503, "The upload could not be registered.");
    }
    return reply(record.data, 201);
  } catch (error) {
    if (error instanceof MediaError) return reply({ message: error.message }, error.status);
    console.error("CMS media request failed", error instanceof Error ? error.name : "unknown");
    return reply({ message: "The media service is temporarily unavailable." }, 503);
  }
});
