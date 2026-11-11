import { render } from "@testing-library/react";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import { EventResponse, EventType, EventView } from "@bitwarden/common/dirt/event-logs";

import {
  MEMBER_EVENTS_HREF_PREFIX,
  SEND_EVENTS_HREF_PREFIX,
} from "../../app/dirt/event-logs/services/event.service";

import {
  EventMessage,
  eventMessageLink,
  isSendAccessMemberLink,
  resolveEventUser,
} from "./organization-events";
import { canManageOrganizationCipher } from "./organization-report-scope";
import {
  applyPasskeyDialogResult,
  passkeyFilterStatuses,
  processPasskeyCiphers,
  toPasskeyDirectory,
} from "./passkey-report-algorithms";
import { canManageOrganizationPasskeyCipher } from "./passkey-report";

const org = (allowAll = false) =>
  ({ id: "org", allowAdminAccessToAllCollectionItems: allowAll }) as unknown as Organization;

const cipher = (overrides: Partial<Record<string, unknown>> = {}) =>
  ({
    id: "c1",
    organizationId: null,
    collectionIds: [],
    isUnassigned: false,
    type: CipherType.Login,
    isDeleted: false,
    viewPassword: true,
    login: {
      hasUris: true,
      hasFido2Credentials: false,
      uris: [{ uri: "https://www.example.com/login" }],
    },
    ...overrides,
  }) as unknown as CipherView;

describe("organization cipher report manageability (package 5)", () => {
  const shared = new Set(["col-shared"]);

  it("rejects unassigned ciphers and ciphers outside shared collections", () => {
    expect(
      canManageOrganizationCipher(
        cipher({ isUnassigned: true, collectionIds: ["col-shared"] }),
        org(true),
        shared,
        new Set(),
      ),
    ).toBe(false);
    expect(
      canManageOrganizationCipher(
        cipher({ collectionIds: ["col-default"] }),
        org(true),
        shared,
        new Set(),
      ),
    ).toBe(false);
  });

  it("allows admin access to all items, otherwise requires a manageable cipher", () => {
    const c = cipher({ collectionIds: ["col-shared"] });
    expect(canManageOrganizationCipher(c, org(true), shared, new Set())).toBe(true);
    expect(canManageOrganizationCipher(c, org(false), shared, new Set())).toBe(false);
    expect(canManageOrganizationCipher(c, org(false), shared, new Set(["c1"]))).toBe(true);
  });
});

describe("passkey report (package 6)", () => {
  const directory = toPasskeyDirectory([
    {
      domainName: "example.com",
      instructions: "",
      supportsPasskeyLogin: true,
      supportsPasskeyMfa: false,
    },
    { domainName: null, instructions: "x", supportsPasskeyLogin: true, supportsPasskeyMfa: true },
  ]);

  it("drops directory entries without a domain and matches stripped www hosts", () => {
    expect(directory.size).toBe(1);
    const rows = processPasskeyCiphers([cipher()], directory);
    expect(rows).toHaveLength(1);
    // Angular `match.instructions || undefined`.
    expect(rows[0].instructions).toBeUndefined();
  });

  it("skips ciphers that already have passkeys, are deleted, or hide the password", () => {
    expect(
      processPasskeyCiphers(
        [
          cipher({ id: "a", login: { hasUris: true, hasFido2Credentials: true, uris: [] } }),
          cipher({ id: "b", isDeleted: true }),
          cipher({ id: "c", viewPassword: false }),
        ],
        directory,
      ),
    ).toEqual([]);
  });

  it("removes a saved cipher that no longer matches and filters a deleted one", () => {
    const rows = processPasskeyCiphers([cipher()], directory);
    const saved = cipher({ login: { hasUris: true, hasFido2Credentials: true, uris: [] } });
    expect(applyPasskeyDialogResult(rows, "saved", cipher(), directory, saved)).toEqual([]);
    expect(applyPasskeyDialogResult(rows, "deleted", cipher(), directory)).toEqual([]);
  });

  it("orders filter statuses like Angular: All, My vault, then organizations", () => {
    const rows = processPasskeyCiphers(
      [cipher({ id: "o", organizationId: "org-a" }), cipher({ id: "p" })],
      directory,
    );
    expect(passkeyFilterStatuses(rows)).toEqual([0, 1, "org-a"]);
  });

  it("treats collection-less ciphers as manageable in the organization report", () => {
    const scope = { organization: org(false), manageableCipherIds: new Set<string>() };
    expect(canManageOrganizationPasskeyCipher(cipher({ collectionIds: [] }), scope)).toBe(true);
    expect(canManageOrganizationPasskeyCipher(cipher({ collectionIds: ["x"] }), scope)).toBe(false);
  });
});

