# Adding a New Policy in Admin Console

This README explains how to add a new policy type to the Admin Console Policies page
(`organizations/:organizationId/settings/policies`). It does not cover enforcing the policy in
domain code.

A policy has four parts:

1. **Policy type enum**: the policy identifier.
2. **Definition**: how the policy is listed (name, description, category, visibility).
3. **Editor**: the React form shown in the edit drawer.
4. **Registration**: adds the definition and the editor to the app.

## Step 1: Add the enum

Add the new value to `PolicyType` (`libs/common/src/admin-console/enums`). Add the matching value on
the server too.

## Step 2: Add the definition

Definitions are plain data created with `definePolicy` (`policy-definition.ts`):

- **OSS policies**: `ossPolicyEditRegister` in `policy-register.ts` (this folder).
- **Bitwarden licensed policies**: `licensedPolicyEditRegister` in
  `bitwarden_license/bit-web/src/app/admin-console/policies/policy-edit-register.ts`.

```typescript
definePolicy({
  name: "yourPolicyTitle", // i18n key for the title
  description: "yourPolicyDesc", // i18n key for the description
  type: PolicyType.YourNewPolicy,
  category: PolicyCategory.VaultManagement, // section on the Policies page
  priority: 10, // order within the section (lower first; registration order breaks ties)
});
```

Optional fields:

- `nameVfo1`, `descriptionVfo1`, `drawerNameVfo1`, `drawerDescriptionVfo1`: VFO1 copy.
- `showDescription: false`: the editor renders its own description.
- `warningKey`, `hideWarningVfo1`: a warning callout in the drawer.
- `prerequisiteKey`, `prerequisiteKeyVfo1`, `prerequisiteLinkHref`, `prerequisiteLinkTextKey`: a
  prerequisite callout.
- `display$(organization, configService)`: whether to list the policy. It defaults to always shown.
  Use it for plan features (`of(organization.useSso)`) or feature flags
  (`configService.getFeatureFlag$(FeatureFlag.YourFlag)`).
- `enabled(policy)`: whether the saved policy shows as on. It defaults to `policy.enabled`.

## Step 3: Add the editor

An editor is a `ReactPolicyEditor<TData>` (`policy-editor.ts`). The drawer owns a react-hook-form
form of `{ enabled, data }`, and the editor's `Fields` bind to it with `useBitField`.

A policy with only an on/off state uses `simpleTogglePolicyEditor` (`editors/simple-toggle.tsx`).

A policy with settings defines its `data` shape. Use `editors/uri-match-default.tsx` as the example:

- `defaultValues(policyResponse)`: the form values for the saved policy.
- `rawData(values)`: the data compared with the saved data to enable Save.
- `invalid(values, ctx)`: whether Save is disabled for invalid data.
- `buildRequest(values, ctx)`: the save request. It defaults to `{ enabled, data }`. Throwing shows
  the error message in a toast.
- `Fields`: the form controls. Start with `<EnabledSwitch />`.

### Multi-step editors

For extra steps before saving, such as enabling a prerequisite policy or a confirmation screen, set
`presentation: "multiStep"` and `steps`. Each step can set:

- `sideEffect`: runs on submit. It gets `savePolicy()` and can return `{ closeDialog: true }` to end
  early.
- `Title`, `Body`, `Footer`: components that replace the step's title, add content before the
  fields, or replace the Save/Next button.

The drawer moves to the next step after each submit and closes after the last one.
`editors/auto-confirm.tsx` is a full example.

## Step 4: Register the editor

Add the editor to the editor map under the same `PolicyType`:

- **OSS**: `ossReactPolicyEditors` in `editors/index.ts`.
- **Licensed**: `bitReactPolicyEditors` in
  `bitwarden_license/bit-web/src/app/admin-console/policies/react-policy-editors.ts`.

Building the policy list fails fast when a registered definition has no editor.

## Testing your policy

- Add a spec next to the editor. `policy-edit-drawer.test-utils.tsx` renders the drawer with
  `renderDrawer` and has helpers for Save. The `editors/*.spec.tsx` files show the patterns.
- Update the expected list in `policy-registry.spec.ts`.
- Run the app, open Admin Console → Policies, check that the policy is listed, edit it, and check that
  it saves.
