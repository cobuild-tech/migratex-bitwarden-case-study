import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";

import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { OrgDomainServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain.service.abstraction";
import { OrganizationDomainResponse } from "@bitwarden/common/admin-console/abstractions/organization-domain/responses/organization-domain.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { DomainAddEditDialog } from "./domain-add-edit-dialog.react";

const pending = new OrganizationDomainResponse({
  id: "domain-1",
  organizationId: "org-story-1",
  txt: "bw=abc123",
  domainName: "example.com",
});
const claimed = new OrganizationDomainResponse({
  ...pending,
  id: "domain-2",
  domainName: "claimed.example.com",
  verifiedDate: "2026-01-05",
});

function locator(orgDomain?: OrganizationDomainResponse): ServiceLocator {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
    [OrgDomainServiceAbstraction, { copyDnsTxt: action("copyDnsTxt") }],
    [
      OrgDomainApiServiceAbstraction,
      {
        post: async () => pending,
        verify: async () => orgDomain ?? pending,
        getByOrgIdAndOrgDomainId: async () => pending,
        delete: action("delete"),
      },
    ],
    [DialogService, { openSimpleDialog: async () => true }],
    [ValidationService, { showError: action("showError") }],
    [ToastService, { showToast: action("showToast") }],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
}

const meta = {
  title: "Admin Console/Organizations/Domain Add-Edit Dialog (React)",
  component: DomainAddEditDialog,
  decorators: [
    (Story, { parameters }) => (
      <ServicesProvider locator={locator(parameters.orgDomain)}>
        <DialogScope
          dialogRef={{ close: action("close") } as never}
          data={{
            organizationId: "org-story-1",
            orgDomain: parameters.orgDomain,
            existingDomainNames: parameters.orgDomain ? [parameters.orgDomain.domainName] : [],
          }}
        >
          <Story />
        </DialogScope>
      </ServicesProvider>
    ),
  ],
} satisfies Meta<typeof DomainAddEditDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Add: Story = {};
export const Pending: Story = { parameters: { orgDomain: pending } };
export const Claimed: Story = { parameters: { orgDomain: claimed } };
