import {
  html,
  parseFragment,
  serialize,
  defaultTreeAdapter as adapter,
} from "parse5";

import type { DefaultTreeAdapterMap } from "parse5";

type Element = DefaultTreeAdapterMap["element"];
type Parent = DefaultTreeAdapterMap["parentNode"];
type Child = DefaultTreeAdapterMap["childNode"];

type ListType = "ul" | "ol";

type ListLevel = {
  list: Element;
  type: ListType;
  lastItem?: Element;
};

const HTML_NAMESPACE = html.NS.HTML;

const MAX_HTML_LENGTH = 500_000;
const MAX_DEPTH = 100;
const MAX_LIST_INDENT = 8;

// ========================================
// Element utilities
// ========================================

function isElement(node: Child): node is Element {
  return "tagName" in node;
}

function attribute(
  node: Element,
  name: string
): string | undefined {
  return node.attrs.find(
    attr => attr.name === name && !attr.namespace
  )?.value;
}

function classNames(node: Element): string[] {
  return (attribute(node, "class") || "")
    .split(/\s+/)
    .filter(Boolean);
}

function hasClass(
  node: Element,
  className: string
): boolean {
  return classNames(node).includes(className);
}

// ========================================
// List indentation
// ========================================

function getIndent(node: Element): number {
  for (const className of classNames(node)) {
    const match = /^ql-indent-([1-8])$/.exec(className);

    if (match) {
      return Math.min(
        Number(match[1]),
        MAX_LIST_INDENT
      );
    }
  }

  return 0;
}

function removeListFormatting(node: Element): void {
  node.attrs = node.attrs.filter(
    attr => attr.name !== "data-list"
  );

  const classAttribute = node.attrs.find(
    attr => attr.name === "class" && !attr.namespace
  );

  if (classAttribute) {
    const remaining = classAttribute.value
      .split(/\s+/)
      .filter(
        value =>
          value &&
          !/^ql-indent-\d+$/.test(value)
      );

    if (remaining.length) {
      classAttribute.value = remaining.join(" ");
    } else {
      node.attrs = node.attrs.filter(
        attr => attr !== classAttribute
      );
    }
  }
}

function createElement(tag: ListType): Element {
  return adapter.createElement(
    tag,
    HTML_NAMESPACE,
    []
  );
}

function getListType(
  item: Element,
  originalList: Element
): ListType {
  const listType = attribute(item, "data-list");

  if (
    listType === "bullet" ||
    listType === "checked" ||
    listType === "unchecked"
  ) {
    return "ul";
  }

  if (listType === "ordered") {
    return "ol";
  }

  return originalList.tagName === "ul"
    ? "ul"
    : "ol";
}

// ========================================
// Checklist normalization
// ========================================

function normalizeChecklistItem(
  item: Element
): void {
  const state = attribute(item, "data-list");

  if (
    state !== "checked" &&
    state !== "unchecked"
  ) {
    return;
  }

  const marker =
    state === "checked" ? "☑ " : "☐ ";

  const firstChild = item.childNodes[0];

  // Insert a static text marker before the
  // original checklist content.
  if (firstChild) {
    adapter.insertTextBefore(
      item,
      marker,
      firstChild
    );
  } else {
    adapter.insertText(item, marker);
  }
}

// ========================================
// Nested list normalization
// ========================================

function normalizeList(list: Element): void {
  const parent = list.parentNode;

  if (!parent) return;

  const items = list.childNodes.filter(
    (node): node is Element =>
      isElement(node) &&
      node.namespaceURI === HTML_NAMESPACE &&
      node.tagName === "li"
  );

  if (!items.length) return;

  const hasQuillFormatting = items.some(
    item => attribute(item, "data-list") !== undefined
  );

  if (!hasQuillFormatting) return;

  const unexpectedContent = list.childNodes.some(node => {
    if (isElement(node)) {
      return (
        node.namespaceURI !== HTML_NAMESPACE ||
        node.tagName !== "li"
      );
    }

    return "value" in node && node.value.trim() !== "";
  });

  if (unexpectedContent) return;

  const levels: ListLevel[] = [];

  for (const item of items) {
    const type = getListType(item, list);

    // Clamp skipped indentation levels.
    let depth = Math.min(
      getIndent(item),
      levels.length
    );

    while (
      depth > 0 &&
      !levels[depth - 1]?.lastItem
    ) {
      depth--;
    }

    // Remove references to deeper list levels.
    levels.length = Math.min(
      levels.length,
      depth + 1
    );

    let level = levels[depth];

    if (!level || level.type !== type) {
      const newList = createElement(type);

      if (depth === 0) {
        adapter.insertBefore(
          parent,
          newList,
          list
        );
      } else {
        const parentItem =
          levels[depth - 1].lastItem!;

        adapter.appendChild(
          parentItem,
          newList
        );
      }

      level = {
        list: newList,
        type,
      };

      levels[depth] = level;
    }

    // Preserve checklist state before removing
    // internal Quill formatting attributes.
    normalizeChecklistItem(item);

    removeListFormatting(item);

    adapter.detachNode(item);

    adapter.appendChild(
      level.list,
      item
    );

    level.lastItem = item;
  }

  adapter.detachNode(list);
}

