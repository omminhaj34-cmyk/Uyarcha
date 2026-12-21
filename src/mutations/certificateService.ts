import { supabase } from "@/lib/supabase";
import type { Certificate } from "@/types/certificate";
import type { TablesInsert } from "@/types/database.generated";
import { uploadImage } from "@/lib/publishService";
import { isValidPrice, DEFAULT_CURRENCY } from "@/lib/currency";
import { findDuplicateCertificate } from "@/lib/certificates";

function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function assertUniqueCertificate(
  candidate: { id?: string; title: string; issuer: string },
  existingCertificates?: readonly Pick<Certificate, "id" | "title" | "issuer">[],
) {
  if (existingCertificates) {
    if (findDuplicateCertificate(candidate, existingCertificates)) {
      throw new Error("A certificate with this title and issuer already exists.");
    }
    return;
  }

  const probe = supabase.from("certificates").select("id,title,issuer") as unknown as {
    ilike?: (column: string, pattern: string) => {
      ilike?: (column: string, pattern: string) => Promise<{
        data: Array<Pick<Certificate, "id" | "title" | "issuer">> | null;
        error: { message: string } | null;
      }>;
    };
  };

  if (typeof probe.ilike !== "function") {
    return;
  }

  const second = probe.ilike("title", escapeIlike(candidate.title.trim()));
  if (!second || typeof second.ilike !== "function") {
    return;
  }

  const { data, error } = await second.ilike("issuer", escapeIlike(candidate.issuer.trim()));
  if (!error && Array.isArray(data) && findDuplicateCertificate(candidate, data)) {
    throw new Error("A certificate with this title and issuer already exists.");
  }
}

export async function saveCertificate(
  data: Partial<Certificate>,
  imageFile?: File | null,
  existingCertificates?: readonly Pick<Certificate, "id" | "title" | "issuer">[],
) {
  try {
    // 1. Validation
    if (!data.title?.trim()) {
      throw new Error("Certificate title is required.");
    }
    if (!data.issuer?.trim()) {
      throw new Error("Certificate issuer is required.");
    }

    await assertUniqueCertificate(
      { id: data.id, title: data.title, issuer: data.issuer },
      existingCertificates,
    );

    const pricingType = data.pricing_type === "paid" ? "paid" : "free";

    let cleanPrice: number | null = null;
    if (pricingType === "paid") {
      if (!isValidPrice(data.price)) {
        throw new Error("A valid positive price greater than 0 is required for paid certificates.");
      }
      cleanPrice = Number(data.price);
    } else {
      cleanPrice = null;
    }

    // 2. Image upload if new file provided
    let imageUrl = data.image || "";
    if (imageFile) {
      imageUrl = await uploadImage(imageFile, "certificate-images");
    }

    // 3. Prepare payload
    const payload: TablesInsert<"certificates"> = {
      title: data.title.trim(),
      issuer: data.issuer.trim(),
      description: data.description || "",
      verify_url: data.verify_url || "",
      issue_date: data.issue_date || null,
      pricing_type: pricingType,
      price: cleanPrice,
      currency: data.currency || DEFAULT_CURRENCY,
    };

    if (imageUrl) {
      payload.image = imageUrl;
    }

    const isUpdate = !!data.id;

    if (!isUpdate) {
      payload.created_at = new Date().toISOString();
      const { data: result, error } = await supabase
        .from("certificates")
        .insert([payload])
        .select()
        .single();

      if (error) {
        if (error.code === "42703" || error.message?.includes("pricing_type")) {
          throw new Error(
            "Database table missing pricing columns. Please run migration 20261015000001_add_pricing_to_certificates.sql in your Supabase SQL editor."
          );
        }
        throw error;
      }
      return { success: true, data: result };
    } else {
      const { data: result, error } = await supabase
        .from("certificates")
        .update(payload)
        .eq("id", data.id)
        .select()
        .single();

      if (error) {
        if (error.code === "42703" || error.message?.includes("pricing_type")) {
          throw new Error(
            "Database table missing pricing columns. Please run migration 20261015000001_add_pricing_to_certificates.sql in your Supabase SQL editor."
          );
        }
        throw error;
      }
      return { success: true, data: result };
    }
  } catch (err: any) {
    console.error("Certificate Save Error:", err);
    return { success: false, message: err.message || "Failed to save certificate." };
  }
}

export async function deleteCertificate(id: string) {
  try {
    const { error } = await supabase.from("certificates").delete().eq("id", id).select("id").single();
    if (error) throw error;
  } catch (err: any) {
    console.error("Delete error:", err);
    throw new Error(err.message || "Failed to delete certificate.");
  }
}
