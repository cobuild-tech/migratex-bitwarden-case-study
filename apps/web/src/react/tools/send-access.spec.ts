import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { SendAccessToken, SendTokenService } from "@bitwarden/common/auth/send-access";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SendApiService } from "@bitwarden/common/tools/send/services/send-api.service.abstraction";
import { SendDecryptionService } from "@bitwarden/common/tools/send/services/send-decryption.service";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
// eslint-disable-next-line no-restricted-imports -- spec must provide the same DI tokens send-access.tsx injects
import { CryptoFunctionService, EncArrayBuffer, EncryptService } from "@bitwarden/legacy-crypto";
import { ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { SendAccessPage } from "./send-access";

type TokenResponse = SendAccessToken | { kind: string; error?: unknown };

const token = new SendAccessToken("access-token", Date.now() + 60_000);

const expected = (send_access_error_type: string, error = "invalid_request") => ({
  kind: "expected_server",
  error: { error, send_access_error_type },
});

function textSend(overrides: Record<string, unknown> = {}) {
  return {
    type: SendType.Text,
    name: "My Send",
    creatorIdentifier: "owner@example.com",
    expirationDate: null as Date | null,
    text: { text: "secret text", hidden: false, maskedText: "••••••••" },
    ...overrides,
  };
}

function fileSend() {
  return {
    type: SendType.File,
    name: "File Send",
    creatorIdentifier: "owner@example.com",
    expirationDate: null as Date | null,
    file: { fileName: "report.pdf", sizeName: "1 KB" },
  };
}

function harness({
  tryResponses = [],
  getResponses = [],
  access,
  decrypted = textSend(),
  downloadUrl = "https://api.example.com/file",
  fetchStatus = 200,
}: {
  tryResponses?: TokenResponse[];
  getResponses?: TokenResponse[];
  access?: () => Promise<unknown>;
  decrypted?: unknown;
  downloadUrl?: string | null;
  fetchStatus?: number;
} = {}) {
  const tryQueue = [...tryResponses];
  const getQueue = [...getResponses];
  const tokenService = {
    tryGetSendAccessToken$: jest.fn(() => of(tryQueue.length > 1 ? tryQueue.shift() : tryQueue[0])),
    getSendAccessToken$: jest.fn(() => of(getQueue.length > 1 ? getQueue.shift() : getQueue[0])),
  };
  const toast = { showToast: jest.fn() };
  const layout = { setAnonLayoutWrapperData: jest.fn() };
  const crypto = { pbkdf2: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3])) };
  const api = {
    postSendAccess: jest.fn(access ?? (() => Promise.resolve({ id: "response" }))),
    getSendFileDownloadData: jest.fn().mockResolvedValue({ url: downloadUrl }),
  };
  const decryption = {
    decryptSendAccess: jest.fn().mockResolvedValue([decrypted, { key: "dec" }]),
  };
  const platform = { copyToClipboard: jest.fn() };
  const environment = {
    environment$: of({ getApiUrl: () => "https://api.example.com" }),
  };
  const encryption = { decryptFileData: jest.fn().mockResolvedValue(new Uint8Array([9])) };
  const downloads = { download: jest.fn() };
  if (typeof globalThis.Request === "undefined") {
    (globalThis as unknown as { Request: unknown }).Request = class {
      constructor(
        readonly url: string,
        init: RequestInit,
        readonly cache = init.cache,
        readonly redirect = init.redirect,
      ) {}
    };
  }
  const fetchMock = jest.fn().mockResolvedValue({ status: fetchStatus });
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  const i18n = {
    t: (key: string, ...values: string[]) =>
      values.some(Boolean) ? `${key}:${values.filter(Boolean).join(":")}` : key,
  };
  const services = new Map<unknown, unknown>([
    [SendTokenService, tokenService],
    [ToastService, toast],
    [AnonLayoutWrapperDataService, layout],
    [CryptoFunctionService, crypto],
    [SendApiService, api],
    [SendDecryptionService, decryption],
    [PlatformUtilsService, platform],
    [EnvironmentService, environment],
    [EncryptService, encryption],
    [FileDownloadService, downloads],
    [I18nService, i18n],
  ]);
  const locator: ServiceLocator = {
    get: <T>(token: abstract new (...args: never[]) => T) => {
      if (services.has(token)) {
        return services.get(token) as T;
      }
      throw new Error(`Missing test service: ${String(token)}`);
    },
    getOptional: <T>() => null as T | null,
  };
  render(
    createElement(
      ServicesProvider,
      { locator },
      createElement(
        NavigationProvider,
        {
          navigation: {
            navigate: jest.fn().mockResolvedValue(true),
            params$: of({ sendId: "send-id", key: "AAAA" }),
            queryParams$: of({}),
          },
        },
        createElement(SendAccessPage),
      ),
    ),
  );
  return {
    tokenService,
    toast,
    layout,
    crypto,
    api,
    decryption,
    platform,
    encryption,
    downloads,
    fetchMock,
  };
}

