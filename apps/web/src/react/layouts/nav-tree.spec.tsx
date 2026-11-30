import { act, render } from "@testing-library/react";
import { BehaviorSubject, map, of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SideNavProvider } from "@bitwarden/react-components";
import {
  NavigationCommands,
  NavigationProvider,
  ServiceLocator,
  ServicesProvider,
} from "@bitwarden/react-core";

import { NavEntry } from "./layout-models";
import { NavTree } from "./nav-tree";

const coachmark = { open: false };
jest.mock("@bitwarden/vault/react/vault-coachmark", () => ({
  ...jest.requireActual("@bitwarden/vault/react/vault-coachmark"),
  useCoachmarkAnchor: () => ({
    open: coachmark.open,
    popover: <div data-testid="coachmark-popover" />,
    onOpenChange: () => {},
    position: "right-center",
  }),
}));

const segments = (path: string) => path.split("/").filter((s) => s.length > 0);

function renderTree(
  entries: NavEntry[],
  options: {
    url?: BehaviorSubject<string>;
    open?: boolean;
    renderSlot?: (id: never) => React.ReactNode;
  } = {},
) {
  const url$ = options.url ?? new BehaviorSubject("/");
  const locator: ServiceLocator = {
    get: <T,>() => ({ t: (key: string) => key }) as T,
    getOptional: <T,>() => null as T | null,
  };
  void I18nService;
  const isActive$ = (commands: NavigationCommands, opts: { exact?: boolean } = {}) =>
    url$.pipe(
      map((url) => {
        const current = segments(url);
        const target = segments(typeof commands === "string" ? commands : commands.join("/"));
        const prefix = target.every((segment, index) => current[index] === segment);
        return opts.exact ? prefix && current.length === target.length : prefix;
      }),
    );
  const result = render(
    <ServicesProvider locator={locator}>
      <NavigationProvider
        navigation={{
          navigate: jest.fn().mockResolvedValue(true),
          createHref: (commands) =>
            `#${typeof commands === "string" ? commands : commands.join("/")}`,
          params$: of({}),
          queryParams$: of({}),
          isActive$,
        }}
      >
        <SideNavProvider defaultOpen={options.open ?? true} storageKey={null}>
          <NavTree entries={entries} renderSlot={options.renderSlot} />
        </SideNavProvider>
      </NavigationProvider>
    </ServicesProvider>,
  );
  return { ...result, url: url$ };
}

const link = (name: string) => {
  const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("bit-nav-item a"));
  // An end slot (count text) is part of the anchor's text, so fall back to a prefix match.
  return (anchors.find((a) => a.textContent?.trim() === name) ??
    anchors.find((a) => a.textContent?.trim().startsWith(name)))!;
};

describe("NavTree", () => {
  beforeEach(() => {
    coachmark.open = false;
  });

  it("renders items with hash hrefs and translated labels", () => {
    renderTree([
      { kind: "item", id: "vault", label: "vaults", route: "/vault", icon: "bwi-vault" },
      { kind: "item", id: "send", label: "send", route: "/sends", icon: "bwi-send" },
    ]);
    expect(link("vaults").getAttribute("href")).toBe("#/vault");
    expect(link("send").getAttribute("href")).toBe("#/sends");
  });

  it("lights an item on a subset match and follows navigation", () => {
    const { url } = renderTree([{ kind: "item", id: "vault", label: "vaults", route: "/vault" }], {
      url: new BehaviorSubject("/vault/folders"),
    });
    expect(link("vaults").getAttribute("aria-current")).toBe("page");
    act(() => url.next("/sends"));
    expect(link("vaults").getAttribute("aria-current")).toBeNull();
  });

  it("matches exactly when the entry asks, so the Members list is not lit on a sibling", () => {
    renderTree(
      [
        {
          kind: "group",
          id: "members",
          label: "members",
          route: "/o/members",
          open: true,
          children: [
            { kind: "item", id: "list", label: "membersList", route: "/o/members", exact: true },
            { kind: "item", id: "sponsored", label: "sponsored", route: "/o/members/sponsored" },
          ],
        },
      ],
      { url: new BehaviorSubject("/o/members/sponsored") },
    );
    expect(link("membersList").getAttribute("aria-current")).toBeNull();
    expect(link("sponsored").getAttribute("aria-current")).toBe("page");
  });

  it("shows the end warning icon and count text, and nothing when neither is set", () => {
    renderTree([
      { kind: "item", id: "a", label: "clients", route: "/a", endWarning: "providerIsDisabled" },
      { kind: "item", id: "b", label: "projects", route: "/b", end: "7" },
      { kind: "item", id: "c", label: "secrets", route: "/c" },
    ]);
    expect(link("clients").querySelector('[aria-label="providerIsDisabled"]')).not.toBeNull();
    expect(link("projects").textContent).toContain("7");
    expect(link("secrets").querySelector("i, span:last-child:not(.tw-flex-1)")).toBeNull();
  });

  it("renders slots through renderSlot and nothing without it", () => {
    const entries: NavEntry[] = [{ kind: "slot", id: "pam-user" }];
    const { unmount } = renderTree(entries, {
      renderSlot: ((id: string) => <div data-testid={`slot-${id}`} />) as never,
    });
    expect(document.querySelector('[data-testid="slot-pam-user"]')).not.toBeNull();
    unmount();
    renderTree(entries);
    expect(document.querySelector('[data-testid^="slot-"]')).toBeNull();
  });

  it("renders section labels and their children", () => {
    renderTree([
      {
        kind: "section",
        id: "tools",
        label: "tools",
        children: [{ kind: "item", id: "g", label: "generator", route: "/tools/generator" }],
      },
    ]);
    expect(document.querySelector('[role="group"][aria-label="tools"]')).not.toBeNull();
    expect(link("generator")).toBeDefined();
  });

  describe("coachmarks", () => {
    const entry = (when?: "open" | "closed"): NavEntry[] => [
      {
        kind: "item",
        id: "import",
        label: "importNoun",
        route: "/tools/import",
        coachmark: { step: "importData", when },
      },
    ];

    it("opens the popover while its step is active", () => {
      coachmark.open = true;
      renderTree(entry());
      expect(document.querySelector('[data-testid="coachmark-popover"]')).not.toBeNull();
    });

    it("keeps the popover closed while its step is inactive", () => {
      renderTree(entry());
      expect(document.querySelector('[data-testid="coachmark-popover"]')).toBeNull();
    });

    it("limits a `when: open` anchor to an open side nav", () => {
      coachmark.open = true;
      const closed = renderTree(entry("open"), { open: false });
      expect(document.querySelector('[data-testid="coachmark-popover"]')).toBeNull();
      closed.unmount();
      renderTree(entry("open"), { open: true });
      expect(document.querySelector('[data-testid="coachmark-popover"]')).not.toBeNull();
    });

    it("limits a `when: closed` anchor to a collapsed side nav", () => {
      coachmark.open = true;
      const open = renderTree(entry("closed"), { open: true });
      expect(document.querySelector('[data-testid="coachmark-popover"]')).toBeNull();
      open.unmount();
      renderTree(entry("closed"), { open: false });
      expect(document.querySelector('[data-testid="coachmark-popover"]')).not.toBeNull();
    });
  });
});
