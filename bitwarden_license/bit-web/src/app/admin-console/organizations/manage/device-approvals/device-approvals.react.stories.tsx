import type { Meta, StoryObj } from "@storybook/react-vite";
import { of } from "rxjs";
import { action } from "storybook/actions";

import { OrganizationAuthRequestService } from "@bitwarden/bit-common/admin-console/auth-requests/organization-auth-request.service";
import { PendingAuthRequestWithFingerprintView } from "@bitwarden/bit-common/admin-console/auth-requests/pending-auth-request-with-fingerprint.view";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { DeviceApprovalsPage } from "./device-approvals.react";

function pendingRequest(
  overrides: Partial<PendingAuthRequestWithFingerprintView> = {},
): PendingAuthRequestWithFingerprintView {
  return Object.assign(new PendingAuthRequestWithFingerprintView(), {
    id: "request-1",
    userId: "user-1",
    organizationUserId: "org-user-1",
    email: "jane.doe@example.com",
    publicKey: "cGVuZGluZy1wdWJsaWMta2V5",
    requestDeviceIdentifier: "device-1",
    requestDeviceType: "Chrome on Mac OS X",
    requestIpAddress: "1.2.3.4",
    requestCountryName: "United States",
    creationDate: new Date("2026-01-01T12:00:00.000Z"),
    fingerprintPhrase: "fingerprint-phrase-words",
    ...overrides,
  });
}

const defaultRequests = [
  pendingRequest(),
  pendingRequest({
    id: "request-2",
    email: "john.smith@example.com",
    requestDeviceType: "Firefox on Windows",
    requestIpAddress: "5.6.7.8",
    creationDate: new Date("2026-01-02T09:30:00.000Z"),
  }),
];

function locatorFor(values: PendingAuthRequestWithFingerprintView[]): ServiceLocator {
  const services = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
    [
      ConfigService,
      { getFeatureFlag$: (flag: FeatureFlag) => of(flag === FeatureFlag.VFO1Foundation) },
    ],
    [
      OrganizationAuthRequestService,
      {
        listPendingRequestsWithFingerprint: async () => values,
        approvePendingRequest: action("approvePendingRequest"),
        approvePendingRequests: action("approvePendingRequests"),
        denyPendingRequests: action("denyPendingRequests"),
      },
    ],
    [LogService, { error: action("error") }],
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
  title: "Admin Console/Organizations/Manage/Device Approvals (React)",
  component: DeviceApprovalsPage,
  decorators: [
    (Story, { parameters }) => (
      <ServicesProvider locator={locatorFor(parameters.requests ?? defaultRequests)}>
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
} satisfies Meta<typeof DeviceApprovalsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { parameters: { requests: [] } };