async function findField(label: string): Promise<HTMLInputElement> {
  const input = await waitFor(() => {
    const match = Array.from(document.querySelectorAll("label")).find(
      (element) =>
        element.textContent
          ?.replace("(required)", "")
          .trim()
          .replace(/[\s*:]*$/, "") === label,
    );
    const control = match?.htmlFor ? document.getElementById(match.htmlFor) : null;
    if (!control) {
      throw new Error(`No field labelled ${label}`);
    }
    return control;
  });
  if (!input) {
    throw new Error(`No input for ${label}`);
  }
  return input as HTMLInputElement;
}

describe("unit 13 React Send access", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("SendAuth", () => {
    it("grants access straight away for a Send with no auth and loads the view", async () => {
      const h = harness({ tryResponses: [token] });

      expect(await screen.findByText("My Send")).toBeTruthy();
      expect(h.tokenService.tryGetSendAccessToken$).toHaveBeenCalledWith("send-id");
      expect(h.api.postSendAccess).toHaveBeenCalledWith(token);
      expect(h.decryption.decryptSendAccess).toHaveBeenCalledWith(
        { id: "response" },
        expect.any(Uint8Array),
      );
    });

    it("retries an expired token three more times (four calls total, like Angular) then stops quietly", async () => {
      const h = harness({ tryResponses: [{ kind: "expired" }] });

      await waitFor(() => expect(h.tokenService.tryGetSendAccessToken$).toHaveBeenCalledTimes(4));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      expect(h.tokenService.tryGetSendAccessToken$).toHaveBeenCalledTimes(4);
      expect(h.toast.showToast).not.toHaveBeenCalled();
      expect(screen.queryByText("unexpectedErrorSend")).toBeNull();
    });

    it("grants access when a retry after an expired token succeeds", async () => {
      const h = harness({ tryResponses: [{ kind: "expired" }, token] });

      expect(await screen.findByText("My Send")).toBeTruthy();
      expect(h.tokenService.tryGetSendAccessToken$).toHaveBeenCalledTimes(2);
    });

    it("shows the password form and hashes the password with the URL key", async () => {
      const h = harness({
        tryResponses: [expected("password_hash_b64_required")],
        getResponses: [token],
      });

      const input = await findField("password");
      expect(h.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
        pageTitle: { key: "sendAccessPasswordTitle" },
      });
      expect(screen.getByText("sendProtectedPasswordDontKnow")).toBeTruthy();

      fireEvent.change(input, { target: { value: "hunter2" } });
      fireEvent.click(screen.getByText("continue"));

      expect(await screen.findByText("My Send")).toBeTruthy();
      expect(h.crypto.pbkdf2).toHaveBeenCalledWith(
        "hunter2",
        expect.any(Uint8Array),
        "sha256",
        expect.any(Number),
      );
      expect(h.tokenService.getSendAccessToken$).toHaveBeenCalledWith("send-id", {
        kind: "password",
        passwordHashB64: "AQID",
      });
    });

    it("marks an invalid password as a field error and clears it once the user edits it", async () => {
      harness({
        tryResponses: [expected("password_hash_b64_required")],
        getResponses: [expected("password_hash_b64_invalid", "invalid_grant")],
      });

      const input = await findField("password");
      fireEvent.change(input, { target: { value: "wrong" } });
      fireEvent.click(screen.getByText("continue"));

      const error = await screen.findByText("sendPasswordInvalidAskOwner");
      expect(error.closest("bit-error")).not.toBeNull();
      expect(input.getAttribute("aria-invalid")).toBe("true");
      fireEvent.change(input, { target: { value: "wrong2" } });
      expect(screen.queryByText("sendPasswordInvalidAskOwner")).toBeNull();
      expect(screen.getByText("sendProtectedPasswordDontKnow")).toBeTruthy();
    });

    it("shows the required error on an empty submit and sends nothing", async () => {
      const h = harness({ tryResponses: [expected("password_hash_b64_required")] });

      await findField("password");
      const calls = h.tokenService.getSendAccessToken$.mock.calls.length;
      fireEvent.click(screen.getByText("continue"));

      expect(await screen.findByText("inputRequired")).toBeTruthy();
      expect(h.tokenService.getSendAccessToken$.mock.calls.length).toBe(calls);
    });

    it("asks for an email, then an OTP, then submits email_otp credentials", async () => {
      const h = harness({
        tryResponses: [expected("email_required")],
        getResponses: [expected("email_and_otp_required"), token],
      });

      const email = await findField("email");
      expect(h.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
        pageTitle: { key: "verifyYourEmailToViewThisSend" },
        pageSubtitle: null,
      });
      const sendCode = screen.getByText("sendCode").closest("button") as HTMLButtonElement;
      fireEvent.change(email, { target: { value: "not-an-email" } });
      expect(sendCode.getAttribute("aria-disabled")).toBe("true");

      fireEvent.change(email, { target: { value: " person@example.com " } });
      expect(sendCode.getAttribute("aria-disabled")).toBeNull();
      fireEvent.click(sendCode);

      const otp = await findField("verificationCode");
      expect(h.tokenService.getSendAccessToken$).toHaveBeenCalledWith("send-id", {
        kind: "email",
        email: "person@example.com",
      });
      // First OTP prompt is silent, like Angular's `otpSubmitted` bookkeeping.
      expect(h.toast.showToast).not.toHaveBeenCalled();
      expect(h.layout.setAnonLayoutWrapperData).toHaveBeenLastCalledWith({
        pageTitle: { key: "enterTheCodeSentToYourEmail" },
        pageSubtitle: " person@example.com ",
      });

      fireEvent.change(otp, { target: { value: "123456" } });
      fireEvent.click(screen.getByText("viewSend"));

      expect(await screen.findByText("My Send")).toBeTruthy();
      expect(h.tokenService.getSendAccessToken$).toHaveBeenLastCalledWith("send-id", {
        kind: "email_otp",
        email: "person@example.com",
        otp: "123456",
      });
    });

    it("rejects an empty OTP locally without calling the token service", async () => {
      const h = harness({
        tryResponses: [expected("email_required")],
        getResponses: [expected("email_and_otp_required")],
      });

      fireEvent.change(await findField("email"), {
        target: { value: "person@example.com" },
      });
      fireEvent.click(screen.getByText("sendCode"));
      await findField("verificationCode");
      const calls = h.tokenService.getSendAccessToken$.mock.calls.length;

      fireEvent.click(screen.getByText("viewSend"));

      await waitFor(() =>
        expect(h.toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "invalidVerificationCode",
        }),
      );
      expect(h.tokenService.getSendAccessToken$).toHaveBeenCalledTimes(calls);
    });

    it("toasts invalidVerificationCode when a submitted OTP is rejected", async () => {
      const h = harness({
        tryResponses: [expected("email_required")],
        getResponses: [expected("email_and_otp_required")],
      });

      fireEvent.change(await findField("email"), {
        target: { value: "person@example.com" },
      });
      fireEvent.click(screen.getByText("sendCode"));
      fireEvent.change(await findField("verificationCode"), {
        target: { value: "000000" },
      });
      fireEvent.click(screen.getByText("viewSend"));

      await waitFor(() =>
        expect(h.toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "invalidVerificationCode",
        }),
      );
    });

    it("toasts codeResent when the resend link is used on the OTP step", async () => {
      const h = harness({
        tryResponses: [expected("email_required")],
        getResponses: [expected("email_and_otp_required")],
      });

      fireEvent.change(await findField("email"), {
        target: { value: "person@example.com" },
      });
      fireEvent.click(screen.getByText("sendCode"));
      await findField("verificationCode");

      fireEvent.click(screen.getByText("resendcode"));

      await waitFor(() =>
        expect(h.toast.showToast).toHaveBeenCalledWith({
          variant: "success",
          message: "codeResent",
        }),
      );
    });

    it("returns from the OTP step to the email step on back", async () => {
      harness({
        tryResponses: [expected("email_required")],
        getResponses: [expected("email_and_otp_required")],
      });

      fireEvent.change(await findField("email"), {
        target: { value: "person@example.com" },
      });
      fireEvent.click(screen.getByText("sendCode"));
      await findField("verificationCode");
      fireEvent.click(screen.getByText("back"));

      expect(await findField("email")).toBeTruthy();
    });

    it("shows the unavailable message for an invalid Send id", async () => {
      harness({ tryResponses: [expected("send_id_invalid", "invalid_grant")] });

      expect(await screen.findByText("sendAccessUnavailable")).toBeTruthy();
    });

    it("shows the generic error and toasts error_description for other expected errors", async () => {
      const h = harness({
        tryResponses: [
          {
            kind: "expected_server",
            error: { error: "invalid_request", error_description: "boom" },
          },
        ],
      });

      expect(await screen.findByText("unexpectedErrorSend")).toBeTruthy();
      expect(h.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "boom",
      });
    });

    it("shows the generic error and toasts the raw error for unknown/unexpected responses", async () => {
      const h = harness({ tryResponses: [{ kind: "unknown", error: "network down" }] });

      expect(await screen.findByText("unexpectedErrorSend")).toBeTruthy();
      expect(h.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "errorOccurred",
        message: "network down",
      });
    });
  });

  describe("SendView", () => {
    it("returns to auth on a 401 from the access call", async () => {
      const h = harness({
        tryResponses: [token],
        access: () => Promise.reject(new ErrorResponse({ Message: "unauthorized" }, 401)),
      });

      await waitFor(() => expect(h.tokenService.tryGetSendAccessToken$).toHaveBeenCalledTimes(2));
      expect(screen.queryByText("unexpectedErrorSend")).toBeNull();
    });

    it("shows unavailable on a 404", async () => {
      harness({
        tryResponses: [token],
        access: () => Promise.reject(new ErrorResponse({ Message: "missing" }, 404)),
      });

      expect(await screen.findByText("sendAccessUnavailable")).toBeTruthy();
    });

    it("toasts the message on a 400 and renders nothing else (no error text)", async () => {
      const h = harness({
        tryResponses: [token],
        access: () => Promise.reject(new ErrorResponse({ Message: "bad request" }, 400)),
      });

      await waitFor(() =>
        expect(h.toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          title: "errorOccurred",
          message: "bad request",
        }),
      );
      expect(screen.queryByText("unexpectedErrorSend")).toBeNull();
      expect(screen.queryByText("sendAccessUnavailable")).toBeNull();
    });

    it("shows the generic error for non-ErrorResponse failures", async () => {
      harness({ tryResponses: [token], access: () => Promise.reject(new Error("decrypt")) });

      expect(await screen.findByText("unexpectedErrorSend")).toBeTruthy();
    });

    it("sets the content title and creator subtitle", async () => {
      const h = harness({ tryResponses: [token] });

      await screen.findByText("My Send");
      expect(h.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
        pageTitle: { key: "sendAccessContentTitle" },
      });
      expect(h.layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
        pageSubtitle: {
          key: "sendAccessCreatorIdentifier",
          placeholders: ["owner@example.com"],
        },
      });
      expect(screen.queryByText("viewSendHiddenEmailWarning")).toBeNull();
    });

    it("warns when the creator identifier is hidden", async () => {
      harness({ tryResponses: [token], decrypted: textSend({ creatorIdentifier: null }) });

      expect(await screen.findByText("viewSendHiddenEmailWarning")).toBeTruthy();
    });
  });

  describe("SendText", () => {
    it("shows decrypted text and copies it with a toast", async () => {
      const h = harness({ tryResponses: [token] });

      await screen.findByText("My Send");
      expect(screen.getByDisplayValue("secret text")).toBeTruthy();
      expect(screen.queryByText("toggleVisibility")).toBeNull();

      fireEvent.click(screen.getByText("copyValue"));

      expect(h.platform.copyToClipboard).toHaveBeenCalledWith("secret text");
      expect(h.toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "valueCopied:sendTypeText",
      });
    });

    it("masks hidden text until toggled, but still copies the real text", async () => {
      const h = harness({
        tryResponses: [token],
        decrypted: textSend({
          text: { text: "secret text", hidden: true, maskedText: "••••••••" },
        }),
      });

      await screen.findByText("My Send");
      expect(screen.getByDisplayValue("••••••••")).toBeTruthy();

      fireEvent.click(screen.getByText("toggleVisibility"));
      expect(screen.getByDisplayValue("secret text")).toBeTruthy();
      fireEvent.click(screen.getByText("toggleVisibility"));
      expect(screen.getByDisplayValue("••••••••")).toBeTruthy();

      fireEvent.click(screen.getByText("copyValue"));
      expect(h.platform.copyToClipboard).toHaveBeenCalledWith("secret text");
    });
  });

  describe("SendFile", () => {
    async function clickDownload() {
      await screen.findByText("report.pdf");
      fireEvent.click(screen.getByText(/downloadAttachments/));
    }

    it("downloads and decrypts a file from the trusted API origin", async () => {
      const encrypted = {} as EncArrayBuffer;
      jest.spyOn(EncArrayBuffer, "fromResponse").mockResolvedValue(encrypted);
      const h = harness({ tryResponses: [token], decrypted: fileSend() });

      await clickDownload();

      await waitFor(() =>
        expect(h.downloads.download).toHaveBeenCalledWith({
          fileName: "report.pdf",
          blobData: new Uint8Array([9]),
          downloadMethod: "save",
        }),
      );
      expect(h.api.getSendFileDownloadData).toHaveBeenCalledWith(fileSend(), token);
      const request = h.fetchMock.mock.calls[0][0] as Request;
      expect(request.url).toBe("https://api.example.com/file");
      expect(request.cache).toBe("no-store");
      expect(request.redirect).toBe("manual");
      expect(h.encryption.decryptFileData).toHaveBeenCalledWith(encrypted, { key: "dec" });
    });

    it("toasts missingSendFile when the download URL is blank", async () => {
      const h = harness({ tryResponses: [token], decrypted: fileSend(), downloadUrl: " " });

      await clickDownload();

      await waitFor(() =>
        expect(h.toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "missingSendFile",
        }),
      );
      expect(h.fetchMock).not.toHaveBeenCalled();
    });

    it.each(["http://files.example.com/f", "https://127.0.0.1/f", "https://localhost/f", "nope"])(
      "blocks unsafe download URL %s without fetching",
      async (url) => {
        const h = harness({ tryResponses: [token], decrypted: fileSend(), downloadUrl: url });

        await clickDownload();

        await waitFor(() =>
          expect(h.toast.showToast).toHaveBeenCalledWith({
            variant: "error",
            message: "sendDownloadBlocked",
          }),
        );
        expect(h.fetchMock).not.toHaveBeenCalled();
      },
    );

    it("toasts errorOccurred for a non-200 response", async () => {
      const h = harness({ tryResponses: [token], decrypted: fileSend(), fetchStatus: 302 });

      await clickDownload();

      await waitFor(() =>
        expect(h.toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "errorOccurred",
        }),
      );
      expect(h.downloads.download).not.toHaveBeenCalled();
    });

    it("toasts errorOccurred when decryption fails", async () => {
      jest.spyOn(EncArrayBuffer, "fromResponse").mockRejectedValue(new Error("bad"));
      const h = harness({ tryResponses: [token], decrypted: fileSend() });

      await clickDownload();

      await waitFor(() =>
        expect(h.toast.showToast).toHaveBeenCalledWith({
          variant: "error",
          message: "errorOccurred",
        }),
      );
      expect(h.downloads.download).not.toHaveBeenCalled();
    });
  });
});
