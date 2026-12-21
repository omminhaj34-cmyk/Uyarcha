import { sanitizeArticleContent } from "./sanitize";
import { demoteTopLevelHeadings } from "../../shared/demoteHeading";

export type RichTextResult =
  | {
      success: true;
      html: string;
    }
  | {
      success: false;
      error: string;
    };

export function safeRichText(
  content: string | null | undefined
): RichTextResult {
  try {
    return {
      success: true,
      html: demoteTopLevelHeadings(sanitizeArticleContent(content ?? "")),
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "";

    if (message.includes("size limit exceeded")) {
      return {
        success: false,
        error:
          "Content is too large. Reduce the amount of text or embedded content and try again.",
      };
    }

    if (message.includes("nesting limit exceeded")) {
      return {
        success: false,
        error:
          "Content contains too many nested elements. Simplify the formatting and try again.",
      };
    }

    return {
      success: false,
      error:
        "Unable to process the rich text content safely.",
    };
  }
}