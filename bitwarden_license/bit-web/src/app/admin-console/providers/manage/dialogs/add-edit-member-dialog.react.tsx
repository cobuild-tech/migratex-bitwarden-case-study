import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { ProviderUserType } from "@bitwarden/common/admin-console/enums";
import { ProviderUserInviteRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-user-invite.request";
import { ProviderUserUpdateRequest } from "@bitwarden/common/admin-console/models/request/provider/provider-user-update.request";
import {
  BitForm,
  Button,
  Dialog,
  DialogService,
  FormControl,
  FormControlGroup,
  FormField,
  Hint,
  IconButton,
  Input,
  RadioInput,
  ToastService,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";
import { ProviderUser } from "@bitwarden/web-vault/app/admin-console/common/people-table-data-source";
import { memberName } from "@bitwarden/web-vault/react/admin-console/members/member-helpers";

export const AddEditMemberDialogResultType = Object.freeze({
  Closed: "closed",
  Deleted: "deleted",
  Saved: "saved",
} as const);
export type AddEditMemberDialogResultType =
  (typeof AddEditMemberDialogResultType)[keyof typeof AddEditMemberDialogResultType];

export type AddEditMemberDialogParams = {
  providerId: string;
  user?: ProviderUser;
};

export function openAddEditMemberDialog(dialogs: DialogService, data: AddEditMemberDialogParams) {
  return dialogs.open<AddEditMemberDialogResultType, AddEditMemberDialogParams>(
    AddEditMemberDialog,
    { data },
  );
}

/** React port of the provider `AddEditMemberDialogComponent`. */
export function AddEditMemberDialog() {
  const { t } = useI18n();
  const { providerId, user } = useDialogData<AddEditMemberDialogParams>();
  const ref = useDialogRef<AddEditMemberDialogResultType>();
  const api = useService(ApiService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const editing = user != null;
  const title = t(editing ? "editMember" : "inviteMember");

  const form = useBitForm<{ emails: string; type: ProviderUserType }>({
    mode: "all",
    defaultValues: { emails: "", type: user?.type ?? ProviderUserType.ServiceUser },
  });
  // Editing removes the required validator and disables the (hidden) email control.
  const emails = useBitField({
    control: form.control,
    name: "emails",
    validators: editing ? [] : [Validators.required],
  });
  const type = useBitField({ control: form.control, name: "type" });

  const remove = async () => {
    if (!editing || user == null) {
      return;
    }
    const userName = memberName(user);
    const confirmed = await dialogs.openSimpleDialog({
      title: userName ?? "",
      content: { key: "removeUserConfirmation" },
      type: "warning",
    });
    if (!confirmed) {
      return;
    }
    await api.deleteProviderUser(providerId, user.id);
    toast.showToast({
      variant: "success",
      title: undefined,
      message: t("removedUserId", userName),
    });
    await ref.close(AddEditMemberDialogResultType.Deleted);
  };

  const submit = async () => {
    // Parity quirk (u27): Angular's `submit` never checks `formGroup.invalid` and `[bitSubmit]` doesn't
    // either, so an empty invite still POSTs `emails: [""]` (the server rejects it). Kept, not fixed.
    form.markAllAsTouched();
    void form.trigger();
    const values = form.getValues();
    if (values.type == null) {
      return;
    }
    if (editing) {
      await api.putProviderUser(
        providerId,
        user.id,
        new ProviderUserUpdateRequest({ type: values.type }),
      );
    } else {
      if (values.emails == null) {
        return;
      }
      await api.postProviderUserInvite(
        providerId,
        new ProviderUserInviteRequest({
          emails: values.emails.trim().split(/\s*,\s*/),
          type: values.type,
        }),
      );
    }
    toast.showToast({
      variant: "success",
      title: undefined,
      message: t(editing ? "editedUserId" : "invitedUsers", editing ? memberName(user) : undefined),
    });
    await ref.close(AddEditMemberDialogResultType.Saved);
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        size="large"
        title={title.toUpperCase()}
        titleContent={
          user ? (
            <>
              {" "}
              <small className="tw-text-muted">{user.name}</small>
            </>
          ) : undefined
        }
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("save")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(AddEditMemberDialogResultType.Closed)}
            >
              {t("cancel")}
            </Button>
            {editing && (
              <div className="tw-ml-auto">
                <IconButton
                  type="button"
                  icon="bwi-trash"
                  buttonType="dangerGhost"
                  formButton
                  label={t("delete")}
                  action={remove}
                />
              </div>
            )}
          </>
        }
      >
        {!editing && (
          <>
            <p>{t("providerInviteUserDesc")}</p>
            <div className="tw-mb-4">
              <FormField
                label={t("email")}
                hint={t("inviteMultipleEmailsNoSeatLimit", 20)}
                control={emails.control}
              >
                <Input type="text" {...emails.field} />
              </FormField>
            </div>
          </>
        )}
        <h3>
          {t("userType").toUpperCase()}{" "}
          <a
            target="_blank"
            rel="noreferrer"
            title={t("learnMore")}
            aria-label={t("learnMore")}
            href="https://bitwarden.com/help/provider-users/"
          >
            <i className="bwi bwi-question-circle" aria-hidden="true"></i>
          </a>
        </h3>
        <FormControlGroup
          name="type"
          value={type.field.value}
          onChange={(value) => type.field.onChange(value as ProviderUserType)}
          control={type.control}
        >
          <FormControl label={t("serviceUser")} hint={<Hint>{t("serviceUserDesc")}</Hint>}>
            <RadioInput value={ProviderUserType.ServiceUser} />
          </FormControl>
          <FormControl label={t("providerAdmin")} hint={<Hint>{t("providerAdminDesc")}</Hint>}>
            <RadioInput value={ProviderUserType.ProviderAdmin} />
          </FormControl>
        </FormControlGroup>
      </Dialog>
    </BitForm>
  );
}
