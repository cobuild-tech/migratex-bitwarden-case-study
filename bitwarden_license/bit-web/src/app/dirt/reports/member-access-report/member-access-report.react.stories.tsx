import type { Meta, StoryObj } from "@storybook/react-vite";
import { of } from "rxjs";
import { action } from "storybook/actions";

import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Guid } from "@bitwarden/common/types/guid";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { MemberDialogResult } from "@bitwarden/web-vault/react/admin-console/members/edit-member-dialog";

import { MemberAccessReportPage } from "./member-access-report.react";
import { MemberAccessReportService } from "./services/member-access-report.service";
import { MemberAccessReportView } from "./view/member-access-report.view";

function createMockMember(index: number): MemberAccessReportView {
  const names = ["Alice Johnson", "Bob Smith", "Carol Williams", "David Brown", "Eve Martinez"];
  const colors = ["#175ddc", "#7c5cdb", "#c93d63", "#d1860a", "#178d5c"];
  return {
    userGuid: `user-${index}` as Guid,
    name: names[index % names.length] ?? `User ${index}`,
    email: `user${index}@example.com`,
    avatarColor: colors[index % colors.length],
    collectionsCount: ((index * 3) % 10) + 1,
    groupsCount: ((index * 2) % 5) + 1,
    itemsCount: ((index * 17) % 200) + 1,
    usesKeyConnector: index % 2 === 0,
    userIdFromOrgUser: `userIdFromOrgUser${index}`,
  };
}

const defaultMembers = [...Array(5).keys()].map(createMockMember);

function locatorFor(
  members: MemberAccessReportView[],
  loading: boolean,
  vfo1: boolean,
): ServiceLocator {
  const reportPromise = loading
    ? new Promise<MemberAccessReportView[]>(() => undefined)
    : Promise.resolve(members);
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
    [
      ConfigService,
      { getFeatureFlag$: (flag: FeatureFlag) => of(flag === FeatureFlag.VFO1Foundation && vfo1) },
    ],
    [
      MemberAccessReportService,
      {
        generateMemberAccessReportViewV2: async () => reportPromise,
        generateUserReportExportItemsV2: async () => [],
      },
    ],
    [
      OrganizationMetadataServiceAbstraction,
      { getOrganizationMetadata$: () => of({ isOnSecretsManagerStandalone: false }) },
    ],
    [FileDownloadService, { download: action("download") }],
    [
      DialogService,
      {
        open: () => {
          action("openEditMember")();
          return { closed: of(MemberDialogResult.Canceled) };
        },
      },
    ],
    [LogService, { error: action("error"), warning: action("warning") }],
    [ToastService, { showToast: action("showToast") }],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
}

const meta = {
  title: "DIRT/Reports/Member Access Report (React)",
  component: MemberAccessReportPage,
  decorators: [
    (Story, { parameters }) => (
      <ServicesProvider
        locator={locatorFor(
          parameters.members ?? defaultMembers,
          parameters.loading ?? false,
          parameters.vfo1 ?? true,
        )}
      >
        <NavigationProvider
          navigation={{
            navigate: async () => true,
            params$: of({ organizationId: "org-story-1" }),
            queryParams$: of({}),
          }}
        >
          <Story />
        </NavigationProvider>
      </ServicesProvider>
    ),
  ],
} satisfies Meta<typeof MemberAccessReportPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { parameters: { loading: true } };
export const Empty: Story = { parameters: { members: [] } };
export const WithManyMembers: Story = {
  parameters: { members: [...Array(50).keys()].map(createMockMember) },
};
