import {
  ComponentProps,
  FormEvent,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { firstValueFrom, map, pairwise, startWith } from "rxjs";

import { Party, BitwardenIcon } from "@bitwarden/assets/svg";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { DomainSettingsService as DomainSettingsServiceToken } from "@bitwarden/common/autofill/services/domain-settings.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { DeviceType } from "@bitwarden/common/enums";
import { UpdateDomainsRequest } from "@bitwarden/common/models/request/update-domains.request";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Theme, ThemeTypes } from "@bitwarden/common/platform/enums";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { StateProvider } from "@bitwarden/common/platform/state";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { VaultMessages } from "@bitwarden/common/vault/enums/vault-messages.enum";
import { getWebStoreUrl } from "@bitwarden/common/vault/utils/get-web-store-url";
import {
  Badge,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Checkbox,
  Container,
  DialogService,
  FormControl,
  FormField,
  Header,
  IconButton,
  IconTile,
  Input,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  PopoverTrigger,
  Select,
  SelectOption,
  SimpleDialog,
  Spinner,
  Svg,
  Table,
  TableCell,
  TableRow,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { VaultCopyButtonsService } from "@bitwarden/vault/services/vault-copy-buttons.service";

import { SETUP_EXTENSION_DISMISSED } from "../../app/vault/guards/setup-extension-dismissed.state";
import {
  BrowserExtensionPromptService,
  BrowserPromptState,
} from "../../app/vault/services/browser-extension-prompt.service";
import { WebBrowserInteractionService } from "../../app/vault/services/web-browser-interaction.service";

type LocaleOption = { name: string; value: string | null };
type ThemeOption = { name: string; value: Theme };

function RouterAnchor({
  to,
  children,
  ...props
}: { to: string; children: ReactNode } & Omit<
  Extract<ComponentProps<typeof Button>, { as: "a" }>,
  "as" | "href"
>) {
  const navigate = useNavigate();
  return (
    <Button
      {...props}
      as="a"
      href={to}
      onClick={(event) => {
        event.preventDefault();
        void navigate(to);
      }}
    >
      {children}
    </Button>
  );
}

function SettingsHeader({ title }: { title: string }) {
  const { t } = useI18n();
  const config = useService(ConfigService);
  const breadcrumbsFlag$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.VFO1Foundation),
    [config],
  );
  const showBreadcrumbs = useObservable(breadcrumbsFlag$, false);
  const navigate = useNavigate();
  return (
    <Header
      title={t(title)}
      breadcrumbs={
        showBreadcrumbs ? (
          <Breadcrumbs>
            <Breadcrumb key="settings" icon="bwi-cog" onClick={() => void navigate("/settings")}>
              {t("settings")}
            </Breadcrumb>
            <Breadcrumb key={title} active>
              {t(title)}
            </Breadcrumb>
          </Breadcrumbs>
        ) : undefined
      }
    />
  );
}

function SettingHelp({ description, url }: { description: string; url: string }) {
  const { t } = useI18n();
  const platform = useService(PlatformUtilsService);
  return (
    <PopoverTrigger
      position="above-center"
      popover={
        <Popover title={t("aboutThisSetting")}>
          <p>{t(description)}</p>
          <Link
            as="button"
            onClick={(event) => {
              event.preventDefault();
              platform.launchUri(url);
            }}
            endIcon="bwi-external-link"
          >
            {t("learnMore")}
          </Link>
        </Popover>
      }
    >
      <button
        type="button"
        className="tw-border-none tw-bg-transparent tw-text-primary-600 tw-p-0"
        aria-label={t("aboutThisSetting")}
      >
        <i className="bwi bwi-question-circle" aria-hidden="true" />
      </button>
    </PopoverTrigger>
  );
}

