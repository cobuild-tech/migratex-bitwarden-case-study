import { createElement, CSSProperties, ReactElement, ReactNode } from "react";

import captured from "./angular-dom.json";

/**
 * Story-only stand-ins for CL pieces that aren't ported yet (buttons, icon buttons, chips, links,
 * labels, the table). `scripts/capture-angular-dom.mjs` records their rendered DOM from the Angular
 * Storybook, and this rebuilds it as React elements with no wrapper, so host-tag selectors such as
 * `has-[>button[bitIconButton]]` see the same tree. Replace each use once its unit ports the
 * component (u05 buttons/links/chips, u06 label, u11 table).
 */
type Captured = Record<string, Record<string, string[]>>;

export type Replace = (el: Element, children: ReactNode[]) => ReactNode | undefined;

const RENAMED: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  tabindex: "tabIndex",
  readonly: "readOnly",
  colspan: "colSpan",
  rowspan: "rowSpan",
};
const BOOLEAN = new Set(["disabled", "hidden", "checked", "readonly"]);

function styleObject(style: string): CSSProperties {
  const result: Record<string, string> = {};
  for (const decl of style.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) {
      continue;
    }
    const name = decl.slice(0, i).trim();
    const key = name.startsWith("--") ? name : name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    result[key] = decl.slice(i + 1).trim();
  }
  return result as CSSProperties;
}

export function attributesToProps(el: Element): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const { name, value } of Array.from(el.attributes)) {
    if (name === "style") {
      props.style = styleObject(value);
    } else if (BOOLEAN.has(name)) {
      props[RENAMED[name] ?? name] = true;
    } else {
      props[RENAMED[name] ?? name] = value;
    }
  }
  return props;
}

function convert(node: Node, key: number, replace?: Replace): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }
  const el = node as Element;
  const children = Array.from(el.childNodes).map((child, i) => convert(child, i, replace));
  const replaced = replace?.(el, children);
  if (replaced !== undefined) {
    return replaced;
  }
  const tag = el.namespaceURI === "http://www.w3.org/2000/svg" ? el.tagName : el.localName;
  return createElement(tag, { key, ...attributesToProps(el) }, ...children);
}

export function htmlToReact(html: string, replace?: Replace): ReactNode {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  const nodes = Array.from(template.content.childNodes).map((n, i) => convert(n, i, replace));
  return nodes.length === 1 ? nodes[0] : nodes;
}

/** The `index`-th element matching `selector` in the Angular story `storyId`, as React. */
export function ng(storyId: string, selector: string, index = 0, replace?: Replace): ReactElement {
  const html = (captured as Captured)[storyId]?.[selector]?.[index];
  if (html == null) {
    throw new Error(`No captured Angular DOM for ${storyId} ${selector}[${index}]`);
  }
  return htmlToReact(html, replace) as ReactElement;
}
