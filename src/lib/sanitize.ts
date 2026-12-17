import DOMPurify, { type WindowLike } from "dompurify";
import { normalizeQuillHtml } from "../../shared/normalizeQuillHtml";

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "span", "hr",
  "ul", "ol", "li",
  "a",
  "img",
  "blockquote",
  "code", "pre",
  "b", "strong",
  "i", "em",
  "u"
];

const ALLOWED_ATTR = [
  "href", "title", "target", "rel",
  "src", "alt", "width", "height", "class"
];

let purifier = DOMPurify;

function secureLinks(instance: typeof DOMPurify) {
  instance.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A" && node.getAttribute("href")) {
      node.setAttribute("rel", "noopener noreferrer");

      if (!node.getAttribute("target")) {
        node.setAttribute("target", "_blank");
      }
    }
  });
}

if (DOMPurify.isSupported) {
  secureLinks(DOMPurify);
}

export function configurePrerenderSanitizer(window: WindowLike) {
  purifier = DOMPurify(window);
  secureLinks(purifier);
}

/**
 * Normalizes Quill editor markup and sanitizes rich text
 * while preserving supported typography and media elements.
 */
export function sanitizeArticleContent(
  dirtyHtml: string | null | undefined
): string {
  if (!dirtyHtml) return "";

  const normalizedHtml = normalizeQuillHtml(dirtyHtml);

  return purifier.sanitize(normalizedHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ADD_ATTR: ["target", "rel"],
  });
}

export function articleText(
  html: string | null | undefined
): string {
  const spacedHtml = (html || "").replace(
    /<\/(?:p|div|h[1-6]|li|blockquote|pre)\s*>|<br\s*\/?>/gi,
    "$& "
  );

  const body = purifier.sanitize(spacedHtml, {
    ALLOWED_TAGS: [],
    RETURN_DOM: true
  });

  return (body.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}