describe("event log message rendering (package 6)", () => {
  it("keeps EventService anchors and code but drops active content", () => {
    const { container } = render(
      <EventMessage
        html={
          'Accessed Send <a title="View" href="#send-events:abc"><code>abc12345</code></a>' +
          '<img src=x onerror="alert(1)"><script>alert(1)</script>' +
          '<a href="javascript:alert(1)">bad</a>'
        }
      />,
    );
    const links = container.querySelectorAll("a");
    expect(links[0].getAttribute("href")).toBe("#send-events:abc");
    expect(links[0].querySelector("code")?.textContent).toBe("abc12345");
    expect(links[1].hasAttribute("href")).toBe(false);
    expect(container.querySelector("script, img")).toBeNull();
  });
});

describe("organization events helpers (ported from events.component.spec.ts)", () => {
  const members = new Map([
    [
      "member-user-id",
      { name: "Jack Smith", email: "jack@org.com", organizationUserId: "org-user-1" },
    ],
    [
      "creator-user-id",
      { name: "Pat Owner", email: "pat@org.com", organizationUserId: "org-user-2" },
    ],
  ]);
  const i18n = { t: (key: string) => key };
  const org = { providerId: null, providerName: null } as never;
  const sendAccess = (over: Partial<EventView>) =>
    ({ type: EventType.Send_Accessed_Text, ...over }) as EventView;
  const anchorTarget = (href: string) => {
    const a = document.createElement("a");
    a.setAttribute("href", href);
    const code = document.createElement("code");
    a.appendChild(code);
    return code;
  };

  it("links a Send access only when the accessor is a confirmed member", () => {
    expect(isSendAccessMemberLink(sendAccess({ actingUserId: "member-user-id" }), members)).toBe(
      true,
    );
    expect(
      isSendAccessMemberLink(
        sendAccess({ actingUserId: null, userId: "creator-user-id" }),
        members,
      ),
    ).toBe(false);
    expect(
      isSendAccessMemberLink(
        { type: EventType.Cipher_Created, actingUserId: "member-user-id" } as EventView,
        members,
      ),
    ).toBe(false);
  });

  it("resolves Send access Member labels: member, claimed domain, external", () => {
    const user = (r: Partial<EventResponse>) =>
      resolveEventUser(r as EventResponse, "creator-user-id", org, members, i18n);
    expect(user({ type: EventType.Send_Accessed_Text, actingUserId: "member-user-id" })?.name).toBe(
      "Jack Smith",
    );
    expect(
      user({ type: EventType.Send_Accessed_Text, actingUserId: null, domainName: "acme.com" })
        ?.name,
    ).toBe("sendAccessExternalDomain");
    expect(
      user({ type: EventType.Send_Accessed_File, actingUserId: null, domainName: null })?.name,
    ).toBe("sendAccessExternal");
  });

  it("parses Send and member id links from a click inside the anchor", () => {
    expect(eventMessageLink(anchorTarget(SEND_EVENTS_HREF_PREFIX + "send-123"))).toEqual({
      kind: "send",
      id: "send-123",
    });
    expect(eventMessageLink(anchorTarget(MEMBER_EVENTS_HREF_PREFIX + "member-user-id"))).toEqual({
      kind: "member",
      id: "member-user-id",
    });
    expect(eventMessageLink(anchorTarget("#/organizations/x"))).toBeNull();
  });
});