export function AppearancePage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const themeState = useService(ThemeStateService);
  const domainSettings = useService(DomainSettingsServiceToken);
  const copyButtons = useService(VaultCopyButtonsService);
  const [loaded, setLoaded] = useState(false);
  const [enableFavicons, setEnableFavicons] = useState(true);
  const [theme, setTheme] = useState<Theme>(ThemeTypes.Light);
  const [locale, setLocale] = useState<string | null>(null);
  const [showQuickCopyActions, setShowQuickCopyActions] = useState(false);

  const localeOptions = useMemo<LocaleOption[]>(() => {
    const options = i18n.supportedTranslationLocales.map((value) => ({
      value,
      name: i18n.localeNames.has(value) ? `${value} - ${i18n.localeNames.get(value)}` : value,
    }));
    options.sort((a, b) => i18n.collator.compare(a.name, b.name));
    return [{ name: t("default"), value: null }, ...options];
  }, [i18n, t]);
  const themeOptions: ThemeOption[] = [
    { name: t("themeLight"), value: ThemeTypes.Light },
    { name: t("themeDark"), value: ThemeTypes.Dark },
    { name: t("themeSystem"), value: ThemeTypes.System },
  ];

  useEffect(() => {
    let current = true;
    void Promise.all([
      firstValueFrom(domainSettings.showFavicons$),
      firstValueFrom(themeState.selectedTheme$),
      firstValueFrom(i18n.userSetLocale$),
      firstValueFrom(copyButtons.showQuickCopyActions$),
    ]).then(([favicons, selectedTheme, selectedLocale, quickCopy]) => {
      if (!current) return;
      setEnableFavicons(favicons);
      setTheme(selectedTheme);
      setLocale(selectedLocale ?? null);
      setShowQuickCopyActions(quickCopy);
      setLoaded(true);
    });
    return () => {
      current = false;
    };
  }, [copyButtons, domainSettings, i18n, themeState]);

  return (
    <>
      <SettingsHeader title="appearance" />
      <Container>
        <form className="tw-w-full tw-max-w-md" aria-busy={!loaded}>
          <FormField label={t("theme")} hint={t("themeDesc")} controlId="theme">
            <Select
              value={theme}
              onChange={(value) => {
                if (value == null) return;
                setTheme(value);
                void themeState.setSelectedTheme(value);
              }}
            >
              {themeOptions.map((option) => (
                <SelectOption key={option.value} value={option.value} label={option.name} />
              ))}
            </Select>
          </FormField>
          <FormField
            label={t("language")}
            controlId="locale"
            hint={t("languageDesc")}
            inlineEnd={
              <Link
                href="https://bitwarden.com/help/localization/"
                target="_blank"
                rel="noreferrer"
                aria-label={t("learnMoreAboutLocalization")}
                startIcon="bwi-question-circle"
              />
            }
          >
            <Select
              value={locale}
              onChange={(value) => {
                setLocale(value ?? null);
                void i18n.setLocale(value ?? null).then(() => window.location.reload());
              }}
            >
              {localeOptions.map((option) => (
                <SelectOption
                  key={option.value ?? "default"}
                  value={option.value}
                  label={option.name}
                />
              ))}
            </Select>
          </FormField>
          <div className="tw-flex tw-items-start tw-gap-1.5">
            <FormControl label={t("showIconsChangePasswordUrls")}>
              <Checkbox
                checked={enableFavicons}
                onChange={(event) => {
                  setEnableFavicons(event.currentTarget.checked);
                  void domainSettings.setShowFavicons(event.currentTarget.checked);
                }}
              />
            </FormControl>
            <div className="-tw-mt-0.5">
              <SettingHelp
                description="permitCipherDetailsDescription"
                url="https://bitwarden.com/help/website-icons/"
              />
            </div>
          </div>
          <div className="tw-flex tw-items-start tw-gap-1.5">
            <FormControl label={t("showQuickCopyActionsInVault")}>
              <Checkbox
                checked={showQuickCopyActions}
                onChange={(event) => {
                  setShowQuickCopyActions(event.currentTarget.checked);
                  void copyButtons.setShowQuickCopyActions(event.currentTarget.checked);
                }}
              />
            </FormControl>
            <div className="-tw-mt-0.5">
              <SettingHelp
                description="showQuickCopyActionsDetailsDescription"
                url="https://bitwarden.com/help/auto-fill-browser/#copy-credentials"
              />
            </div>
          </div>
        </form>
      </Container>
    </>
  );
}

type GlobalDomain = { domains: string; excluded: boolean; key: number };

