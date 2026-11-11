import { formatDate } from "@angular/common";
import {
  Children,
  DragEvent,
  ReactElement,
  MouseEvent,
  ReactNode,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { firstValueFrom, of } from "rxjs";

import {
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getOptionalUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { EmergencyAccessId, UserId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { ViewPasswordHistoryService } from "@bitwarden/common/vault/abstractions/view-password-history.service";
import { CipherType, FieldType } from "@bitwarden/common/vault/enums";
import {
  BankAccountType,
  BankAccountTypeI18nKeys,
} from "@bitwarden/common/vault/enums/bank-account-type";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { LoginUriView } from "@bitwarden/common/vault/models/view/login-uri.view";
import { SshKeyView } from "@bitwarden/common/vault/models/view/ssh-key.view";
import {
  Button,
  Card,
  CardContent,
  Checkbox,
  ColorPassword,
  cx,
  FormControl,
  FormField,
  IconButton,
  Input,
  Item,
  ItemAction,
  ItemContent,
  ItemGroup,
  Link,
  PasswordInputToggle,
  Section,
  SectionHeader,
  SegmentedCard,
  Typography,
  useCopyClick,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { CreditCardNumberPipe } from "../pipes/credit-card-number.pipe";
import { CopyAction } from "../services/copy-cipher-field.service";

import {
  cardSectionTitle,
  identitySections,
  linkedTypeKey,
  parseDocumentDate,
} from "./cipher-view-data";
import { DownloadAttachment } from "./download-attachment";
import { OrgIcon, TruncatedFilename } from "./leaves";
import { TotpCopyCode, TotpCountdown } from "./totp-countdown";
import { useCopyCipherField } from "./use-copy-cipher-field";
import { PremiumBadge, VaultIcon } from "./vault-icon";

// ---------------------------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------------------------

/**
 * Local state that resets whenever `dep` changes (the `ngOnChanges` resets of the Angular
 * sections, which run on every new `cipher` input).
 */
function useStateResetOn<T>(dep: unknown, initial: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [state, setState] = useState({ dep, value: initial });
  if (state.dep !== dep) {
    setState({ dep, value: initial });
  }
  const value = state.dep === dep ? state.value : initial;
  const set = (next: T | ((prev: T) => T)) =>
    setState((prev) => ({
      dep: prev.dep,
      value: typeof next === "function" ? (next as (p: T) => T)(prev.value) : next,
    }));
  return [value, set];
}

/** `EventCollectionService.collect(type, cipher.id, false, cipher.organizationId)`. */
function useCollectCipherEvent(cipher: CipherView) {
  const events = useService(EventCollectionService);
  return (type: EventType) => events.collect(type, cipher.id, false, cipher.organizationId);
}

/** What `FormField` adds to an affix: the `bitsuffix` attribute, classes and `size`. */
type AffixProps = { className?: string; size?: "small" } & Record<`bit${string}`, string>;

/** `FormField` affixes are cloned one by one: flatten a fragment into keyed elements. */
function flat(fragment: ReactElement<{ children?: ReactNode }>): ReactNode[] {
  return Children.toArray(fragment.props.children);
}

/** `[appTextDrag]` on a label. */
export function TextDrag({
  data,
  children,
}: {
  data: string | null | undefined;
  children: ReactNode;
}) {
  return (
    <span
      draggable="true"
      className="tw-cursor-move"
      onDragStart={(event: DragEvent<HTMLSpanElement>) =>
        event.dataTransfer?.setData("text", data ?? "")
      }
    >
      {children}
    </span>
  );
}

/** `button[bitIconButton="bwi-clone"][appCopyClick][showToast]`. */
export function CopyButton({
  value,
  valueLabel,
  label,
  testId,
  size,
  disabled,
  className,
  onCopied,
  ...rest
}: AffixProps & {
  value: string | null | undefined;
  valueLabel: string;
  label: string;
  testId?: string;
  size?: "small";
  disabled?: boolean;
  className?: string;
  onCopied?: () => void;
}) {
  const copy = useCopyClick({ value: value ?? "", valueLabel, showToast: true });
  return (
    <IconButton
      type="button"
      icon="bwi-clone"
      label={label}
      size={size}
      disabled={disabled}
      className={className}
      data-testid={testId}
      {...rest}
      {...{ appcopyclick: "" }}
      onClick={() => {
        copy();
        void onCopied?.();
      }}
    />
  );
}

/** `button[bitIconButton="bwi-clone"][appCopyField]`. */
export function CopyFieldButton({
  action,
  cipher,
  label,
  ...rest
}: AffixProps & {
  action: CopyAction;
  cipher: CipherView;
  label: string;
}) {
  const { disabled, copy } = useCopyCipherField({ action, cipher });
  return (
    <IconButton
      type="button"
      icon="bwi-clone"
      label={label}
      disabled={disabled}
      {...rest}
      {...{ appcopyfield: action }}
      onClick={() => void copy()}
    />
  );
}

/** A `bitPasswordInputToggle` whose reveal collects an event, as the sections do. */
function RevealToggle({
  revealed,
  onChange,
  testId,
  ...rest
}: AffixProps & {
  revealed?: boolean;
  onChange?: (visible: boolean) => void;
  testId?: string;
}) {
  return (
    <PasswordInputToggle
      {...rest}
      type="button"
      toggled={revealed}
      onToggledChange={onChange}
      data-testid={testId}
    />
  );
}

CopyButton.rendersIconButton = true;
CopyFieldButton.rendersIconButton = true;
RevealToggle.rendersIconButton = true;

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <SectionHeader>
      <Typography as="h2" variant="h6">
        {children}
      </Typography>
    </SectionHeader>
  );
}

/** `read-only-cipher-card`. */
export function ReadOnlyCipherCard({ children }: { children: ReactNode }) {
  return <Card className="[&_bit-form-field:last-of-type]:tw-mb-0">{children}</Card>;
}

function ViewSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="tw-mb-5 bit-compact:tw-mb-4">
      <SectionTitle>{title}</SectionTitle>
      {children}
    </section>
  );
}

