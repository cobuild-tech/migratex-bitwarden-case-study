import { act, screen } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { EmergencyAccessId } from "@bitwarden/common/types/guid";
import { CipherSdkService } from "@bitwarden/common/vault/abstractions/cipher-sdk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { DECRYPT_ERROR } from "@bitwarden/legacy-crypto";
import { ToastService } from "@bitwarden/react-components";
import { isCipherGetAttachmentDownloadUrlError } from "@bitwarden/sdk-internal";

import {
  AttachmentDownloadServices,
  DownloadAttachment,
  downloadAttachment,
} from "./download-attachment";
import { renderWithServices } from "./spec-kit";

jest.mock("@bitwarden/sdk-internal", () => ({
  ...jest.requireActual("@bitwarden/sdk-internal"),
  isCipherAdminGetAttachmentDownloadUrlError: jest.fn().mockReturnValue(false),
  isCipherGetAttachmentDownloadUrlError: jest.fn().mockReturnValue(false),
}));

class MockRequest {
  constructor(public url: string) {}
}

describe("DownloadAttachment (React port of DownloadAttachmentComponent)", () => {
  const activeUserId$ = new BehaviorSubject("888-333-222-222");
  const showToast = jest.fn();
  const download = jest.fn();
  const getDecryptedAttachmentBuffer = jest.fn();
  const getAttachmentDownloadUrl = jest.fn();
  const sdkUrl = "https://sdk.example/attachment";

  const attachment = new AttachmentView();
  attachment.id = "222-3333-4444";
  attachment.url = "https://www.attachment.com";
  attachment.fileName = "attachment-filename";
  attachment.size = "1234";

  const cipher = {
    id: "5555-444-3333",
    type: CipherType.Login,
    name: "Test Login",
  } as CipherView;

  const services = {
    i18nService: { t: (key: string) => key },
    fileDownloadService: { download },
    toastService: { showToast },
    stateProvider: { activeUserId$ },
    cipherService: { getDecryptedAttachmentBuffer },
    cipherSdkService: { getAttachmentDownloadUrl },
  } as unknown as AttachmentDownloadServices;

  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    getAttachmentDownloadUrl.mockResolvedValue(sdkUrl);
    fetchMock = jest.fn().mockResolvedValue({});
    global.fetch = fetchMock;
    // eslint-disable-next-line no-global-assign
    Request = MockRequest as unknown as typeof Request;
  });

  function renderButton(view: AttachmentView = attachment) {
    return renderWithServices(<DownloadAttachment attachment={view} cipher={cipher} />, [
      [FileDownloadService, services.fileDownloadService],
      [ToastService, services.toastService],
      [StateProvider, services.stateProvider],
      [CipherService, services.cipherService],
      [CipherSdkService, services.cipherSdkService],
    ]);
  }

  it("renders the download button with its label", () => {
    renderButton();
    expect(screen.getByRole("button", { hidden: true }).getAttribute("aria-label")).toBe(
      "downloadAttachmentName:attachment-filename",
    );
  });

  it("hides the download button when the attachment has a decryption failure", () => {
    const failed = new AttachmentView();
    failed.id = attachment.id;
    failed.fileName = DECRYPT_ERROR;
    renderButton(failed);
    expect(screen.queryByRole("button", { hidden: true })).toBeNull();
  });

  it("downloads on click", async () => {
    fetchMock.mockResolvedValue({ status: 200 });
    renderButton();
    await act(async () => screen.getByRole("button", { hidden: true }).click());
    expect(download).toHaveBeenCalledWith({ blobData: undefined, fileName: "attachment-filename" });
  });

  it("uses the attachment url when the SDK returns NotFound", async () => {
    jest.mocked(isCipherGetAttachmentDownloadUrlError).mockReturnValueOnce(true);
    getAttachmentDownloadUrl.mockRejectedValue({ variant: "NotFound" });
    await downloadAttachment(services, { attachment, cipher });
    expect(fetchMock).toHaveBeenCalledWith({ url: attachment.url });
  });

  it("calls the file download service", async () => {
    fetchMock.mockResolvedValue({ status: 200 });
    await downloadAttachment(services, { attachment, cipher });
    expect(download).toHaveBeenCalledWith({ blobData: undefined, fileName: attachment.fileName });
  });

  describe("errors", () => {
    it("shows an error toast when fetch fails", async () => {
      fetchMock.mockResolvedValue({ status: 500 });
      await downloadAttachment(services, { attachment, cipher });
      expect(showToast).toHaveBeenCalledWith({ message: "errorOccurred", variant: "error" });
    });

    it("shows an error toast when getDecryptedAttachmentBuffer fails", async () => {
      fetchMock.mockResolvedValue({ status: 200 });
      getDecryptedAttachmentBuffer.mockRejectedValue(new Error());
      await downloadAttachment(services, { attachment, cipher });
      expect(showToast).toHaveBeenCalledWith({ message: "errorOccurred", variant: "error" });
    });
  });

  it("calls the SDK with no options for a regular user download", async () => {
    await downloadAttachment(services, { attachment, cipher });
    expect(getAttachmentDownloadUrl).toHaveBeenCalledWith(
      cipher.id,
      attachment.id,
      activeUserId$.value,
      undefined,
    );
    expect(fetchMock).toHaveBeenCalledWith({ url: sdkUrl });
  });

  it("calls the SDK with asAdmin when admin is true", async () => {
    await downloadAttachment(services, { attachment, cipher, admin: true });
    expect(getAttachmentDownloadUrl).toHaveBeenCalledWith(
      cipher.id,
      attachment.id,
      activeUserId$.value,
      { asAdmin: true },
    );
  });

  it("calls the SDK with emergencyAccessId when set and forces legacy decryption", async () => {
    const emergencyAccessId = "ea-id-123" as EmergencyAccessId;
    fetchMock.mockResolvedValue({ status: 200 });
    await downloadAttachment(services, { attachment, cipher, emergencyAccessId });
    expect(getAttachmentDownloadUrl).toHaveBeenCalledWith(
      cipher.id,
      attachment.id,
      activeUserId$.value,
      { emergencyAccessId },
    );
    expect(getDecryptedAttachmentBuffer.mock.calls[0][4]).toBe(true);
  });

  it("propagates SDK errors without falling back to attachment.url", async () => {
    getAttachmentDownloadUrl.mockRejectedValue(new Error("SDK error"));
    await expect(downloadAttachment(services, { attachment, cipher })).rejects.toThrow("SDK error");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
