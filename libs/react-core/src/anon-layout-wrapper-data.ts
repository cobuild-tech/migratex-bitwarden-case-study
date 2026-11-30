import { Observable, Subject } from "rxjs";

import { BitSvg } from "@bitwarden/assets/svg";

export interface Translation {
  key: string;
  placeholders?: Array<string | number>;
}

export interface AnonLayoutWrapperData {
  pageTitle?: string | Translation | null;
  pageSubtitle?: string | Translation | null;
  pageIcon?: BitSvg | null;
  hidePageIcon?: boolean;
  contentVerticalPadding?: "compact" | "default";
  footerVerticalPadding?: "compact" | "default";
  heroTextAlignment?: "left" | "center";
  showReadonlyHostname?: boolean;
  maxWidth?: "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl";
  hideCardWrapper?: boolean;
  hideBackgroundIllustration?: boolean;
  secondaryContentLocation?: "main" | "footer";
}

export const ANON_LAYOUT_DEFAULTS: Required<AnonLayoutWrapperData> = {
  pageTitle: null,
  pageSubtitle: null,
  pageIcon: null,
  hidePageIcon: false,
  contentVerticalPadding: "default",
  footerVerticalPadding: "default",
  heroTextAlignment: "center",
  showReadonlyHostname: false,
  maxWidth: "md",
  hideCardWrapper: false,
  hideBackgroundIllustration: false,
  secondaryContentLocation: "main",
};

/** Shared token consumed by both the retiring Angular shell and the React layouts. */
export abstract class AnonLayoutWrapperDataService {
  abstract setAnonLayoutWrapperData(data: Partial<AnonLayoutWrapperData>): void;
  abstract anonLayoutWrapperData$(): Observable<Partial<AnonLayoutWrapperData>>;
  abstract cacheRouteData(data: Partial<AnonLayoutWrapperData>): void;
  abstract resetToCachedRouteData(): void;
}

export class DefaultAnonLayoutWrapperDataService implements AnonLayoutWrapperDataService {
  private readonly data = new Subject<Partial<AnonLayoutWrapperData>>();
  private cachedRouteData: Partial<AnonLayoutWrapperData> = {};

  setAnonLayoutWrapperData(data: Partial<AnonLayoutWrapperData>): void {
    this.data.next(data);
  }

  anonLayoutWrapperData$(): Observable<Partial<AnonLayoutWrapperData>> {
    return this.data.asObservable();
  }

  cacheRouteData(data: Partial<AnonLayoutWrapperData>): void {
    this.cachedRouteData = data;
  }

  resetToCachedRouteData(): void {
    this.data.next({ ...ANON_LAYOUT_DEFAULTS, ...this.cachedRouteData });
  }
}