export function DomainRulesPage() {
  const { t } = useI18n();
  const api = useService(ApiService);
  const platform = useService(PlatformUtilsService);
  const [loading, setLoading] = useState(true);
  const [custom, setCustom] = useState<string[]>([]);
  const [global, setGlobal] = useState<GlobalDomain[]>([]);

  useEffect(() => {
    let current = true;
    void api.getSettingsDomains().then((response) => {
      if (!current) return;
      setCustom(response.equivalentDomains?.map((domains) => domains.join(", ")) ?? []);
      setGlobal(
        response.globalEquivalentDomains?.map((domain) => ({
          domains: domain.domains.join(", "),
          excluded: domain.excluded,
          key: domain.type,
        })) ?? [],
      );
      setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [api]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const request = new UpdateDomainsRequest();
    request.excludedGlobalEquivalentDomains = global
      .filter((domain) => domain.excluded)
      .map((domain) => domain.key);
    if (request.excludedGlobalEquivalentDomains.length === 0)
      request.excludedGlobalEquivalentDomains = null as never;
    request.equivalentDomains = custom
      .filter((domain) => domain != null && domain.trim() !== "")
      .map((domain) => domain.split(",").map((part) => part.trim()));
    if (request.equivalentDomains.length === 0) request.equivalentDomains = null as never;
    await api.putSettingsDomains(request);
    platform.showToast("success", null, t("domainsUpdated"));
  };

  return (
    <>
      <SettingsHeader title="domainRules" />
      <Container>
        <Typography as="p" variant="body1">
          {t("domainRulesDesc")}
        </Typography>
        <form onSubmit={(event) => void submit(event)}>
          <Typography as="h2" variant="h2">
            {t("customEqDomains")}
          </Typography>
          {loading ? (
            <LoadingLabel />
          ) : (
            <>
              {custom.map((domain, index) => (
                <div key={index} className="tw-flex tw-items-center tw-gap-2 tw-mb-6">
                  <FormField className="tw-flex-1 !tw-mb-0" label={t("customDomainX", index + 1)}>
                    <Input
                      as="textarea"
                      rows={2}
                      value={domain}
                      placeholder={`${t("ex")} google.com, gmail.com`}
                      onChange={(event) =>
                        setCustom((values) =>
                          values.map((value, i) =>
                            i === index ? event.currentTarget.value : value,
                          ),
                        )
                      }
                    />
                  </FormField>
                  <IconButton
                    type="button"
                    icon="bwi-minus-circle"
                    buttonType="dangerGhost"
                    label={t("remove")}
                    onClick={() => setCustom((values) => values.filter((_, i) => i !== index))}
                  />
                </div>
              ))}
              <Button
                type="button"
                buttonType="secondary"
                className="tw-mb-2"
                onClick={() => setCustom((values) => [...values, ""])}
              >
                {t("addCustomDomain")}
              </Button>
              <small className="tw-text-muted tw-block tw-mb-3">{t("newCustomDomainDesc")}</small>
            </>
          )}
          <Button type="submit" buttonType="primary">
            {t("save")}
          </Button>
          <Typography as="h2" variant="h2" className="tw-mt-16">
            {t("globalEqDomains")}
          </Typography>
          {loading ? (
            <LoadingLabel />
          ) : global.length > 0 ? (
            <Table data={global}>
              {global.map((domain, index) => (
                <TableRow key={domain.key}>
                  <TableCell className={domain.excluded ? "table-list-strike" : undefined}>
                    {domain.domains}
                  </TableCell>
                  <TableCell>
                    <MenuTrigger
                      menu={
                        <Menu ariaLabel={t("editDomain")}>
                          <MenuItem
                            start={
                              <i
                                className={`bwi bwi-fw ${domain.excluded ? "bwi-plus-circle" : "bwi-minus-circle"}`}
                                aria-hidden="true"
                              />
                            }
                            onClick={() =>
                              setGlobal((values) =>
                                values.map((value, i) =>
                                  i === index ? { ...value, excluded: !value.excluded } : value,
                                ),
                              )
                            }
                          >
                            {t(domain.excluded ? "include" : "exclude")}
                          </MenuItem>
                          <MenuItem
                            start={
                              <i className="bwi bwi-fw bwi-pencil-square" aria-hidden="true" />
                            }
                            onClick={() => {
                              setGlobal((values) =>
                                values.map((value, i) =>
                                  i === index ? { ...value, excluded: true } : value,
                                ),
                              );
                              setCustom((values) => [...values, domain.domains]);
                            }}
                          >
                            {t("customize")}
                          </MenuItem>
                        </Menu>
                      }
                    >
                      <IconButton
                        type="button"
                        icon="bwi-ellipsis-v"
                        label={t("editDomain")}
                        className="tw-border-0 tw-bg-transparent tw-p-0"
                      />
                    </MenuTrigger>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          ) : null}
          <Button type="submit" buttonType="primary">
            {t("save")}
          </Button>
        </form>
      </Container>
    </>
  );
}

function LoadingLabel() {
  const { t } = useI18n();
  return (
    <Typography as="p" variant="body1">
      <Spinner size="sm" className="tw-text-muted" />
      <span className="tw-sr-only">{t("loading")}</span>
    </Typography>
  );
}

type SmLandingState = {
  imageSrc: string;
  information: boolean;
  instructions: boolean;
  learnMoreUrl: string;
  tryItNowUrl: string;
};

export function SmLandingPage() {
  const { t } = useI18n();
  const account = useService(AccountService);
  const organizations = useService(OrganizationService);
  const navigate = useNavigate();
  const [state, setState] = useState<SmLandingState>({
    imageSrc: "../images/sm.webp",
    information: true,
    instructions: false,
    learnMoreUrl: "https://bitwarden.com/help/secrets-manager-overview/",
    tryItNowUrl: "",
  });
  useEffect(() => {
    let current = true;
    void firstValueFrom(getUserId(account.activeAccount$)).then(async (userId) => {
      const enabled = (await firstValueFrom(organizations.organizations$(userId))).filter(
        (org) => org.enabled,
      );
      if (!current) return;
      setState(resolveSmLanding(enabled));
    });
    return () => {
      current = false;
    };
  }, [account, organizations]);
  return (
    <>
      <Header title={t("moreProductsFromBitwarden")} />
      <div className="tw-grid tw-grid-cols-12 tw-gap-4">
        <div className="tw-col-span-6">
          <img src={state.imageSrc} className="tw-max-w-full" alt="Bitwarden" aria-hidden="true" />
        </div>
        <div className="tw-col-span-6 tw-mx-4">
          <Typography as="h1" variant="h1">
            {t("bitwardenSecretsManager")}
          </Typography>
          {state.information && (
            <Container>
              <Typography as="p" variant="body1">
                {t("developmentDevOpsAndITTeamsChooseBWSecret")}
              </Typography>
              <ul className="tw-list-outside">
                {[
                  ["centralizeSecretsManagement", "centralizeSecretsManagementDescription"],
                  ["preventSecretLeaks", "preventSecretLeaksDescription"],
                  ["enhanceDeveloperProductivity", "enhanceDeveloperProductivityDescription"],
                  ["strengthenBusinessSecurity", "strengthenBusinessSecurityDescription"],
                ].map(([heading, description]) => (
                  <Typography as="li" variant="body1" className="tw-mb-2" key={heading}>
                    <b>{t(heading)}</b> {t(description)}
                  </Typography>
                ))}
              </ul>
            </Container>
          )}
          {state.instructions && (
            <Container>
              <Typography as="p" variant="body1">
                {t("giveMembersAccess")}
              </Typography>
              <ul className="tw-list-outside">
                <Typography as="li" variant="body1" className="tw-mb-2">
                  {t("openYourOrganizations")} <b>{t("members")}</b> {t("viewAndSelectTheMembers")}
                </Typography>
                <Typography as="li" variant="body1" className="tw-mb-2">
                  {t("usingTheMenuSelect")} <b>{t("activateSecretsManager")}</b>{" "}
                  {t("toGrantAccessToSelectedMembers")}
                </Typography>
              </ul>
            </Container>
          )}
          <Button
            type="button"
            buttonType="primary"
            onClick={(): void => {
              void navigate(state.tryItNowUrl);
            }}
          >
            {t("tryItNow")}
          </Button>
          <Link href={state.learnMoreUrl} target="_blank" className="tw-m-5">
            {t("learnMore")}
          </Link>
        </div>
      </div>
    </>
  );
}

export function resolveSmLanding(enabledOrganizations: Organization[]): SmLandingState {
  const base = {
    imageSrc: "../images/sm.webp",
    information: true,
    instructions: false,
    learnMoreUrl: "https://bitwarden.com/help/secrets-manager-overview/",
  };
  if (enabledOrganizations.length === 0) return { ...base, tryItNowUrl: "/create-organization" };
  const admin = enabledOrganizations.find((org) => org.isAdmin && org.useSecretsManager);
  if (admin)
    return {
      imageSrc: "../images/sm-give-access.png",
      information: false,
      instructions: true,
      learnMoreUrl: "https://bitwarden.com/help/secrets-manager-quick-start/#give-members-access",
      tryItNowUrl: `/organizations/${admin.id}/members`,
    };
  const owner = enabledOrganizations.find((org) => org.isOwner && !org.useSecretsManager);
  return {
    ...base,
    tryItNowUrl: owner ? `/organizations/${owner.id}/billing/subscription` : "/request-sm-access",
  };
}

const promptPageToKey: Record<string, string> = {
  [VaultMessages.OpenAtRiskPasswords]: "openedExtensionViewAtRiskPasswords",
  AutoConfirm: "autoConfirmExtensionOpened",
};

function ManuallyOpenExtension() {
  const { t } = useI18n();
  return (
    <Typography as="p" variant="body1" className="tw-mb-0">
      {t("openExtensionFromToolbarPart1")}{" "}
      <Svg
        content={BitwardenIcon}
        className="!tw-inline-block [&>svg]:tw-align-baseline [&>svg]:-tw-mb-[0.25rem]"
      />{" "}
      {t("openExtensionFromToolbarPart2")}
    </Typography>
  );
}

function useResponsiveViewport() {
  useEffect(() => {
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const previous = viewport?.getAttribute("content") ?? null;
    document.body.style.minWidth = "auto";
    viewport?.setAttribute("content", "width=device-width, initial-scale=1.0");
    return () => {
      document.body.style.minWidth = "";
      if (previous !== null) viewport?.setAttribute("content", previous);
    };
  }, []);
}

export function BrowserExtensionPromptPage() {
  const { t } = useI18n();
  const service = useService(BrowserExtensionPromptService);
  const query = useQueryParams();
  const page = query.url ?? VaultMessages.OpenAtRiskPasswords;
  const state = useObservable(service.pageState$, BrowserPromptState.Loading);
  const started = useRef(false);
  const registeredPage = useRef<string | null>(null);
  useResponsiveViewport();
  useEffect(() => {
    if (registeredPage.current !== page) {
      registeredPage.current = page;
      service.registerPopupUrl(page);
    }
    if (!started.current) {
      started.current = true;
      service.start();
    }
  }, [page, service]);
  return (
    <div className="tw-text-center">
      {state === BrowserPromptState.Loading && (
        <>
          <i className="bwi bwi-spinner bwi-spin bwi-3x tw-text-primary-600" aria-hidden="true" />
          <Typography as="p" variant="body1" className="tw-mb-0 tw-mt-2">
            {t("openingExtension")}
          </Typography>
        </>
      )}
      {state === BrowserPromptState.Error && (
        <>
          <Typography as="p" variant="body1" className="tw-mb-4 tw-text-xl">
            {t("openingExtensionError")}
          </Typography>
          <Button
            type="button"
            buttonType="primary"
            id="bw-extension-prompt-button"
            endIcon="bwi-external-link"
            onClick={(): void => {
              void service.openExtension(page, true);
            }}
          >
            {t("openExtension")}
          </Button>
        </>
      )}
      {state === BrowserPromptState.Success && (
        <>
          <i className="bwi tw-text-2xl bwi-check-circle tw-text-success-700" aria-hidden="true" />
          <Typography as="p" variant="body1" className="tw-mb-4 tw-text-xl">
            {t(promptPageToKey[page])}
          </Typography>
        </>
      )}
      {state === BrowserPromptState.ManualOpen && <ManuallyOpenExtension />}
      {state === BrowserPromptState.MobileBrowser && (
        <Typography as="p" variant="body1" className="tw-mb-0 tw-text-xl">
          {t("reopenLinkOnDesktop")}
        </Typography>
      )}
    </div>
  );
}

const promptStoreUrls: Partial<Record<DeviceType, string>> = {
  [DeviceType.ChromeBrowser]:
    "https://chrome.google.com/webstore/detail/bitwarden-password-manage/nngceckbapebfimnlniiiahkandclblb",
  [DeviceType.FirefoxBrowser]:
    "https://addons.mozilla.org/en-US/firefox/addon/bitwarden-password-manager/",
  [DeviceType.SafariBrowser]: "https://apps.apple.com/us/app/bitwarden/id1352778147?mt=12",
  [DeviceType.OperaBrowser]:
    "https://addons.opera.com/extensions/details/bitwarden-free-password-manager/",
  [DeviceType.EdgeBrowser]:
    "https://microsoftedge.microsoft.com/addons/detail/jbkfoedolllekgbhcbcoahefnbanhhlh",
};

export function BrowserExtensionPromptInstallPage() {
  const { t } = useI18n();
  const prompt = useService(BrowserExtensionPromptService);
  const platform = useService(PlatformUtilsService);
  const state = useObservable(prompt.pageState$, BrowserPromptState.Loading);
  if (state !== BrowserPromptState.Error && state !== BrowserPromptState.ManualOpen) return null;
  const url =
    promptStoreUrls[platform.getDevice()] ??
    "https://bitwarden.com/download/#downloads-web-browser";
  return (
    <div className="tw-text-center">
      <p className="tw-mb-0">{t("doNotHaveExtension")}</p>
      <Link href={url} target="_blank" rel="noreferrer">
        {t("installExtension")}
      </Link>
    </div>
  );
}

const setupState = {
  Loading: "loading",
  NeedsExtension: "needs-extension",
  Success: "success",
  AlreadyInstalled: "already-installed",
  ManualOpen: "manual-open",
} as const;
type SetupState = (typeof setupState)[keyof typeof setupState];

function useSystemDarkTheme(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = (event: MediaQueryListEvent) => setDark(event.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return dark;
}

function AddExtensionVideos() {
  const { t } = useI18n();
  const themeService = useService(ThemeStateService);
  const selectedTheme = useObservable(themeService.selectedTheme$, ThemeTypes.System);
  const systemDark = useSystemDarkTheme();
  const dark =
    selectedTheme === ThemeTypes.Dark || (selectedTheme === ThemeTypes.System && systemDark);
  const videos = useRef<Array<HTMLVideoElement | null>>([]);
  const variant = useRef<"mobile" | "desktop">("desktop");
  const [loaded, setLoaded] = useState(0);
  const allLoaded = loaded >= 3;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!allLoaded) return;
    const play = (index: number): void => {
      if (index >= videos.current.length) {
        if (reducedMotion) return;
        videos.current.forEach((video) => {
          if (video) video.currentTime = 0;
        });
        index = 0;
      }
      const video = videos.current[index];
      if (!video) return;
      video.muted = true;
      const parent = video.parentElement;
      if (document.documentElement.clientWidth < 768) {
        const previousIndex = index === 0 ? videos.current.length - 1 : index - 1;
        const previousParent = videos.current[previousIndex]?.parentElement;
        if (previousParent) {
          previousParent.style.transition = "opacity 0.5s linear";
          previousParent.style.opacity = "0";
        }
        if (parent) {
          parent.style.transition = "opacity 0.5s linear";
          parent.style.opacity = "1";
        }
      }
      parent?.style.setProperty("--border-opacity", "1");
      parent?.style.setProperty("--overlay-opacity", "0");
      video.onended = () => {
        parent?.style.setProperty("--border-opacity", "0");
        parent?.style.setProperty("--overlay-opacity", "0.7");
        play(index + 1);
      };
      void video.play();
    };
    play(0);
  }, [allLoaded, reducedMotion]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = document.documentElement.clientWidth < 768 ? "mobile" : "desktop";
        if (next === variant.current) return;
        variant.current = next;
        videos.current.forEach((video) => {
          if (!video?.parentElement) return;
          video.parentElement.style.transition = "";
          video.parentElement.style.opacity = next === "desktop" || !video.paused ? "1" : "0";
        });
      }, 25);
    };
    window.addEventListener("resize", resize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", resize);
    };
  }, []);
  const sources = ["new-login-item", "browser-extension-easy-access", "onboarding-autofill"];
  const containerClass =
    "tw-absolute tw-left-0 tw-top-0 tw-w-[15rem] tw-opacity-0 md:tw-opacity-100 md:tw-relative lg:tw-w-[17rem] tw-max-w-full tw-aspect-[0.807] [--overlay-opacity:0.7] after:tw-absolute after:tw-top-0 after:tw-left-0 after:tw-size-full after:tw-bg-primary-100 after:tw-content-[''] after:tw-rounded-lg after:tw-opacity-[--overlay-opacity] [--border-opacity:0] before:tw-absolute before:tw-top-0 before:tw-left-0 before:tw-w-full before:tw-h-2 before:tw-bg-primary-600 before:tw-content-[''] before:tw-rounded-t-lg before:tw-opacity-[--border-opacity] after:tw-transition-opacity after:tw-duration-400 after:tw-ease-linear before:tw-transition-opacity before:tw-duration-400 before:tw-ease-linear";
  return (
    <div
      className="tw-mx-auto tw-w-[15rem] tw-mb-8 tw-relative md:tw-grid md:tw-gap-10 md:tw-w-auto md:tw-grid-rows-1 md:tw-grid-cols-3 md:tw-justify-center md:tw-justify-items-center xl:tw-gap-12"
      aria-label={t("setupExtensionContentAlt")}
    >
      {sources.map((source, index) => (
        <div key={source} className={`${containerClass} ${index === 1 ? "tw-relative" : ""}`}>
          {!allLoaded && (
            <div
              className="tw-animate-pulse tw-bg-secondary-300 tw-size-full tw-absolute tw-left-0 tw-top-0 tw-rounded-lg"
              data-testid="video-pulse"
            />
          )}
          <video
            ref={(video) => {
              videos.current[index] = video;
            }}
            muted
            className={`tw-block tw-max-w-full tw-shadow-md tw-rounded-lg ${allLoaded ? "" : "tw-opacity-0"}`}
            onLoadedData={() => setLoaded((count) => count + 1)}
            src={`/videos/${source}${dark ? "-dark" : ""}.mp4`}
            aria-hidden="true"
          />
        </div>
      ))}
    </div>
  );
}

