import type { Certificate } from "../types/certificate";

function normalizePart(value?: string | null): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function certificateDedupeKey(cert: Pick<Certificate, "title" | "issuer">): string {
  return `${normalizePart(cert.title)}::${normalizePart(cert.issuer)}`;
}

export function dedupeCertificates<T extends Pick<Certificate, "title" | "issuer">>(
  certificates: readonly T[],
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const cert of certificates) {
    const key = certificateDedupeKey(cert);
    if (!key || key === "::" || seen.has(key)) continue;
    seen.add(key);
    result.push(cert);
  }
  return result;
}

export function findDuplicateCertificate<
  T extends { id?: string; title?: string | null; issuer?: string | null },
>(
  candidate: { id?: string; title?: string | null; issuer?: string | null },
  existing: readonly T[],
): T | undefined {
  const targetKey = certificateDedupeKey({
    title: candidate.title ?? "",
    issuer: candidate.issuer ?? "",
  });
  if (targetKey === "::") return undefined;
  return existing.find(
    (item) =>
      item.id !== candidate.id &&
      certificateDedupeKey({
        title: item.title ?? "",
        issuer: item.issuer ?? "",
      }) === targetKey,
  );
}
