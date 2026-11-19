import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogRef, DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { SecretVersionView } from "../../models/view/secret-version.view";
import { SecretVersionService } from "../secret-version.service";
import { SecretService } from "../secret.service";
import { SecretVersionDialogParams } from "./secret-version.component";
import { SecretVersionDialog } from "./secret-version.react";

const data: SecretVersionDialogParams = {
  organizationId: "org-story",
  secretId: "secret-story",
  name: "Production API Key",
  currentValue: "example-api-key-current-value",
  revisionDate: "2026-03-01T09:02:00.000Z",
  canWrite: true,
};

const history = {
  currentValueAuthorName: "Grace Hopper",
  currentValueDate: data.revisionDate,
  versions: [
    new SecretVersionView({
      id: "version-2",
      secretId: data.secretId,
      value: "example-api-key-previous-value-2",
      versionDate: "2026-02-20T16:45:12.000Z",
      authorName: "Ada Lovelace",
    }),
    new SecretVersionView({
      id: "version-1",
      secretId: data.secretId,
      value: "example-api-key-previous-value-1",
      versionDate: "2026-01-15T08:00:00.000Z",
    }),
  ],
};

function locator(): ServiceLocator {
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, value?: string) => (value ? `${key}: ${value}` : key),
        translationLocale: "en-US",
      },
    ],
    [SecretVersionService, { getSecretVersions: async () => history }],
    [
      SecretService,
      {
        restoreVersion: action("restoreVersion"),
        getBySecretId: async () => ({ value: data.currentValue, revisionDate: data.revisionDate }),
      },
    ],
    [PlatformUtilsService, { copyToClipboard: action("copyToClipboard") }],
    [ToastService, { showToast: action("showToast") }],
    [LogService, { error: action("error") }],
    [ValidationService, { showError: action("showError") }],
    [DialogService, { openSimpleDialog: async () => true }],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) as T | undefined) ?? null,
  };
}

const dialogRef = {
  close: action("close"),
  data,
  isDrawer: true,
  ariaModal: true,
  disableClose: false,
} as unknown as DialogRef<void, SecretVersionDialogParams>;

const meta = {
  title: "Web/Secrets Manager/Secret Version Dialog (React)",
  component: SecretVersionDialog,
  decorators: [
    (Story) => (
      <ServicesProvider locator={locator()}>
        <DialogScope dialogRef={dialogRef} data={data}>
          <Story />
        </DialogScope>
      </ServicesProvider>
    ),
  ],
} satisfies Meta<typeof SecretVersionDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