type LaterDialogData = { onDismiss: () => void; webStoreUrl: string };
function AddExtensionLaterDialog() {
  const { t } = useI18n();
  const data = useDialogData<LaterDialogData>();
  const ref = useDialogRef();
  const navigate = useNavigate();
  return (
    <SimpleDialog
      title={t("cannotAutofillPasswordsWithoutExtensionTitle")}
      content={t("cannotAutofillPasswordsWithoutExtensionDesc")}
      icon={<i className="bwi bwi-info-circle bwi-2x tw-text-info" aria-hidden="true" />}
      footer={
        <>
          <Button
            as="a"
            buttonType="primary"
            href={data.webStoreUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("getTheExtension")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              data.onDismiss();
              void ref.close();
              void navigate("/vault");
            }}
          >
            {t("skipToWebApp")}
          </Button>
        </>
      }
    />
  );
}

export function SetupExtensionPage() {
  const { t } = useI18n();
  const interaction = useService(WebBrowserInteractionService);
  const platform = useService(PlatformUtilsService);
  const dialogs = useService(DialogService);
  const stateProvider = useService(StateProvider);
  const account = useService(AccountService);
  const navigate = useNavigate();
  const [manualOpen, setManualOpen] = useState(false);
  const dialogRef = useRef<ReturnType<DialogService["open"]> | null>(null);
  const webStoreUrl = getWebStoreUrl(platform.getDevice());
  const extensionState$ = useMemo(
    () =>
      interaction.extensionInstalled$.pipe(
        startWith(null),
        pairwise(),
        map(([previous, current]): SetupState => {
          if (!current) return setupState.NeedsExtension;
          return previous === false ? setupState.Success : setupState.AlreadyInstalled;
        }),
      ),
    [interaction],
  );
  const observedState = useObservable(extensionState$, setupState.Loading as SetupState);
  const state = manualOpen ? setupState.ManualOpen : observedState;
  useResponsiveViewport();
  const dismiss = useCallback(async () => {
    const accountId = await firstValueFrom(account.activeAccount$.pipe(getUserId));
    void stateProvider.getUser(accountId, SETUP_EXTENSION_DISMISSED).update(() => true);
  }, [account, stateProvider]);
  useEffect(() => {
    if (Utils.isMobileBrowser) {
      void dismiss().then(() => navigate("/vault"));
    }
  }, [dismiss, navigate]);
  useEffect(() => {
    if (observedState === setupState.AlreadyInstalled) {
      void dismiss();
    } else if (observedState === setupState.Success) {
      void dialogRef.current?.close();
      void dismiss();
    }
  }, [dismiss, observedState]);
  const success = [setupState.Success, setupState.AlreadyInstalled, setupState.ManualOpen].includes(
    state as never,
  );
  return (
    <>
      {state === setupState.Loading && (
        <Spinner size="lg" aria-label={t("loading")} className="tw-text-muted" />
      )}
      {state === setupState.NeedsExtension && (
        <section className="tw-text-center tw-mt-4">
          <h1 className="tw-text-xl tw-font-medium tw-text-main sm:tw-text-2xl">
            {t("setupExtensionPageTitle")}
          </h1>
          <h2 className="tw-text-sm tw-text-main tw-mb-6 tw-font-normal sm:tw-text-base">
            {t("setupExtensionPageDescription")}
          </h2>
          <AddExtensionVideos />
          <div className="tw-flex tw-flex-col tw-gap-4 tw-items-center">
            <Button
              as="a"
              buttonType="primary"
              href={webStoreUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("getTheExtension")}
            </Button>
            <Link
              as="button"
              onClick={() => {
                dialogRef.current = dialogs.open(AddExtensionLaterDialog, {
                  data: {
                    onDismiss: (): void => {
                      void dismiss();
                    },
                    webStoreUrl,
                  },
                });
              }}
            >
              {t("addItLater")}
            </Link>
          </div>
        </section>
      )}
      {success && (
        <section className="tw-flex tw-flex-col tw-items-center">
          <div className="tw-size-[90px]">
            <Svg content={Party} />
          </div>
          <Typography as="h1" variant="h2" className="tw-mb-6 tw-mt-4 tw-text-center">
            {t(
              state === setupState.Success
                ? "bitwardenExtensionInstalled"
                : "bitwardenExtensionIsInstalled",
            )}
          </Typography>
          <div className="tw-flex tw-flex-col tw-rounded-2xl tw-bg-background tw-border tw-border-solid tw-border-secondary-300 tw-p-8 tw-max-w-md md:tw-w-[28rem] tw-text-center">
            <p>{t("openExtensionToAutofill")}</p>
            <Button
              type="button"
              buttonType="primary"
              className="tw-mb-2"
              onClick={(): void => {
                void interaction.openExtension().catch(() => setManualOpen(true));
              }}
            >
              {t("openBitwardenExtension")}
            </Button>
            <RouterAnchor to="/vault" buttonType="secondary">
              {t("skipToWebApp")}
            </RouterAnchor>
            {state === setupState.ManualOpen && (
              <div aria-live="polite" className="tw-text-center tw-mt-4">
                <ManuallyOpenExtension />
              </div>
            )}
          </div>
          <p className="tw-mt-4 tw-max-w-96 tw-text-center">
            {t("gettingStartedWithBitwardenPart1")}{" "}
            <Link href="https://bitwarden.com/help/learning-center/" target="_blank">
              {t("gettingStartedWithBitwardenPart2")}
            </Link>{" "}
            {t("and")}{" "}
            <Link href="https://bitwarden.com/help" target="_blank">
              {t("gettingStartedWithBitwardenPart3")}
            </Link>
          </p>
        </section>
      )}
    </>
  );
}

