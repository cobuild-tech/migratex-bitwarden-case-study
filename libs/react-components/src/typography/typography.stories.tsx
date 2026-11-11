import type { Meta } from "@storybook/react-vite";

import { attributesToProps, ng, Replace } from "../../.storybook/angular-dom";

import { Typography, typographyClasses, TypographyType } from "./typography";

export default {
  title: "Component Library/Typography",
  component: Typography,
} as Meta;

/** The `typography` and `classes` columns of the Angular story's rows, in order. */
const rows: [TypographyType, string?][] = [
  ["h1"],
  ["h2"],
  ["h3"],
  ["h4"],
  ["h5"],
  ["h6"],
  ["body1"],
  ["body1", "tw-font-medium"],
  ["body1", "tw-font-semibold"],
  ["body1", "tw-underline"],
  ["body2"],
  ["body2", "tw-font-medium"],
  ["body2", "tw-font-semibold"],
  ["body2", "tw-underline"],
  ["helper"],
  ["helper", "tw-font-medium"],
  ["helper", "tw-font-semibold"],
  ["helper", "tw-underline"],
  ["body1", "tw-font-mono tw-text-code"],
  ["body2", "tw-font-mono tw-text-code"],
  ["helper", "tw-font-mono tw-text-code"],
];

const without = (className: unknown, remove: string[]) =>
  String(className ?? "")
    .split(/\s+/)
    .filter((c) => c && !remove.includes(c))
    .join(" ");

/**
 * The table is `bit-table` (u11), taken from the Angular render. Every cell that the Angular story
 * styles with `bitTypography` is rebuilt with the React `Typography`, with the directive's classes
 * removed from the captured markup first.
 */
const replace: Replace = (el, children) => {
  const row = (el.closest("tr") as HTMLTableRowElement | null)?.sectionRowIndex ?? -1;
  if (el.localName === "div" && el.parentElement?.localName === "td" && row >= 0) {
    const [variant, classes] = rows[row];
    return (
      <Typography key="t" variant={variant} className={classes}>
        {children}
      </Typography>
    );
  }
  if (el.localName === "td" && el.hasAttribute("bittypography")) {
    const { className, ...props } = attributesToProps(el);
    return (
      <Typography
        key={(el as HTMLTableCellElement).cellIndex}
        {...props}
        as="td"
        variant="body2"
        className={without(className, typographyClasses("body2"))}
      >
        {children}
      </Typography>
    );
  }
  return undefined;
};

export const Default = {
  render: () => ng("component-library-typography--default", "bit-table", 0, replace),
};