function ReadOnlyInput(props: {
  value: string | null | undefined;
  testId?: string;
  id?: string;
  type?: "password" | "text";
  className?: string;
}) {
  return (
    <Input
      id={props.id}
      readOnly
      type={props.type}
      value={props.value ?? ""}
      aria-readonly="true"
      className={props.className}
      data-testid={props.testId}
    />
  );
}

function useDateFormatter() {
  const i18n = useService(I18nService);
  return (value: Date | string | number | null | undefined, format: string) =>
    value == null ? "" : formatDate(value, format, i18n.translationLocale);
}

// ---------------------------------------------------------------------------------------------
// Item details (`app-item-details-v2`)
// ---------------------------------------------------------------------------------------------

const SMALL_SCREEN_WIDTH = 681;
function subscribeResize(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}
function useSmallScreen(): boolean {
  return useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth < SMALL_SCREEN_WIDTH,
    () => false,
  );
}

/** `Vfo1TerminologyService.enabled` for React. */
export function useVfo1Enabled(): boolean {
  const config = useService(ConfigService);
  const enabled$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  return useObservable(enabled$, false);
}

type DetailItem = Organization | CollectionView | FolderView;

/** `ItemDetailsV2Component.getAriaLabel`. */
export function itemDetailAriaLabel(
  item: DetailItem,
  vfo1: boolean,
  t: (key: string, ...args: string[]) => string,
): string {
  if (item instanceof Organization) {
    return t(vfo1 ? "vaultAriaLabel" : "ownerAriaLabel", item.name);
  } else if (item instanceof CollectionView) {
    return t(vfo1 ? "sharedFolderAriaLabel" : "collectionAriaLabel", item.name);
  } else if (item instanceof FolderView) {
    return t(vfo1 ? "myFolderAriaLabel" : "folderAriaLabel", item.name);
  }
  return "";
}

function itemIconClass(item: DetailItem, vfo1: boolean): string {
  if (item instanceof CollectionView) {
    const icon =
      item.type === CollectionTypes.DefaultUserCollection ? "bwi-user" : "bwi-collection-shared";
    return vfo1 && icon === "bwi-collection-shared" ? "bwi-shared-folder" : icon;
  } else if (item instanceof FolderView) {
    return "bwi-folder";
  }
  return "";
}

function itemTitle(item: DetailItem, vfo1: boolean, t: (key: string) => string): string {
  if (item instanceof CollectionView) {
    return t(vfo1 ? "sharedFolder" : "collection");
  } else if (item instanceof FolderView) {
    return t(vfo1 ? "myFolder" : "folder");
  }
  return "";
}

export type ItemDetailsProps = {
  cipher: CipherView;
  organization?: Organization;
  folder?: FolderView;
  collections?: CollectionView[];
  hideOwner?: boolean;
  /** Overrides the window-width check (tests). */
  smallScreen?: boolean;
  /** The projected `[slot=button]` content. */
  children?: ReactNode;
};

