import { useLocation } from "react-router-dom";
import { canRenderAdSlot } from "@/lib/adSlot";
import { ADS_ENABLED } from "@/lib/siteConfig";
import { useStudySettings } from "@/lib/studyApi";

export interface AdSlotProps {
  slotId: string;
  format?: "auto" | "rectangle" | "horizontal";
  minHeight?: number;
  wordCount?: number;
  isLoading?: boolean;
  isEmpty?: boolean;
  isNotFound?: boolean;
  className?: string;
}

function ActiveAdSlot({
  slotId,
  format = "auto",
  minHeight = 250,
  wordCount = 0,
  isLoading = false,
  isEmpty = false,
  isNotFound = false,
  className = "",
}: AdSlotProps) {
  const { pathname } = useLocation();
  const { data: settings } = useStudySettings();

  if (
    !canRenderAdSlot({
      dbAdsEnabled: settings?.ads_enabled,
      pathname,
      wordCount,
      isLoading,
      isEmpty,
      isNotFound,
    })
  ) {
    return null;
  }

  return (
    <aside
      aria-label="Advertisement"
      className={`my-6 rounded-xl border border-border/60 bg-muted/20 p-3 text-center ${className}`.trim()}
      style={{ minHeight }}
    >
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Advertisement
      </p>
      <ins
        className="adsbygoogle block"
        style={{ display: "block", minHeight: Math.max(90, minHeight - 36) }}
        data-ad-client="ca-pub-8996208740213790"
        data-ad-slot={slotId}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </aside>
  );
}

export default function AdSlot(props: AdSlotProps) {
  if (!ADS_ENABLED) return null;
  return <ActiveAdSlot {...props} />;
}
