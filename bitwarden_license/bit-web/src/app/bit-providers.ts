import { SafeProvider, safeProvider } from "@bitwarden/ui-common/di/safe-provider";
import { POLICY_EDIT_REGISTER } from "@bitwarden/web-vault/react/admin-console/policies/policy-register";
import { REACT_POLICY_EDITORS } from "@bitwarden/web-vault/react/admin-console/policies/policy-editor";

import { bitPolicyEditRegister } from "./admin-console/policies/policy-edit-register";
import { bitReactPolicyEditors } from "./admin-console/policies";
import { providePam } from "./pam/provide-pam";

/**
 * The commercial layer on top of the OSS web providers. The Angular `AppModule` and the React
 * container (`createBitWebServices`) both read this list, so bit overrides OSS in both builds.
 */
export const bitSafeProviders: SafeProvider[] = [
  safeProvider({
    provide: POLICY_EDIT_REGISTER,
    useValue: bitPolicyEditRegister,
  }),
  safeProvider({
    provide: REACT_POLICY_EDITORS,
    useValue: bitReactPolicyEditors,
  }),
  ...providePam(),
];
