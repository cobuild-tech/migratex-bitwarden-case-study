import { Type } from "@angular/core";
import { ReactNode, useCallback, useMemo, useState } from "react";
import { firstValueFrom } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { AlgorithmInfo } from "@bitwarden/generator-core";
import {
  Button,
  Dialog,
  DialogConfig,
  DialogService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import {
  ServiceToken,
  useI18n,
  useNavigate,
  useOptionalService,
  useService,
} from "@bitwarden/react-core";
import {
  CipherFormGenerationService,
  CipherFormGeneratorComponent,
  SHARE_ITEM_ENTRY_POINT,
} from "@bitwarden/vault";
import {
  CipherFormGeneratorRenderProps,
  useVaultDialogs,
  useVaultItemDialog,
  VaultItemDialogHostOptions,
} from "@bitwarden/vault-react";

import {
  WebVaultGeneratorDialogAction,
  WebVaultGeneratorDialogParams,
  WebVaultGeneratorDialogResult,
} from "../../app/vault/components/web-generator-dialog/web-generator-dialog.component";
import { AngularComponentHost } from "../angular-component-host";

/**
 * The generator inside the cipher form and the generator dialog. The React generator (u13) has no
 * embeddable username generator yet, so this hosts the Angular `vault-cipher-form-generator`.
 */
export function renderCipherFormGenerator(props: CipherFormGeneratorRenderProps): ReactNode {
  return (
    <AngularComponentHost
      component={CipherFormGeneratorComponent}
      inputs={{ type: props.type, uri: props.uri, disableMargin: props.disableMargin }}
      outputs={{
        valueGenerated: (value: string) => props.onGenerated(value),
        algorithmSelected: (algorithm: AlgorithmInfo) => props.onAlgorithm(algorithm),
      }}
    />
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
      setButtonLabel(selected ? selected.useGeneratedValue : i18n.t("useThisEmail"));
      setGeneratedValue(undefined);
    },
    [i18n],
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

/**
 * The web's item-dialog host: share button (`SHARE_ITEM_ENTRY_POINT`), generator dialog and
 * generator.
 */
export function useWebVaultItemDialogHost(): VaultItemDialogHostOptions {
  const dialogs = useService(DialogService);
  const navigate = useNavigate();
  const shareEntryPoint = useOptionalService(
    SHARE_ITEM_ENTRY_POINT as unknown as ServiceToken<Type<unknown>>,
  );
  const host = useMemo<VaultItemDialogHostOptions>(
    () => ({
      navigate,
      renderShareButton: shareEntryPoint
        ? (cipher: CipherView) => (
            <AngularComponentHost
              component={shareEntryPoint}
              inputs={{ cipher, skipPasswordPrompt: true }}
            />
          )
        : undefined,
      serviceOverrides: [
        [
          CipherFormGenerationService as unknown as ServiceToken<unknown>,
          createWebCipherFormGenerationService(dialogs),
        ],
      ],
      renderGenerator: renderCipherFormGenerator,
    }),
    [dialogs, navigate, shareEntryPoint],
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
