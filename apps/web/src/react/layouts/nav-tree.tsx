import { ReactNode, useMemo } from "react";

import {
  NavGroup,
  NavItem,
  NavSection,
  PopoverAnchor,
  useSideNav,
} from "@bitwarden/react-components";
import { useActiveFlags, useI18n, useRouteHref } from "@bitwarden/react-core";
import { useCoachmarkAnchor } from "@bitwarden/vault/react/vault-coachmark";

import { CoachmarkStep, NavEntry } from "./layout-models";

type Linked = Extract<NavEntry, { kind: "item" | "group" }>;

function collect(entries: readonly NavEntry[], into: Linked[] = []): Linked[] {
  for (const entry of entries) {
    if (entry.kind === "item" || entry.kind === "group") {
      into.push(entry);
    }
    if (entry.kind !== "item" && entry.kind !== "slot") {
      collect(entry.children, into);
    }
  }
  return into;
}

/**
 * The `[bitPopoverAnchorFor]="coachmark.popover()" [popoverOpen]="..." [spotlight]="true"` binding.
 * `when` limits the step to the nav being open or collapsed, as the legacy Tools group does
 * (`importCoachmarkOpen() && !sideNavService.open()` on the group, `&& open()` on the item).
 */
function Coachmark({
  step,
  when,
  children,
}: {
  step: CoachmarkStep;
  when?: "open" | "closed";
  children: ReactNode;
}) {
  const anchor = useCoachmarkAnchor(step);
  const { open: navOpen } = useSideNav();
  const open = anchor.open && (when == null || (when === "open") === navOpen);
  return (
    <PopoverAnchor
      popover={anchor.popover}
      open={open}
      onOpenChange={anchor.onOpenChange}
      position={anchor.position}
      spotlight={open}
      closeOnBackdropClick={false}
      host={null}
    >
      {/* A real box to anchor to; the nav item itself does not forward a ref. */}
      <div>{children}</div>
    </PopoverAnchor>
  );
}

export type NavTreeProps = {
  entries: readonly NavEntry[];
  /** Renders the components a layout still hosts from Angular, by slot id. */
  renderSlot?: (id: Extract<NavEntry, { kind: "slot" }>["id"]) => ReactNode;
};

/**
 * Renders layout nav models with the React side-nav primitives. Active state follows
 * `routerLinkActive`: a subset match on the item's route, or an exact match when the model asks
 * for one (the Members list item next to Sponsored families).
 */
export function NavTree({ entries, renderSlot }: NavTreeProps) {
  const { t } = useI18n();
  const href = useRouteHref();
  const linked = useMemo(() => collect(entries), [entries]);
  const routes = useMemo(() => linked.map((entry) => entry.route || "/"), [linked]);
  const subset = useActiveFlags(routes);
  const exact = useActiveFlags(routes, { exact: true });

  const isActive = (entry: Linked) => {
    if (!entry.route) {
      return false;
    }
    const index = linked.indexOf(entry);
    return entry.kind === "item" && entry.exact ? exact[index] === true : subset[index] === true;
  };

  const render = (entry: NavEntry): ReactNode => {
    if (entry.kind === "slot") {
      return renderSlot?.(entry.id) ?? null;
    }
    if (entry.kind === "section") {
      return (
        <NavSection key={entry.id} label={t(entry.label)}>
          {entry.children.map(render)}
        </NavSection>
      );
    }
    let node: ReactNode;
    if (entry.kind === "group") {
      node = (
        <NavGroup
          key={entry.id}
          text={t(entry.label)}
          icon={entry.icon}
          href={entry.route ? href(entry.route) : undefined}
          active={isActive(entry)}
          open={entry.open}
        >
          {entry.children.map(render)}
        </NavGroup>
      );
    } else {
      node = (
        <NavItem
          key={entry.id}
          text={t(entry.label)}
          icon={entry.icon}
          href={href(entry.route)}
          active={isActive(entry)}
          end={
            entry.endWarning != null ? (
              <i
                className="bwi bwi-exclamation-triangle tw-text-danger"
                role="img"
                aria-label={t(entry.endWarning)}
                title={t(entry.endWarning)}
              />
            ) : entry.end != null ? (
              <span>{entry.end}</span>
            ) : undefined
          }
        />
      );
    }
    return entry.coachmark ? (
      <Coachmark key={entry.id} step={entry.coachmark.step} when={entry.coachmark.when}>
        {node}
      </Coachmark>
    ) : (
      node
    );
  };

  return <>{entries.map(render)}</>;
}