export function ItemDetails({
  cipher,
  organization,
  folder,
  collections,
  hideOwner = false,
  smallScreen,
  children,
}: ItemDetailsProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const windowSmall = useSmallScreen();
  const small = smallScreen ?? windowSmall;
  const [showAll, setShowAll] = useState(false);

  const showOwnership = Boolean(cipher.organizationId && organization && !hideOwner);
  let allItems: DetailItem[] = [];
  if (showOwnership && organization) {
    allItems.push(organization);
  }
  if ((cipher.collectionIds?.length ?? 0) > 0 && collections) {
    allItems = [...allItems, ...collections];
  }
  if (cipher.folderId && folder) {
    allItems.push(folder);
  }
  const collapsible = small && allItems.length > 2 && (cipher.collectionIds?.length ?? 0) > 1;
  const showItems = collapsible && !showAll ? allItems.slice(0, 2) : allItems;
  const ownerTitle = t(vfo1 ? "vault" : "owner");

  return (
    <section className="tw-mb-5 bit-compact:tw-mb-4">
      <Card>
        <div
          className={cx(
            "tw-flex tw-place-items-center tw-w-full",
            allItems.length > 0 && "tw-mb-2",
          )}
        >
          <div
            className="tw-flex tw-items-center tw-justify-center"
            style={{ width: 40, height: 40 }}
          >
            <VaultIcon cipher={cipher} coloredIcon />
          </div>
          <Typography
            as="h2"
            variant="h4"
            className="tw-ml-2 tw-mt-2 tw-select-auto tw-flex-1 tw-break-all tw-line-clamp-2"
            data-testid="item-name"
          >
            {cipher.name}
          </Typography>
        </div>
        <div className="tw-flex tw-flex-col tw-mt-2 md:tw-flex-row md:tw-flex-wrap">
          {!cipher.organizationId && !hideOwner && vfo1 && (
            <Typography
              as="span"
              variant="body2"
              className="tw-flex tw-items-center tw-mt-2 tw-mr-4"
              aria-label={t("myVault")}
              data-testid="item-details-list"
            >
              <i className="bwi bwi-user bwi-lg" aria-hidden="true" title={ownerTitle} />
              <span aria-hidden="true" className="tw-pl-1.5">
                {t("myVault")}
              </span>
            </Typography>
          )}
          {showItems.map((item, index) => (
            <Typography
              key={item.id}
              as="span"
              variant="body2"
              className={cx(
                "tw-flex tw-items-center tw-mt-2 tw-mr-4",
                index === showItems.length - 1 && small && "tw-mb-2",
              )}
              aria-label={itemDetailAriaLabel(item, vfo1, t)}
              data-testid="item-details-list"
            >
              {showOwnership && index === 0 ? (
                <OrgIcon
                  tierType={organization!.productTierType}
                  size="large"
                  title={ownerTitle}
                />
              ) : (
                <i
                  className={cx("bwi bwi-lg", itemIconClass(item, vfo1))}
                  aria-hidden="true"
                  title={itemTitle(item, vfo1, t)}
                />
              )}
              <span aria-hidden="true" className="tw-pl-1.5">
                {item.name}
              </span>
            </Typography>
          ))}
          {allItems.length === 0 && (
            <Typography
              as="span"
              variant="body2"
              className="tw-flex tw-items-center tw-mt-2 tw-mr-4"
              aria-label={t("noneFolder")}
            >
              <i className="bwi bwi-folder bwi-lg" aria-hidden="true" title={t("folder")} />
              <span aria-hidden="true" className="tw-pl-1.5">
                {t("noneFolder")}
              </span>
            </Typography>
          )}
          {collapsible && (
            <Link
              as="button"
              type="button"
              linkType="primary"
              className="tw-mt-1.5"
              onClick={() => setShowAll((value) => !value)}
            >
              <Typography as="span" variant="body2">
                {t(showAll ? "showLess" : "showMore")}
              </Typography>
            </Link>
          )}
        </div>
        {children}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Login credentials (`app-login-credentials-view`)
// ---------------------------------------------------------------------------------------------

export type LoginCredentialsViewProps = {
  cipher: CipherView;
  activeUserId: UserId | null;
  showChangePasswordLink: boolean;
  changePasswordLink?: string;
  onChangePassword?: () => void;
  hasAnonymousPremium?: boolean;
};

export function LoginCredentialsView({
  cipher,
  activeUserId,
  showChangePasswordLink,
  changePasswordLink,
  onChangePassword,
  hasAnonymousPremium = false,
}: LoginCredentialsViewProps) {
  const { t } = useI18n();
  const billing = useService(BillingAccountProfileStateService);
  const collect = useCollectCipherEvent(cipher);
  const format = useDateFormatter();
  const login = cipher.login;

  const premium$ = useMemo(
    () => (activeUserId ? billing.hasPremiumFromAnySource$(activeUserId) : of(hasAnonymousPremium)),
    [activeUserId, billing, hasAnonymousPremium],
  );
  const premium = useObservable(premium$, false);
  const [revealed, setRevealed] = useStateResetOn(cipher, false);
  const [showCount, setShowCount] = useStateResetOn(cipher, false);
  const [totpCopy, setTotpCopy] = useStateResetOn<TotpCopyCode | undefined>(cipher, undefined);

  const passkeyValue = `${t("dateCreated")} ${format(login.fido2Credentials?.[0]?.creationDate, "short")}`;

  const togglePassword = async (visible: boolean) => {
    setRevealed(visible);
    if (visible) {
      await collect(EventType.Cipher_ClientToggledPasswordVisible);
    }
  };

  return (
    <ViewSection title={t("loginCredentials")}>
      <ReadOnlyCipherCard>
        {login.username && (
          <FormField
            label={<TextDrag data={login.username}>{t("username")}</TextDrag>}
            suffix={
              <CopyButton
                value={login.username}
                valueLabel={t("username")}
                label={t("copyUsername")}
                testId="copy-username"
              />
            }
          >
            <ReadOnlyInput
              id="userName"
              type="text"
              value={login.username}
              testId="login-username"
            />
          </FormField>
        )}
        {login.password && (
          <FormField
            label={
              <span id="password-label">
                <TextDrag data={login.password}>{t("password")}</TextDrag>
              </span>
            }
            hint={
              showChangePasswordLink ? (
                <span className="tw-flex tw-mb-3 tw-items-center">
                  <i className="bwi bwi-exclamation-triangle tw-text-warning" aria-hidden="true" />
                  <span className="tw-ml-2 tw-mr-1">{t("atRiskPassword")}</span>
                  {changePasswordLink && (
                    <Link
                      href={changePasswordLink}
                      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                        // `appStopClick`
                        event.preventDefault();
                        event.stopPropagation();
                        onChangePassword?.();
                      }}
                    >
                      {t("changeNow")}
                    </Link>
                  )}
                </span>
              ) : undefined
            }
            suffix={flat(
              <>
                {cipher.viewPassword && revealed && (
                  <IconButton
                    type="button"
                    icon="bwi-numbered-list"
                    data-testid="toggle-password-count"
                    label={t(showCount ? "hideCharacterCount" : "showCharacterCount")}
                    aria-expanded={showCount}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setShowCount((value) => !value);
                    }}
                  />
                )}
                {cipher.viewPassword && (
                  <RevealToggle
                    revealed={revealed}
                    onChange={(v) => void togglePassword(v)}
                    testId="toggle-password"
                  />
                )}
                {cipher.viewPassword && (
                  <CopyButton
                    value={login.password}
                    valueLabel={t("password")}
                    label={t("copyPassword")}
                    testId="copy-password"
                    onCopied={() => void collect(EventType.Cipher_ClientCopiedPassword)}
                  />
                )}
              </>,
            )}
          >
            <ReadOnlyInput
              id="password"
              type="password"
              className={cx(revealed && "tw-hidden")}
              value={revealed ? login.password : login.maskedPassword}
              testId="login-password"
            />
            {revealed && (
              <span
                role="textbox"
                tabIndex={0}
                data-testid="login-password-color"
                aria-readonly="true"
                aria-labelledby="password-label"
              >
                <ColorPassword className="tw-font-mono" password={login.password} />
              </span>
            )}
          </FormField>
        )}
        {showCount && revealed && (
          <div className={cx(!login.totp && "tw-mt-3", "tw-mb-2")}>
            <ColorPassword password={login.password} showCount />
          </div>
        )}
        {(login.fido2Credentials?.length ?? 0) > 0 && (
          <FormField label={<TextDrag data={passkeyValue}>{t("typePasskey")}</TextDrag>}>
            <ReadOnlyInput id="fido" type="text" value={passkeyValue} testId="login-passkey" />
          </FormField>
        )}
        {login.totp && (
          <FormField
            label={
              <TextDrag data={totpCopy?.totpCode}>
                <span className="tw-flex tw-items-center tw-gap-2">
                  {t("verificationCodeTotp")}
                  {/* Hidden in anonymous contexts where `hasAnonymousPremium` is true. */}
                  {!premium && <PremiumBadge organizationId={cipher.organizationId} />}
                </span>
              </TextDrag>
            }
            suffix={flat(
              <>
                {premium && <TotpCountdown cipher={cipher} onSendCopyCode={setTotpCopy} />}
                <CopyButton
                  value={totpCopy?.totpCode}
                  valueLabel={t("verificationCodeTotp")}
                  label={t("copyVerificationCode")}
                  testId="copy-totp"
                  disabled={!premium}
                  className="disabled:tw-cursor-default"
                />
              </>,
            )}
          >
            <ReadOnlyInput
              id="totp"
              type={premium ? "text" : "password"}
              value={totpCopy?.totpCodeFormatted || "*** ***"}
              testId="login-totp"
              className="tw-font-mono"
            />
          </FormField>
        )}
      </ReadOnlyCipherCard>
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Autofill options (`app-autofill-options-view`)
// ---------------------------------------------------------------------------------------------

