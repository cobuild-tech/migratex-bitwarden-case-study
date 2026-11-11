import type { DetailedHTMLProps, HTMLAttributes } from "react";

/**
 * The Angular CL renders each component as a `bit-*` host element, and CL and app styles select on
 * those tags (`has-[+_bit-card]`, `[bit-layout_&]`, `[&_bit-svg]`, ...). The React ports render the
 * same tags so those selectors keep matching.
 */
type HostElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "bit-icon": HostElementProps;
      "bit-svg": HostElementProps;
      "bit-badge": HostElementProps;
      "bit-badge-list": HostElementProps;
      "bit-berry": HostElementProps;
      "bit-avatar": HostElementProps;
      "bit-spinner": HostElementProps;
      "bit-skeleton": HostElementProps;
      "bit-skeleton-text": HostElementProps;
      "bit-skeleton-group": HostElementProps;
      "bit-kbd": HostElementProps;
      "bit-hint": HostElementProps;
      "bit-progress-bar": HostElementProps;
      "bit-progress-bar-lockup": HostElementProps;
      "bit-status-lockup": HostElementProps;
      "bit-icon-tile": HostElementProps;
      "bit-base-card": HostElementProps;
      "bit-card": HostElementProps;
      "bit-card-content": HostElementProps;
      "bit-card-segmented": HostElementProps;
      "bit-section": HostElementProps;
      "bit-section-header": HostElementProps;
      "bit-container": HostElementProps;
      "bit-item": HostElementProps;
      "bit-item-action": HostElementProps;
      "bit-item-content": HostElementProps;
      "bit-item-group": HostElementProps;
      "bit-chip": HostElementProps;
      "bit-chip-content": HostElementProps;
      "bit-callout": HostElementProps;
      "bit-banner": HostElementProps;
      // u08 overlays
      "bit-tooltip": HostElementProps;
      "bit-menu": HostElementProps;
      "bit-menu-divider": HostElementProps;
      "bit-popover": HostElementProps;
      "bit-popover-panel": HostElementProps;
      "bit-popover-base": HostElementProps;
      "bit-popover-header": HostElementProps;
      "bit-popover-footer": HostElementProps;
      "bit-toast": HostElementProps;
      "bit-toast-container": HostElementProps;
      "bit-chip-filter": HostElementProps;
      "bit-chip-group": HostElementProps;
      "bit-badge-group": HostElementProps;
      // u06 forms
      "bit-form-field": HostElementProps;
      "bit-error": HostElementProps;
      "bit-error-summary": HostElementProps;
      "bit-label": HostElementProps;
      "bit-form-control": HostElementProps;
      "bit-form-control-card": HostElementProps;
      "bit-form-control-group": HostElementProps;
      "bit-radio-group": HostElementProps;
      "bit-radio-button": HostElementProps;
      "bit-switch": HostElementProps;
      "bit-search": HostElementProps;
      "bit-toggle-group": HostElementProps;
      "bit-toggle": HostElementProps;
      "bit-color-password": HostElementProps;
      "bit-file-name": HostElementProps;
      "bit-file-list": HostElementProps;
      "bit-file-upload": HostElementProps;
      "bit-file-dropzone": HostElementProps;
      // u07 selects
      "bit-select": HostElementProps;
      "bit-multi-select": HostElementProps;
      "bit-option": HostElementProps;
      // u09 dialogs
      "bit-dialog": HostElementProps;
      // u10 layout and navigation
      "bit-tab-group": HostElementProps;
      "bit-tab-header": HostElementProps;
      "bit-tab-body": HostElementProps;
      "bit-tab-nav-bar": HostElementProps;
      "bit-tab-link": HostElementProps;
      "bit-breadcrumbs": HostElementProps;
      "bit-stepper": HostElementProps;
      "bit-accordion": HostElementProps;
      "bit-accordion-group": HostElementProps;
      "bit-disclosure": HostElementProps;
      "bit-side-nav": HostElementProps;
      "bit-nav-item": HostElementProps;
      "bit-nav-group": HostElementProps;
      "bit-nav-section": HostElementProps;
      "bit-nav-section-empty": HostElementProps;
      "bit-nav-divider": HostElementProps;
      "bit-nav-logo": HostElementProps;
      "bit-layout": HostElementProps;
      "bit-page": HostElementProps;
      "bit-header": HostElementProps;
      "bit-landing-layout": HostElementProps;
      "bit-landing-header": HostElementProps;
      "bit-landing-content": HostElementProps;
      "bit-landing-hero": HostElementProps;
      "bit-landing-card": HostElementProps;
      "bit-landing-footer": HostElementProps;
      "auth-anon-layout": HostElementProps;
      // u11 tables, filters, and bulk actions
      "bit-table": HostElementProps;
      "bit-table-scroll": HostElementProps;
      "bit-table-v2": HostElementProps;
      "bit-table-paginator": HostElementProps;
      "bit-table-toolbar": HostElementProps;
      "bit-filter-menu": HostElementProps;
      "bit-filter-toggle": HostElementProps;
      "bit-filter-divider": HostElementProps;
      "bit-bulk-actions-bar": HostElementProps;
    }
  }
}

export {};

/** Attributes a consumer can put on a component's host element, as with an Angular host. */
export type HostAttributes = Omit<
  HTMLAttributes<HTMLElement>,
  "children" | "title" | "color" | "content" | "dangerouslySetInnerHTML"
>;
