import type { Meta, StoryObj } from "@storybook/react-vite";

import {
  LastPassInlineAuthUi,
  LastPassInlineScreen,
} from "../../components/import-controls/direct/lastpass/lastpass-inline-auth-ui";
import { LastPassLogin } from "../direct/direct-import-view";

import { ImporterStoryHost, StoryMessages } from "./story-kit";

/** The card only registers how to answer; nothing is running to talk to. */
export const uiStub = {
  registerAnswerer: (): void => undefined,
  submit: (): void => undefined,
} as unknown as LastPassInlineAuthUi;

export const messages: StoryMessages = {
  // Resolved by every field and the spinner components themselves.
  required: "required",
  loading: "Loading",
  toggleVisibility: "Toggle visibility",
  inputRequired: "This field is required.",
  masterPassword: "Master password",
  verificationCode: "Verification code",
  verificationCodeRequired: "Verification code is required.",
  lastPassLoginPasswordRequired: "Password is required.",
  lastPassLoginPasswordInvalid: "Enter a valid password",
  lastPassLoginCodeInvalid: "Enter a valid verification code.",
  lastPassLoginWaitingForSso: "Waiting for SSO authentication",
  lastPassLoginWaitingForSsoDesc: "Once signed in, we’ll continue your import automatically.",
};

type Args = { stage: LastPassInlineScreen };
type Story = StoryObj<Args> & { args: Args };

const storyFor = (stage: LastPassInlineScreen): Story => ({ args: { stage } });

export default {
  title: "Tools/Import/Controls/LastPass login",
  // Data shared with the specs, not stories.
  excludeStories: /^[a-z]/,
  render: ({ stage }) => (
    <ImporterStoryHost setup={{ messages }}>
      <LastPassLogin ui={uiStub} stage={stage} busy={false} />
    </ImporterStoryHost>
  ),
} as Meta<Args>;

export const MasterPassword: Story = storyFor({
  kind: "password",
  previousPasswordRejected: false,
});

/** LastPass rejected the password: the field shows "Enter a valid password". */
export const MasterPasswordRejected: Story = storyFor({
  kind: "password",
  previousPasswordRejected: true,
});

/** One field for authenticator, YubiKey and out-of-band passcodes. */
export const VerificationCode: Story = storyFor({ kind: "code", previousCodeRejected: false });

/** LastPass rejected the code: the field shows "Enter a valid verification code." */
export const VerificationCodeRejected: Story = storyFor({
  kind: "code",
  previousCodeRejected: true,
});

/** The identity provider's sign-in is open in another tab. Continue is disabled. */
export const SsoWaiting: Story = storyFor({ kind: "sso" });
