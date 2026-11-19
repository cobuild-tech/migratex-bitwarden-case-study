import { ANON_LAYOUT_DEFAULTS } from "@bitwarden/components";

import { resolveAnonLayout } from "./anon-layout-data";

const translate = (value: string | { key: string; placeholders?: (string | number)[] }) =>
  typeof value === "string" ? value : `${value.key}:${(value.placeholders ?? []).join(",")}`;

describe("resolveAnonLayout", () => {
  it("falls back to the defaults, with no title, subtitle or icon, for empty route data", () => {
    expect(resolveAnonLayout({}, {}, translate)).toEqual({
      title: null,
      subtitle: null,
      icon: null,
      showReadonlyHostname: ANON_LAYOUT_DEFAULTS.showReadonlyHostname,
      maxWidth: ANON_LAYOUT_DEFAULTS.maxWidth,
      hideCardWrapper: ANON_LAYOUT_DEFAULTS.hideCardWrapper,
      hideBackgroundIllustration: ANON_LAYOUT_DEFAULTS.hideBackgroundIllustration,
      hidePageIcon: ANON_LAYOUT_DEFAULTS.hidePageIcon,
      contentVerticalPadding: ANON_LAYOUT_DEFAULTS.contentVerticalPadding,
      footerVerticalPadding: ANON_LAYOUT_DEFAULTS.footerVerticalPadding,
      heroTextAlignment: ANON_LAYOUT_DEFAULTS.heroTextAlignment,
      secondaryContentLocation: ANON_LAYOUT_DEFAULTS.secondaryContentLocation,
    });
  });

  it("passes plain strings through and translates Translation objects", () => {
    const resolved = resolveAnonLayout(
      { pageTitle: "Acme", pageSubtitle: { key: "emailIs", placeholders: ["a@b.c"] } },
      {},
      translate,
    );
    expect(resolved.title).toBe("Acme");
    expect(resolved.subtitle).toBe("emailIs:a@b.c");
  });

  it("reads display options from route data", () => {
    const resolved = resolveAnonLayout(
      { maxWidth: "2xl", hideCardWrapper: true, secondaryContentLocation: "footer" },
      {},
      translate,
    );
    expect(resolved).toMatchObject({
      maxWidth: "2xl",
      hideCardWrapper: true,
      secondaryContentLocation: "footer",
      hidePageIcon: false,
    });
  });

  it("lets service data override the route data field by field", () => {
    const resolved = resolveAnonLayout(
      { pageTitle: "Route title", pageSubtitle: "Route subtitle", maxWidth: "lg" },
      { pageTitle: "Service title", maxWidth: "xl" },
      translate,
    );
    expect(resolved).toMatchObject({
      title: "Service title",
      subtitle: "Route subtitle",
      maxWidth: "xl",
    });
  });

  it("clears the title, subtitle and icon when the service pushes null", () => {
    const resolved = resolveAnonLayout(
      { pageTitle: "Route title", pageSubtitle: "Route subtitle" },
      { pageTitle: null, pageSubtitle: null, pageIcon: null },
      translate,
    );
    expect(resolved).toMatchObject({ title: null, subtitle: null, icon: null });
  });

  it("keeps a falsy service override instead of falling through to the route", () => {
    const resolved = resolveAnonLayout(
      { hideCardWrapper: true },
      { hideCardWrapper: false },
      translate,
    );
    expect(resolved.hideCardWrapper).toBe(false);
  });
});
