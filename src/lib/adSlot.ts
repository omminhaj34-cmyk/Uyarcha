import { pageAllowsAdSense } from "@/lib/seo";
import { areAdSlotsEnabled } from "@/lib/siteConfig";

export function canRenderAdSlot(params: {
  dbAdsEnabled?: boolean | null;
  pathname: string;
  wordCount?: number;
  isLoading?: boolean;
  isEmpty?: boolean;
  isNotFound?: boolean;
}): boolean {
  if (!areAdSlotsEnabled(params.dbAdsEnabled)) return false;
  if (params.isLoading || params.isEmpty || params.isNotFound) return false;
  if ((params.wordCount ?? 0) < 600) return false;
  return pageAllowsAdSense(params.pathname);
}
