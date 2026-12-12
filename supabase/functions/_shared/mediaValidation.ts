export const cmsBuckets = ["blog-images", "certificate-images", "company-logos"] as const;
export type CmsBucket = typeof cmsBuckets[number];
export const imageBytesLimit = 5 * 1024 * 1024;

export function detectMediaType(bytes: Uint8Array) {
  const matches = (signature: number[], offset = 0) => signature.every((value, index) => bytes[index + offset] === value);
  if (matches([137, 80, 78, 71, 13, 10, 26, 10])) return { mime: "image/png", extension: "png" };
  if (matches([255, 216, 255])) return { mime: "image/jpeg", extension: "jpg" };
  if (matches([82, 73, 70, 70]) && matches([87, 69, 66, 80], 8)) return { mime: "image/webp", extension: "webp" };
  if (matches([71, 73, 70, 56, 55, 97]) || matches([71, 73, 70, 56, 57, 97])) return { mime: "image/gif", extension: "gif" };
  return null;
}