// ========================================
// Code-block normalization
// ========================================

function normalizeCodeBlock(container: Element): void {
  const parent = container.parentNode;

  if (!parent) return;

  if (
    container.tagName !== "div" ||
    !hasClass(container, "ql-code-block-container")
  ) {
    return;
  }

  const lines: string[] = [];

  for (const child of container.childNodes) {
    if (!isElement(child)) {
      if (
        "value" in child &&
        child.value.trim() !== ""
      ) {
        return;
      }

      continue;
    }

    if (
      child.namespaceURI !== HTML_NAMESPACE ||
      child.tagName !== "div" ||
      !hasClass(child, "ql-code-block")
    ) {
      return;
    }

    let line = "";

    for (const part of child.childNodes) {
      if (adapter.isTextNode(part)) {
        line += part.value;
        continue;
      }

      // Quill represents an empty code line
      // using a single BR element.
      if (
        isElement(part) &&
        part.namespaceURI === HTML_NAMESPACE &&
        part.tagName === "br" &&
        child.childNodes.length === 1
      ) {
        continue;
      }

      // Unexpected markup must remain subject
      // to downstream HTML sanitization.
      return;
    }

    lines.push(line);
  }

  if (!lines.length) return;

  const pre = adapter.createElement(
    "pre",
    HTML_NAMESPACE,
    []
  );

  const code = adapter.createElement(
    "code",
    HTML_NAMESPACE,
    []
  );

  // Insert code as text, not executable HTML.
  adapter.insertText(
    code,
    lines.join("\n")
  );

  adapter.appendChild(
    pre,
    code
  );

  adapter.insertBefore(
    parent,
    pre,
    container
  );

  adapter.detachNode(container);
}

// ========================================
// HTML tree normalization
// ========================================

function normalizeTree(
  parent: Parent,
  depth = 0
): void {
  if (depth > MAX_DEPTH) {
    throw new Error(
      "Article HTML nesting limit exceeded"
    );
  }

  for (const node of [...parent.childNodes]) {
    if (!isElement(node)) {
      continue;
    }

    if (node.namespaceURI !== HTML_NAMESPACE) {
      continue;
    }

    // Remove empty internal Quill UI elements.
    if (
      node.tagName === "span" &&
      hasClass(node, "ql-ui") &&
      attribute(node, "contenteditable") === "false" &&
      node.childNodes.length === 0
    ) {
      adapter.detachNode(node);
      continue;
    }

    // Normalize child elements first.
    normalizeTree(node, depth + 1);

    // Convert Quill code blocks.
    if (
      node.tagName === "div" &&
      hasClass(node, "ql-code-block-container")
    ) {
      normalizeCodeBlock(node);
      continue;
    }

    // Convert Quill lists and checklists.
    if (
      node.tagName === "ol" ||
      node.tagName === "ul"
    ) {
      normalizeList(node);
    }
  }
}

// ========================================
// Resource-limit verification
// ========================================

function verifyDepth(
  parent: Parent,
  depth = 0
): void {
  if (depth > MAX_DEPTH) {
    throw new Error(
      "Article HTML nesting limit exceeded"
    );
  }

  for (const node of parent.childNodes) {
    if (isElement(node)) {
      verifyDepth(node, depth + 1);
    }
  }
}

// ========================================
// Public normalization function
// ========================================

export function normalizeQuillHtml(
  html: string | null | undefined
): string {
  if (!html) return "";

  if (html.length > MAX_HTML_LENGTH) {
    throw new Error(
      "Article HTML size limit exceeded"
    );
  }

  const fragment = parseFragment(html);

  normalizeTree(fragment);

  verifyDepth(fragment);

  const normalized = serialize(fragment);

  if (normalized.length > MAX_HTML_LENGTH) {
    throw new Error(
      "Article HTML size limit exceeded"
    );
  }

  return normalized;
}