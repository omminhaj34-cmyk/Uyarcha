import type { CSSProperties, FC } from "react";

export interface AdSenseSlotProps {
  slotId?: string;
  format?: "auto" | "horizontal" | "rectangle" | "vertical";
  className?: string;
  style?: CSSProperties;
}

/**
 * Keep manual placements disabled during site review.
 * The shared HTML template loads AdSense once for ownership verification and Google's CMP.
 */
export const AdSenseSlot: FC<AdSenseSlotProps> = () => {
  return null;
};

export default AdSenseSlot;