export function PremiumCheckoutSuccessPage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const [dates] = useState(() => {
    const start = new Date();
    const renewal = new Date(start);
    renewal.setFullYear(renewal.getFullYear() + 1);
    return { start, renewal };
  });
  const format = (date: Date) =>
    new Intl.DateTimeFormat(i18n.translationLocale, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(date);
  return (
    <div className="tw-flex tw-flex-col tw-items-center tw-gap-8 tw-text-center tw-w-full">
      <IconTile
        icon="bwi-check-circle"
        variant="success"
        size="xl"
        ariaLabel={t("paymentSuccessful")}
      />
      <div className="tw-w-full">
        <Typography as="h1" variant="h1" className="tw-mb-4">
          {t("paymentSuccessful")}
        </Typography>
        <Typography as="p" variant="body1" className="tw-m-0 tw-text-fg-body">
          {t("paymentSuccessfulProcessingMessage")}
        </Typography>
      </div>
      <dl className="tw-m-0 tw-flex tw-w-full tw-flex-col tw-gap-4 tw-rounded-xl tw-border tw-border-solid tw-border-secondary-300 tw-p-4 tw-text-left">
        {[
          ["planPurchased", t("premium")],
          ["startDate", format(dates.start)],
          ["renewalDate", format(dates.renewal)],
        ].map(([label, value]) => (
          <div className="tw-flex tw-items-center tw-justify-between tw-gap-3" key={label}>
            <Typography
              as="dt"
              variant="body1"
              className="tw-m-0 tw-text-fg-body-subtle tw-font-normal"
            >
              {t(label)}
            </Typography>
            <Typography as="dd" variant="body1" className="tw-m-0 tw-font-medium tw-text-main">
              {value}
            </Typography>
          </div>
        ))}
        <div className="tw-flex tw-items-center tw-justify-between tw-gap-3">
          <Typography
            as="dt"
            variant="body1"
            className="tw-m-0 tw-text-fg-body-subtle tw-font-normal"
          >
            {t("upgradeStatus")}
          </Typography>
          <dd className="tw-m-0">
            <Badge
              variant="info"
              startIcon="bwi-clock"
              size="small"
              data-testid="upgrade-status-badge"
            >
              {t("processing")}
            </Badge>
          </dd>
        </div>
      </dl>
      <RouterAnchor
        to="/settings/subscription/premium"
        buttonType="primary"
        endIcon="bwi-external-link"
        data-testid="manage-plan-button"
      >
        {t("managePlanInWebApp")}
      </RouterAnchor>
    </div>
  );
}
