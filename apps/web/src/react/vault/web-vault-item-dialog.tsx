import { ReactNode, useCallback, useMemo, useState } from "react";
import { firstValueFrom, Observable, of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { AlgorithmInfo } from "@bitwarden/generator-core";
import { PasswordGenerationServiceAbstraction } from "@bitwarden/generator-legacy";
import {
  Button,
  Dialog,
  DialogConfig,
  DialogService,
  Input,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { ServiceToken, useI18n, useNavigate, useService } from "@bitwarden/react-core";
import { useObservable } from "@bitwarden/react-core";
import { ShareItemService } from "@bitwarden/tools-share/services/share-item.service";
import { ShareLinkService } from "@bitwarden/tools-share/services/share-link.service";
import { CipherFormGenerationService } from "@bitwarden/vault/cipher-form/abstractions/cipher-form-generation.service";
import { CipherFormGeneratorRenderProps } from "@bitwarden/vault-react";
import { useVaultDialogs } from "@bitwarden/vault/react/use-vault-dialogs";
import {
  useVaultItemDialog,
  VaultItemDialogHostOptions,
} from "@bitwarden/vault/react/vault-item-dialog";

import {
  WebVaultGeneratorDialogAction,
  WebVaultGeneratorDialogParams,
  WebVaultGeneratorDialogResult,
} from "../../app/vault/components/web-generator-dialog/web-generator-dialog.component";

/**
 * Framework-free generator surface used by the cipher form and generator dialog.
 */
export function renderCipherFormGenerator(props: CipherFormGeneratorRenderProps): ReactNode {
  return <CipherGenerator {...props} />;
}

function CipherGenerator(props: CipherFormGeneratorRenderProps) {
  const { t } = useI18n();
  const generator = useService(PasswordGenerationServiceAbstraction);
  const [value, setValue] = useState("");
  const generate = async () => {
    const next =
      props.type === "password"
        ? await generator.generatePassword((await generator.getOptions())[0])
        : `${props.uri ? new URL(props.uri.includes("://") ? props.uri : `https://${props.uri}`).hostname.split(".")[0] : "user"}${Math.floor(Math.random() * 10000)}`;
    props.onAlgorithm(undefined as unknown as AlgorithmInfo);
    setValue(next);
    props.onGenerated(next);
  };
  return (
    <div className={props.disableMargin ? undefined : "tw-mb-4"}>
      <Input
        readOnly
        value={value}
        aria-label={t(props.type === "password" ? "password" : "username")}
      />
      <Button
        type="button"
        buttonType="secondary"
        onClick={(): void => {
          void generate();
        }}
      >
        {t(props.type === "password" ? "generatePassword" : "generateUsername")}
      </Button>
    </div>
  );
}

/** React port of `WebVaultGeneratorDialogComponent` (`web-vault-generator-dialog`). */
export function WebVaultGeneratorDialog() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const ref = useDialogRef<WebVaultGeneratorDialogResult>();
  const params = useDialogData<WebVaultGeneratorDialogParams>();
  const [buttonLabel, setButtonLabel] = useState<string | undefined>();
  const [generatedValue, setGeneratedValue] = useState<string | undefined>("");

  const onAlgorithm = useCallback(
    (selected?: AlgorithmInfo) => {
      // Default to the email label when no algorithm is reported.
      setButtonLabel(
        selected
          ? selected.useGeneratedValue
          : i18n.t(params.type === "password" ? "useThisPassword" : "useThisUsername"),
      );
      setGeneratedValue(undefined);
    },
    [i18n, params.type],
  );

  return (
    <Dialog
      background="alt"
      title={t(params.type === "password" ? "passwordGenerator" : "usernameGenerator")}
      footer={
        <Button
          type="button"
          buttonType="primary"
          data-testid="select-button"
          disabled={!(buttonLabel && generatedValue)}
          onClick={() => {
            void ref.close({ action: WebVaultGeneratorDialogAction.Selected, generatedValue });
          }}
        >
          {buttonLabel}
        </Button>
      }
    >
      {renderCipherFormGenerator({
        type: params.type,
        uri: params.uri,
        disableMargin: true,
        onGenerated: setGeneratedValue,
        onAlgorithm,
      })}
    </Dialog>
  );
}

/** `WebVaultGeneratorDialogComponent.open(dialogService, config)`. */
export function openWebVaultGeneratorDialog(
  dialogService: Pick<DialogService, "open">,
  config: DialogConfig<WebVaultGeneratorDialogParams>,
) {
  return dialogService.open<WebVaultGeneratorDialogResult, WebVaultGeneratorDialogParams>(
    WebVaultGeneratorDialog,
    config,
  );
}

/** `WebCipherFormGenerationService` on top of the React generator dialog. */
export function createWebCipherFormGenerationService(
  dialogService: Pick<DialogService, "open">,
): CipherFormGenerationService {
  const generate = async (data: WebVaultGeneratorDialogParams) => {
    const result = await firstValueFrom(
      openWebVaultGeneratorDialog(dialogService, { data }).closed,
      { defaultValue: undefined },
    );
    if (result == null || result.action === WebVaultGeneratorDialogAction.Canceled) {
      return null as unknown as string;
    }
    return result.generatedValue as string;
  };
  return {
    generatePassword: () => generate({ type: "password" }),
    generateUsername: (uri: string) => generate({ type: "username", uri }),
  } as CipherFormGenerationService;
}

const NEVER_SHAREABLE = of(false);

function ShareItemButton({
  cipher,
}: {
  cipher: import("@bitwarden/common/vault/models/view/cipher.view").CipherView;
}) {
  const { t } = useI18n();
  const links = useService(ShareLinkService);
  const sharing = useService(ShareItemService);
  const canShare$ = useMemo<Observable<boolean>>(
    () => links.cipherCanBeShared$(cipher) ?? NEVER_SHAREABLE,
    [cipher, links],
  );
  const canShare = useObservable(canShare$, false);
  if (!canShare) return null;
  return (
    <Button
      type="button"
      buttonType="secondary"
      onClick={(): void => {
        void sharing.share(cipher, { alreadyVerified: true });
      }}
    >
      {t("shareViaLink")}
    </Button>
  );
}

/**
 * The web's item-dialog host: share button (`SHARE_ITEM_ENTRY_POINT`), generator dialog and
 * generator.
 */
export function useWebVaultItemDialogHost(): VaultItemDialogHostOptions {
  const dialogs = useService(DialogService);
  const navigate = useNavigate();
  const host = useMemo<VaultItemDialogHostOptions>(
    () => ({
      navigate,
      renderShareButton: (cipher) => <ShareItemButton cipher={cipher} />,
      serviceOverrides: [
        [
          CipherFormGenerationService as unknown as ServiceToken<unknown>,
          createWebCipherFormGenerationService(dialogs),
        ],
      ],
      renderGenerator: renderCipherFormGenerator,
    }),
    [dialogs, navigate],
  );
  return host;
}

/** The web's vault-item dialog opener: the React dialog with the web host. */
export function useWebVaultItemDialog() {
  return useVaultItemDialog(useWebVaultItemDialogHost());
}

/** Every vault dialog opener (`useVaultDialogs`) with the web item-dialog host. */
export function useWebVaultDialogs() {
  return useVaultDialogs(useWebVaultItemDialogHost());
}