export function AutofillOptionsView({
  loginUris,
  cipherId,
}: {
  loginUris: LoginUriView[];
  cipherId: string;
}) {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const cipherService = useService(CipherService);
  const platformUtils = useService(PlatformUtilsService);

  const openWebsite = async (uri: string) => {
    const userId = await firstValueFrom(getOptionalUserId(accounts.activeAccount$));
    // Shown in anonymous contexts too, where there is no user.
    if (userId) {
      await cipherService.updateLastLaunchedDate(cipherId, userId);
    }
    platformUtils.launchUri(uri);
  };

  return (
    <ViewSection title={t("autofillOptions")}>
      <Card>
        {loginUris.map((login, index) => (
          <FormField
            key={index}
            disableMargin={index === loginUris.length - 1}
            data-testid="autofill-view-list"
            label={t("website")}
            suffix={flat(
              <>
                <IconButton
                  type="button"
                  icon="bwi-external-link"
                  data-testid="launch-website"
                  label={`${t("launch")} ${login.hostOrUri}`}
                  onClick={() => void openWebsite(login.launchUri)}
                />
                <CopyButton
                  value={login.uri}
                  valueLabel={t("website")}
                  label={t("copyWebsite")}
                  testId="copy-website"
                />
              </>,
            )}
          >
            <ReadOnlyInput type="text" value={login.hostOrUri} testId="login-website" />
          </FormField>
        ))}
      </Card>
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Card details (`app-card-details-view`)
// ---------------------------------------------------------------------------------------------

const creditCardNumber = new CreditCardNumberPipe();

export function CardDetailsView({ cipher }: { cipher: CipherView }) {
  const { t } = useI18n();
  const collect = useCollectCipherEvent(cipher);
  const card = cipher.card;
  const [revealNumber, setRevealNumber] = useStateResetOn(cipher, false);
  const [revealCode, setRevealCode] = useStateResetOn(cipher, false);
  const [titleKey, brand] = cardSectionTitle(card.brand);

  const toggle = async (visible: boolean, event: EventType) => {
    if (event === EventType.Cipher_ClientToggledCardNumberVisible) {
      setRevealNumber(visible);
    } else if (event === EventType.Cipher_ClientToggledCardCodeVisible) {
      setRevealCode(visible);
    }
    if (visible) {
      await collect(event);
    }
  };

  return (
    <ViewSection title={brand ? t(titleKey, brand) : t(titleKey)}>
      <ReadOnlyCipherCard>
        {card.cardholderName && (
          <FormField
            label={<TextDrag data={card.cardholderName}>{t("cardholderName")}</TextDrag>}
            suffix={
              <CopyButton
                value={card.cardholderName}
                valueLabel={t("cardholderName")}
                label={t("copyCardholderName")}
                testId="copy-cardholder-name"
              />
            }
          >
            <ReadOnlyInput
              id="cardholderName"
              type="text"
              value={card.cardholderName}
              testId="cardholder-name"
            />
          </FormField>
        )}
        {card.number && (
          <FormField
            label={<TextDrag data={card.number}>{t("number")}</TextDrag>}
            suffix={flat(
              <>
                <RevealToggle
                  revealed={revealNumber}
                  testId="toggle-number"
                  onChange={(v) => void toggle(v, EventType.Cipher_ClientToggledCardNumberVisible)}
                />
                <CopyButton
                  value={card.number}
                  valueLabel={t("number")}
                  label={t("copyNumber")}
                  testId="copy-number"
                />
              </>,
            )}
          >
            <ReadOnlyInput
              id="cardNumber"
              type="password"
              value={creditCardNumber.transform(card.number, card.brand)}
              testId="cardholder-number"
              className="tw-font-mono"
            />
          </FormField>
        )}
        {card.expiration && (
          <FormField label={<TextDrag data={card.expiration}>{t("expiration")}</TextDrag>}>
            <ReadOnlyInput
              id="expiration"
              type="text"
              value={card.expiration}
              testId="cardholder-expiration"
            />
          </FormField>
        )}
        {card.code && (
          <FormField
            label={<TextDrag data={card.code}>{t("securityCode")}</TextDrag>}
            suffix={flat(
              <>
                <RevealToggle
                  revealed={revealCode}
                  testId="toggle-code"
                  onChange={(v) => void toggle(v, EventType.Cipher_ClientToggledCardCodeVisible)}
                />
                <CopyButton
                  value={card.code}
                  valueLabel={t("securityCode")}
                  label={t("copySecurityCode")}
                  testId="copy-code"
                  onCopied={() => void toggle(true, EventType.Cipher_ClientCopiedCardCode)}
                />
              </>,
            )}
          >
            <ReadOnlyInput
              id="securityCode"
              type="password"
              value={card.code}
              testId="cardholder-code"
              className="tw-font-mono"
            />
          </FormField>
        )}
      </ReadOnlyCipherCard>
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Identity (`app-view-identity-sections`)
// ---------------------------------------------------------------------------------------------

function IdentityField({
  label,
  value,
  id,
  testId,
  copyLabel,
  copyTestId,
  secret = false,
  toggleTestId,
}: {
  label: string;
  value: string;
  id: string;
  testId: string;
  copyLabel: string;
  copyTestId?: string;
  secret?: boolean;
  toggleTestId?: string;
}) {
  return (
    <FormField
      label={<TextDrag data={value}>{label}</TextDrag>}
      suffix={flat(
        <>
          {secret && <RevealToggle testId={toggleTestId} />}
          <CopyButton value={value} valueLabel={label} label={copyLabel} testId={copyTestId} />
        </>,
      )}
    >
      <Input
        id={id}
        type={secret ? "password" : undefined}
        value={value}
        readOnly
        data-testid={testId}
      />
    </FormField>
  );
}

export function IdentitySectionsView({ cipher }: { cipher: CipherView | null }) {
  const { t } = useI18n();
  const identity = cipher?.identity;
  const sections = identitySections(cipher);
  if (!identity) {
    return null;
  }
  return (
    <>
      {sections.personal && (
        <ViewSection title={t("personalDetails")}>
          <ReadOnlyCipherCard>
            {identity.fullName && (
              <IdentityField
                label={t("name")}
                value={identity.fullName}
                id="fullName"
                testId="name"
                copyLabel={t("copyName")}
                copyTestId="copy-name"
              />
            )}
            {identity.username && (
              <IdentityField
                label={t("username")}
                value={identity.username}
                id="username"
                testId="username"
                copyLabel={t("copyUsername")}
              />
            )}
            {identity.company && (
              <IdentityField
                label={t("company")}
                value={identity.company}
                id="company"
                testId="company"
                copyLabel={t("copyCompany")}
                copyTestId="copy-company"
              />
            )}
          </ReadOnlyCipherCard>
        </ViewSection>
      )}
      {sections.identification && (
        <ViewSection title={t("identification")}>
          <ReadOnlyCipherCard>
            {identity.ssn && (
              <IdentityField
                label={t("ssn")}
                value={identity.ssn}
                id="ssn"
                testId="ssn"
                copyLabel={t("copySSN")}
                copyTestId="copy-ssn"
                secret
                toggleTestId="ssn-toggle"
              />
            )}
            {identity.passportNumber && (
              <IdentityField
                label={t("passportNumber")}
                value={identity.passportNumber}
                id="passportNumber"
                testId="passport"
                copyLabel={t("copyPassportNumber")}
                copyTestId="copy-passport"
                secret
                toggleTestId="passport-toggle"
              />
            )}
            {identity.licenseNumber && (
              <IdentityField
                label={t("licenseNumber")}
                value={identity.licenseNumber}
                id="licenseNumber"
                testId="license"
                copyLabel={t("copyLicenseNumber")}
                copyTestId="copy-license"
              />
            )}
          </ReadOnlyCipherCard>
        </ViewSection>
      )}
      {sections.contact && (
        <ViewSection title={t("contactInfo")}>
          <ReadOnlyCipherCard>
            {identity.email && (
              <IdentityField
                label={t("email")}
                value={identity.email}
                id="email"
                testId="email"
                copyLabel={t("copyEmail")}
                copyTestId="copy-email"
              />
            )}
            {identity.phone && (
              <IdentityField
                label={t("phone")}
                value={identity.phone}
                id="phone"
                testId="phone"
                copyLabel={t("copyPhone")}
                copyTestId="copy-phone"
              />
            )}
            {sections.address && (
              <FormField
                label={<TextDrag data={sections.address}>{t("address")}</TextDrag>}
                suffix={
                  <CopyButton
                    value={sections.address}
                    valueLabel={t("address")}
                    label={t("copyAddress")}
                    testId="copy-address"
                  />
                }
              >
                <Input
                  as="textarea"
                  id="address"
                  className="tw-resize-none"
                  value={sections.address}
                  rows={sections.addressRows}
                  readOnly
                  data-testid="address"
                />
              </FormField>
            )}
          </ReadOnlyCipherCard>
        </ViewSection>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// SSH key (`app-sshkey-view`)
// ---------------------------------------------------------------------------------------------

export function SshKeyViewSection({ sshKey }: { sshKey: SshKeyView }) {
  const { t } = useI18n();
  const [reveal, setReveal] = useStateResetOn(sshKey, false);
  return (
    <ViewSection title={t("typeSshKey")}>
      <ReadOnlyCipherCard>
        <FormField
          label={t("sshPrivateKey")}
          suffix={flat(
            <>
              <RevealToggle revealed={reveal} onChange={setReveal} testId="toggle-privateKey" />
              <CopyButton
                value={sshKey.privateKey}
                valueLabel={t("sshPrivateKey")}
                label={t("copyPrivateKey")}
              />
            </>,
          )}
        >
          <ReadOnlyInput type="password" value={sshKey.privateKey} testId="private-key" />
        </FormField>
        <FormField
          label={t("sshPublicKey")}
          suffix={
            <CopyButton
              value={sshKey.publicKey}
              valueLabel={t("sshPublicKey")}
              label={t("copyPublicKey")}
            />
          }
        >
          <ReadOnlyInput value={sshKey.publicKey} testId="public-key" />
        </FormField>
        <FormField
          label={t("sshFingerprint")}
          suffix={
            <CopyButton
              value={sshKey.keyFingerprint}
              valueLabel={t("sshFingerprint")}
              label={t("copyFingerprint")}
            />
          }
        >
          <ReadOnlyInput value={sshKey.keyFingerprint} testId="fingerprint" />
        </FormField>
      </ReadOnlyCipherCard>
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Bank account, driver's license, passport (copy through `appCopyField`)
// ---------------------------------------------------------------------------------------------

type DocField = {
  key: string;
  label: string;
  value: string | null | undefined;
  testId?: string;
  copy?: { action: CopyAction; label: string };
  reveal?: { event: EventType; testId?: string };
};

function DocumentFields({ cipher, fields }: { cipher: CipherView; fields: DocField[] }) {
  const collect = useCollectCipherEvent(cipher);
  const [revealed, setRevealed] = useStateResetOn<Record<string, boolean>>(cipher, {});
  const toggle = async (key: string, event: EventType, visible: boolean) => {
    setRevealed((prev) => ({ ...prev, [key]: visible }));
    if (visible) {
      await collect(event);
    }
  };
  return (
    <ReadOnlyCipherCard>
      {fields
        .filter((field) => field.value)
        .map((field) => (
          <FormField
            key={field.key}
            label={field.label}
            suffix={
              field.reveal || field.copy
                ? flat(
                    <>
                      {field.reveal && (
                        <RevealToggle
                          revealed={revealed[field.key] ?? false}
                          testId={field.reveal.testId}
                          onChange={(v) => void toggle(field.key, field.reveal!.event, v)}
                        />
                      )}
                      {field.copy && (
                        <CopyFieldButton
                          action={field.copy.action}
                          cipher={cipher}
                          label={field.copy.label}
                        />
                      )}
                    </>,
                  )
                : undefined
            }
          >
            <ReadOnlyInput
              type={field.reveal ? "password" : undefined}
              value={field.value}
              testId={field.testId}
            />
          </FormField>
        ))}
    </ReadOnlyCipherCard>
  );
}

export function BankAccountViewSection({ cipher }: { cipher: CipherView }) {
  const { t } = useI18n();
  const bank = cipher.bankAccount;
  const typeKey = bank.accountType
    ? BankAccountTypeI18nKeys[bank.accountType as BankAccountType]
    : undefined;
  const accountType = bank.accountType ? (typeKey ? t(typeKey) : bank.accountType) : undefined;
  return (
    <ViewSection title={t("bankAccountDetails")}>
      <DocumentFields
        cipher={cipher}
        fields={[
          { key: "bankName", label: t("bankName"), value: bank.bankName, testId: "bank-name" },
          {
            key: "nameOnAccount",
            label: t("nameOnAccount"),
            value: bank.nameOnAccount,
            testId: "name-on-account",
            copy: { action: "nameOnAccount", label: t("copyNameOnAccount") },
          },
          {
            key: "accountType",
            label: t("bankAccountType"),
            value: accountType,
            testId: "account-type",
          },
          {
            key: "accountNumber",
            label: t("accountNumber"),
            value: bank.accountNumber,
            testId: "account-number",
            reveal: {
              event: EventType.Cipher_ClientToggledBankAccountNumberVisible,
              testId: "toggle-account-number",
            },
            copy: { action: "accountNumber", label: t("copyAccountNumber") },
          },
          {
            key: "routingNumber",
            label: t("bankRoutingNumber"),
            value: bank.routingNumber,
            testId: "routing-number",
            copy: { action: "routingNumber", label: t("copyRoutingNumber") },
          },
          {
            key: "branchNumber",
            label: t("branchNumber"),
            value: bank.branchNumber,
            testId: "branch-number",
            copy: { action: "branchNumber", label: t("copyBranchNumber") },
          },
          {
            key: "pin",
            label: t("pin"),
            value: bank.pin,
            testId: "pin",
            reveal: {
              event: EventType.Cipher_ClientToggledBankAccountPinVisible,
              testId: "toggle-pin",
            },
            copy: { action: "pin", label: t("copyPin") },
          },
          {
            key: "swiftCode",
            label: t("swiftCode"),
            value: bank.swiftCode,
            testId: "swift-code",
            reveal: {
              event: EventType.Cipher_ClientToggledSwiftCodeVisible,
              testId: "toggle-swift-code",
            },
            copy: { action: "swiftCode", label: t("copySwiftCode") },
          },
          {
            key: "iban",
            label: t("iban"),
            value: bank.iban,
            testId: "iban",
            reveal: { event: EventType.Cipher_ClientToggledIbanVisible, testId: "toggle-iban" },
            copy: { action: "iban", label: t("copyIban") },
          },
          {
            key: "bankContactPhone",
            label: t("bankContactPhone"),
            value: bank.bankContactPhone,
            testId: "bank-contact-phone",
          },
        ]}
      />
    </ViewSection>
  );
}

/** `formatDate` of the passport (`allowYearMonth`) and driver's license views. */
export function formatDocumentDate(
  dateStr: string | undefined,
  allowYearMonth: boolean,
  locale: string,
): string {
  if (!dateStr) {
    return "";
  }
  const parsed = parseDocumentDate(dateStr, allowYearMonth);
  if (parsed) {
    return formatDate(parsed.date, parsed.format, locale);
  }
  // Passport: the year alone; driver's license: the text as is.
  return allowYearMonth ? (dateStr.split("-")[0] ?? dateStr) : dateStr;
}

function useDocumentDate(allowYearMonth: boolean) {
  const i18n = useService(I18nService);
  return (dateStr: string | undefined) =>
    formatDocumentDate(dateStr, allowYearMonth, i18n.translationLocale);
}

export function DriversLicenseViewSection({ cipher }: { cipher: CipherView }) {
  const { t } = useI18n();
  const date = useDocumentDate(false);
  const dl = cipher.driversLicense;
  return (
    <ViewSection title={t("driversLicenseDetails")}>
      <DocumentFields
        cipher={cipher}
        fields={[
          {
            key: "firstName",
            label: t("firstName"),
            value: dl.firstName,
            copy: { action: "firstNameLicense", label: t("copyFirstName") },
          },
          {
            key: "middleName",
            label: t("middleName"),
            value: dl.middleName,
            copy: { action: "middleNameLicense", label: t("copyMiddleName") },
          },
          {
            key: "lastName",
            label: t("lastName"),
            value: dl.lastName,
            copy: { action: "lastNameLicense", label: t("copyLastName") },
          },
          {
            key: "licenseNumber",
            label: t("licenseNumber"),
            value: dl.licenseNumber,
            reveal: { event: EventType.Cipher_ClientToggledLicenseNumberVisible },
            copy: { action: "licenseNumber", label: t("copyLicenseNumber") },
          },
          {
            key: "dateOfBirth",
            label: t("dateOfBirth"),
            value: dl.dateOfBirth && date(dl.dateOfBirth),
          },
          { key: "issuingCountry", label: t("issuingCountry"), value: dl.issuingCountry },
          { key: "issuingState", label: t("issuingState"), value: dl.issuingState },
          { key: "issuingAuthority", label: t("issuingAuthority"), value: dl.issuingAuthority },
          { key: "issueDate", label: t("issueDate"), value: dl.issueDate && date(dl.issueDate) },
          {
            key: "expirationDate",
            label: t("expirationDate"),
            value: dl.expirationDate && date(dl.expirationDate),
          },
          { key: "licenseClass", label: t("licenseClass"), value: dl.licenseClass },
        ]}
      />
    </ViewSection>
  );
}

export function PassportViewSection({ cipher }: { cipher: CipherView }) {
  const { t } = useI18n();
  const date = useDocumentDate(true);
  const p = cipher.passport;
  return (
    <ViewSection title={t("passportDetails")}>
      <DocumentFields
        cipher={cipher}
        fields={[
          {
            key: "givenName",
            label: t("firstName"),
            value: p.givenName,
            testId: "firstName",
            copy: { action: "givenName", label: t("copyFirstName") },
          },
          {
            key: "surname",
            label: t("lastName"),
            value: p.surname,
            testId: "lastName",
            copy: { action: "surname", label: t("copyLastName") },
          },
          {
            key: "dateOfBirth",
            label: t("dateOfBirth"),
            value: p.dateOfBirth && date(p.dateOfBirth),
            testId: "date-of-birth",
          },
          { key: "sex", label: t("sex"), value: p.sex, testId: "sex" },
          { key: "birthPlace", label: t("birthPlace"), value: p.birthPlace, testId: "birth-place" },
          {
            key: "nationality",
            label: t("nationality"),
            value: p.nationality,
            testId: "nationality",
          },
          {
            key: "passportNumber",
            label: t("passportNumber"),
            value: p.passportNumber,
            testId: "passport-number",
            reveal: { event: EventType.Cipher_ClientToggledPassportNumberVisible },
            copy: { action: "passportNumber", label: t("copyPassportNumber") },
          },
          {
            key: "passportType",
            label: t("passportType"),
            value: p.passportType,
            testId: "passport-type",
          },
          {
            key: "nationalIdentificationNumber",
            label: t("nationalIdentificationNumber"),
            value: p.nationalIdentificationNumber,
            testId: "national-identification-number",
            reveal: { event: EventType.Cipher_ClientToggledNationalIdentificationNumberVisible },
            copy: {
              action: "nationalIdentificationNumber",
              label: t("copyNationalIdentificationNumber"),
            },
          },
          {
            key: "issuingCountry",
            label: t("issuingCountry"),
            value: p.issuingCountry,
            testId: "issuing-country",
          },
          {
            key: "issuingAuthority",
            label: t("issuingAuthority"),
            value: p.issuingAuthority,
            testId: "issuing-authority",
          },
          {
            key: "issueDate",
            label: t("issueDate"),
            value: p.issueDate && date(p.issueDate),
            testId: "issue-date",
          },
          {
            key: "expirationDate",
            label: t("expirationDate"),
            value: p.expirationDate && date(p.expirationDate),
            testId: "expiration-date",
          },
        ]}
      />
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Additional options (`app-additional-options`)
// ---------------------------------------------------------------------------------------------

export function AdditionalOptionsView({ notes }: { notes: string }) {
  const { t } = useI18n();
  return (
    <ViewSection title={t("additionalOptions")}>
      <Card className="[&_bit-form-field:last-of-type]:tw-mb-0">
        <FormField
          label={<TextDrag data={notes}>{t("note")}</TextDrag>}
          suffix={
            <CopyButton value={notes} valueLabel={t("note")} label={t("copyNotes")} size="small" />
          }
        >
          <Input as="textarea" readOnly id="notes" rows={5} aria-readonly="true" value={notes} />
        </FormField>
      </Card>
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Custom fields (`app-custom-fields-v2`)
// ---------------------------------------------------------------------------------------------

export function CustomFieldsView({ cipher }: { cipher: CipherView }) {
  const { t } = useI18n();
  const collect = useCollectCipherEvent(cipher);
  const [revealed, setRevealed] = useStateResetOn<number[]>(cipher, []);
  // Angular does not reset the character-count list on a new cipher.
  const [counts, setCounts] = useState<number[]>([]);
  const fields = cipher.fields ?? [];

  const emptyLabel = (field: FieldView) =>
    field.value ? undefined : `${field.name}, ${t("noValueEntered")}`;

  const toggleHidden = async (visible: boolean, index: number) => {
    setRevealed((prev) => (visible ? [...prev, index] : prev.filter((i) => i !== index)));
    if (visible) {
      await collect(EventType.Cipher_ClientToggledHiddenFieldVisible);
    }
  };

  return (
    <ViewSection title={t("customFields")}>
      <Card>
        {fields.map((field, i) => {
          const isRevealed = revealed.includes(i);
          const showCount = counts.includes(i);
          return (
            <div
              key={i}
              className={cx(
                "tw-border-secondary-300 [&_bit-form-field:last-of-type]:tw-mb-0",
                i < fields.length - 1 && "tw-mb-4",
              )}
              data-testid="custom-field"
            >
              {field.type === FieldType.Text && (
                <FormField
                  label={<TextDrag data={field.value}>{field.name}</TextDrag>}
                  suffix={
                    field.value ? (
                      <CopyButton
                        value={field.value}
                        valueLabel={field.name}
                        label={t("copyCustomField", field.name)}
                        testId="copy-custom-field"
                      />
                    ) : undefined
                  }
                >
                  <Input
                    as="textarea"
                    readOnly
                    value={field.value ?? ""}
                    aria-readonly="true"
                    aria-label={emptyLabel(field)}
                  />
                </FormField>
              )}
              {field.type === FieldType.Hidden && (
                <FormField
                  label={<TextDrag data={field.value}>{field.name}</TextDrag>}
                  suffix={flat(
                    <>
                      {cipher.viewPassword && isRevealed && (
                        <IconButton
                          type="button"
                          icon="bwi-numbered-list"
                          data-testid="toggle-hidden-field-value-count"
                          label={t(showCount ? "hideCharacterCount" : "showCharacterCount")}
                          aria-expanded={showCount}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setCounts((prev) =>
                              prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i],
                            );
                          }}
                        />
                      )}
                      {cipher.viewPassword && field.value && (
                        <RevealToggle
                          revealed={isRevealed}
                          onChange={(v) => void toggleHidden(v, i)}
                        />
                      )}
                      {cipher.viewPassword && field.value && (
                        <CopyButton
                          value={field.value}
                          valueLabel={field.name}
                          label={t("copyCustomField", field.name)}
                          onCopied={() => void collect(EventType.Cipher_ClientCopiedHiddenField)}
                        />
                      )}
                    </>,
                  )}
                >
                  {isRevealed ? (
                    <Input
                      as="textarea"
                      readOnly
                      value={field.value ?? ""}
                      aria-readonly="true"
                      className="tw-font-mono"
                    />
                  ) : (
                    <Input
                      readOnly
                      type="password"
                      value={field.value ?? ""}
                      aria-readonly="true"
                      aria-label={emptyLabel(field)}
                      className="tw-font-mono"
                    />
                  )}
                </FormField>
              )}
              {showCount && isRevealed && (
                <div className="tw-mt-3 tw-mb-2">
                  <ColorPassword password={field.value} showCount />
                </div>
              )}
              {field.type === FieldType.Boolean && (
                <FormControl label={<TextDrag data={field.value}>{field.name}</TextDrag>}>
                  <Checkbox
                    checked={field.value === "true"}
                    aria-readonly="true"
                    disabled
                    readOnly
                  />
                </FormControl>
              )}
              {field.type === FieldType.Linked && (
                <FormField label={`${t("cfTypeLinked")}: ${field.name}`}>
                  <ReadOnlyInput
                    type="text"
                    value={(() => {
                      const key = linkedTypeKey(cipher.type as CipherType, field.linkedId);
                      return key ? t(key) : null;
                    })()}
                  />
                </FormField>
              )}
            </div>
          );
        })}
      </Card>
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Attachments (`app-attachments-v2-view`)
// ---------------------------------------------------------------------------------------------

export function AttachmentsView({
  cipher,
  emergencyAccessId,
  admin = false,
}: {
  cipher: CipherView;
  emergencyAccessId?: EmergencyAccessId;
  admin?: boolean;
}) {
  const { t } = useI18n();
  const name = (attachment: AttachmentView) =>
    attachment.hasDecryptionError ? t("errorCannotDecrypt") : (attachment.fileName ?? "");
  return (
    <ViewSection title={t("attachments")}>
      <ItemGroup>
        {(cipher.attachments ?? []).map((attachment) => (
          <Item
            key={attachment.id}
            end={
              <ItemAction className="tw-pr-4 [@media(min-width:650px)]:tw-pr-6">
                <DownloadAttachment
                  admin={admin}
                  cipher={cipher}
                  attachment={attachment}
                  checkPwReprompt
                  emergencyAccessId={emergencyAccessId}
                />
              </ItemAction>
            }
          >
            <ItemContent
              secondary={
                attachment.hasDecryptionError ? undefined : (
                  <span data-testid="file-size">{attachment.sizeName}</span>
                )
              }
            >
              <span data-testid="file-name">
                <TruncatedFilename filename={name(attachment)} />
              </span>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </ViewSection>
  );
}

// ---------------------------------------------------------------------------------------------
// Item history (`app-item-history-v2`)
// ---------------------------------------------------------------------------------------------

export function ItemHistoryView({ cipher }: { cipher: CipherView }) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const history = useService(ViewPasswordHistoryService);
  const format = useDateFormatter();
  const viewPasswordHistory = (): void => {
    void history.viewPasswordHistory(cipher);
  };

  const rows: { labelKey: string; date: Date | null | undefined }[] = [
    { labelKey: "lastEdited", date: cipher.revisionDate },
    { labelKey: "dateCreated", date: cipher.creationDate },
  ];
  if (cipher.passwordRevisionDisplayDate) {
    rows.push({ labelKey: "datePasswordUpdated", date: cipher.passwordRevisionDisplayDate });
  }

  return (
    <Section disableMargin>
      <SectionTitle>{t("itemHistory")}</SectionTitle>
      {vfo1 ? (
        <SegmentedCard>
          {rows.map((row) => (
            <CardContent key={row.labelKey}>
              <div className="tw-flex tw-gap-2 tw-text-fg-body">
                <span className="tw-flex-1 tw-font-semibold tw-text-sm">{t(row.labelKey)}</span>
                <span className="tw-flex-1 tw-text-sm tw-text-right">
                  {format(row.date, "medium")}
                </span>
              </div>
            </CardContent>
          ))}
          {cipher.hasPasswordHistory && (
            <CardContent>
              <Button
                buttonType="secondary"
                block
                startIcon="bwi-clock"
                type="button"
                onClick={viewPasswordHistory}
              >
                {t("passwordHistory")}
              </Button>
            </CardContent>
          )}
        </SegmentedCard>
      ) : (
        <Card>
          <p className="tw-mb-1 tw-text-xs tw-text-muted tw-select-all">
            <span className="tw-font-medium">{t("lastEdited")}:</span>{" "}
            {format(cipher.revisionDate, "medium")}
          </p>
          <p
            className={cx(
              "tw-text-xs tw-text-muted tw-select-all",
              cipher.hasPasswordHistory ? "tw-mb-1" : "tw-mb-0",
            )}
          >
            <span className="tw-font-medium">{t("dateCreated")}:</span>{" "}
            {format(cipher.creationDate, "medium")}
          </p>
          {cipher.passwordRevisionDisplayDate && (
            <p
              className={cx(
                "tw-text-xs tw-text-muted tw-select-all",
                cipher.hasPasswordHistory && "tw-mb-3",
              )}
            >
              <span className="tw-font-medium">{t("datePasswordUpdated")}:</span>{" "}
              {format(cipher.passwordRevisionDisplayDate, "medium")}
            </p>
          )}
          {cipher.hasPasswordHistory && (
            <Link as="button" type="button" className="tw-text-sm" onClick={viewPasswordHistory}>
              {t("passwordHistory")}
            </Link>
          )}
        </Card>
      )}
    </Section>
  );
}
