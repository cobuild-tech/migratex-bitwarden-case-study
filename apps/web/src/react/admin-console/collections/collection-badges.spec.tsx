import { createElement } from "react";
import { of } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { SelectionReadOnlyRequest } from "@bitwarden/common/admin-console/models/request/selection-read-only.request";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import { GroupView } from "../../../app/admin-console/organizations/core";
import { renderWithServices, t } from "../../billing/billing-test-utils";

import { CollectionNameBadge, collectionNameFromId, GroupNameBadge } from "./collection-badges";

const i18n = {
  t,
  locale$: of("en-US"),
  translationLocale: "en-US",
  collator: new Intl.Collator("en"),
};

const badges = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("span[bitBadge]"))
    .map((badge) => badge.textContent?.trim())
    .filter((text): text is string => !!text);

describe("collectionNameFromId", () => {
  const collections = [{ id: "c-1", name: "Alpha" }] as CollectionView[];

  it("returns the matching collection's name", () => {
    expect(collectionNameFromId("c-1", collections)).toBe("Alpha");
  });

  it("returns undefined for an unknown id", () => {
    expect(collectionNameFromId("missing", collections)).toBeUndefined();
  });
});

describe("CollectionNameBadge", () => {
  const collections = ["A", "B", "C", "D", "E"].map(
    (name, i) => ({ id: `c-${i}`, name }) as CollectionView,
  );
  const render = (collectionIds: string[]) =>
    renderWithServices(createElement(CollectionNameBadge, { collectionIds, collections }), [
      [I18nService, i18n],
    ]).container;

  it("shows every name for three or fewer collections", () => {
    expect(badges(render(["c-0", "c-1", "c-2"]))).toEqual(["A", "B", "C"]);
  });

  it("shows two names and '+ N more' for more than three", () => {
    expect(badges(render(["c-0", "c-1", "c-2", "c-3", "c-4"]))).toEqual(["A", "B", "+ 3 more"]);
  });

  it("renders an empty badge for an unknown id, like the Angular pipe", () => {
    const container = render(["missing"]);
    expect(container.querySelectorAll("span[bitBadge]")).toHaveLength(1);
    expect(badges(container)).toEqual([]);
  });

  it("renders nothing without ids", () => {
    expect(render([]).querySelectorAll("span[bitBadge]")).toHaveLength(0);
  });
});

/** Port of `group-name-badge.component.spec.ts`. */
describe("GroupNameBadge", () => {
  const group = (id: string, name: string) => new GroupView({ id, organizationId: "org-id", name });
  const selection = (id: string) => ({ id }) as SelectionReadOnlyRequest;
  const render = (selectedGroups: SelectionReadOnlyRequest[], allGroups: GroupView[]) =>
    renderWithServices(createElement(GroupNameBadge, { selectedGroups, allGroups }), [
      [I18nService, i18n],
    ]).container;

  it("renders a badge for each selected group", () => {
    const container = render(
      [selection("group-1"), selection("group-2")],
      [group("group-1", "Engineering"), group("group-2", "Support"), group("group-3", "Unused")],
    );

    expect(container.querySelector("bit-badge-list")).not.toBeNull();
    expect(badges(container)).toEqual(["Engineering", "Support"]);
  });

  it("sorts the rendered group names", () => {
    const container = render(
      [selection("group-1"), selection("group-2"), selection("group-3")],
      [
        group("group-1", "Support"),
        group("group-2", "Accounting"),
        group("group-3", "Engineering"),
      ],
    );

    expect(badges(container)).toEqual(["Accounting", "Engineering", "Support"]);
  });

  it("ignores selected groups that are not in the full group list", () => {
    const container = render(
      [selection("group-1"), selection("missing")],
      [group("group-1", "Engineering")],
    );

    expect(badges(container)).toEqual(["Engineering"]);
  });

  it("renders nothing when no groups are selected", () => {
    expect(badges(render([], [group("group-1", "Engineering")]))).toEqual([]);
  });

  it("shows two names and a 'plus N more' badge for more than three groups", () => {
    const ids = ["g-1", "g-2", "g-3", "g-4"];
    const container = render(
      ids.map(selection),
      ids.map((id, i) => group(id, `Group ${i + 1}`)),
    );

    expect(badges(container)).toEqual(["Group 1", "Group 2", "plusNMore:2"]);
  });
});
