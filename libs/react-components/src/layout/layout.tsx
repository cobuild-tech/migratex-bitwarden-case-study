import {
  createContext,
  HTMLAttributes,
  ReactNode,
  UIEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  defaultDialogService,
  DialogEntry,
  ReactDialogService,
  useDialogEntries,
} from "../dialog/dialog-service";
import { cx } from "../shared/cx";
import { SIDERAIL_WIDTH_REM, useSideNav } from "../navigation/side-nav";

export const MAIN_CONTENT_MIN_WIDTH_REM = 24;
type ScrollDirection = "up" | "down";
type LayoutRuntime = {
  attachedFooter: ReactNode;
  setAttachedFooter: (content: ReactNode) => void;
  scrolled: boolean;
  direction: ScrollDirection;
  reportScroll: (top: number) => void;
  restoring: boolean;
};
const LayoutRuntimeContext = createContext<LayoutRuntime | null>(null);

/** Attaches content to the layout's pinned footer region until this component unmounts. */
export function LayoutFooterPortal({ children }: { children: ReactNode }): null {
  const runtime = useContext(LayoutRuntimeContext);
  if (!runtime) throw new Error("LayoutFooterPortal must be rendered inside Layout");
  const setFooter = runtime.setAttachedFooter;
  useEffect(() => {
    setFooter(children);
    return () => setFooter(null);
  }, [children, setFooter]);
  return null;
}

/** Reports a nested scroll owner to every collapse region in the current layout. */
export function ScrollCollapseSource({ onScroll, ...props }: HTMLAttributes<HTMLDivElement>) {
  const runtime = useContext(LayoutRuntimeContext);
  return (
    <div
      {...props}
      onScroll={(event) => {
        runtime?.reportScroll(event.currentTarget.scrollTop);
        onScroll?.(event);
      }}
    />
  );
}

/** Collapses on downward scroll, expands on upward scroll, and stays open while focus is inside. */
export function CollapseOnScroll({
  children,
  disabled = false,
  className,
}: {
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const runtime = useContext(LayoutRuntimeContext);
  const [focusWithin, setFocusWithin] = useState(false);
  const collapsed = !disabled && !focusWithin && runtime?.scrolled && runtime.direction === "down";
  return (
    <div
      className={cx(
        "tw-min-h-0 tw-overflow-hidden",
        !runtime?.restoring && "motion-safe:tw-transition-[max-height,padding]",
        collapsed ? "tw-max-h-0 tw-py-0" : "tw-max-h-[100vh]",
        runtime?.scrolled &&
          !collapsed &&
          "tw-border-0 tw-border-b tw-border-solid tw-border-border-base",
        className,
      )}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusWithin(false);
      }}
    >
      {children}
    </div>
  );
}
export type LayoutProps = {
  sideNav?: ReactNode;
  children: ReactNode;
  drawer?: ReactNode;
  dialogService?: ReactDialogService;
  footer?: ReactNode;
  /** Declared drawer width, matching the dialog drawer size map. */
  drawerWidthRem?: number;
  rounded?: boolean;
  skipToContentLabel?: string;
  className?: string;
  /** Starts collapse regions in their restored, scrolled state until the user scrolls. */
  restoredScrolled?: boolean;
};
export function Layout({
  sideNav,
  children,
  drawer,
  dialogService = defaultDialogService,
  footer,
  drawerWidthRem = 32,
  rounded = false,
  skipToContentLabel = "Skip to content",
  className,
  restoredScrolled = false,
}: LayoutProps) {
  const nav = useSideNav();
  const dialogEntries = useDialogEntries(dialogService);
  const activeDrawer = [...dialogEntries].reverse().find((entry) => entry.ref.isDrawer);
  const drawerContent = useMemo(
    () =>
      drawer ??
      (activeDrawer ? (
        <DialogEntry entry={activeDrawer} service={dialogService} contained />
      ) : null),
    [activeDrawer, dialogService, drawer],
  );
  const container = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const [attachedFooter, setAttachedFooter] = useState<ReactNode>(null);
  const [scrollState, setScrollState] = useState<{
    top: number;
    direction: ScrollDirection;
    restoring: boolean;
  }>({
    top: restoredScrolled ? 1 : 0,
    direction: restoredScrolled ? "down" : "up",
    restoring: restoredScrolled,
  });
  const reportScroll = useCallback((top: number) => {
    setScrollState((previous) => ({
      top,
      direction: top > previous.top ? "down" : top < previous.top ? "up" : previous.direction,
      restoring: false,
    }));
  }, []);
  const runtime = useMemo<LayoutRuntime>(
    () => ({
      attachedFooter,
      setAttachedFooter,
      scrolled: scrollState.top !== 0,
      direction: scrollState.direction,
      reportScroll,
      restoring: scrollState.restoring,
    }),
    [attachedFooter, reportScroll, scrollState],
  );
  const [containerWidthRem, setContainerWidthRem] = useState(0);
  const { setOpen, setPushMode, widthRem, isPushMode, open } = nav;
  useEffect(() => dialogService.attachLayoutHost(), [dialogService]);
  useEffect(() => {
    if (!container.current || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const px = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const width = container.current!.clientWidth / px;
      setContainerWidthRem(width);
      const drawerMinimum = drawerContent ? 24 : 0;
      const fullNavCanPush = width - widthRem - drawerMinimum >= MAIN_CONTENT_MIN_WIDTH_REM;
      const siderailCanPush =
        width - SIDERAIL_WIDTH_REM - drawerMinimum >= MAIN_CONTENT_MIN_WIDTH_REM;
      setPushMode(fullNavCanPush);
      if (drawerContent && open && !fullNavCanPush && siderailCanPush) setOpen(false);
    };
    const observer = new ResizeObserver(update);
    observer.observe(container.current);
    update();
    return () => observer.disconnect();
  }, [drawerContent, open, setOpen, setPushMode, widthRem]);
  const drawerPush =
    !!drawerContent &&
    containerWidthRem - (sideNav ? SIDERAIL_WIDTH_REM : 0) - 24 >= MAIN_CONTENT_MIN_WIDTH_REM;
  const siderailPush =
    !!sideNav &&
    containerWidthRem - SIDERAIL_WIDTH_REM - (drawerPush ? 24 : 0) >= MAIN_CONTENT_MIN_WIDTH_REM;
  const navColumn = !sideNav
    ? "0px"
    : isPushMode && open
      ? `${widthRem}rem`
      : siderailPush
        ? `${SIDERAIL_WIDTH_REM}rem`
        : "0px";
  const mainColumn =
    drawerContent && !drawerPush ? "0px" : `minmax(${MAIN_CONTENT_MIN_WIDTH_REM}rem,1fr)`;
  const drawerColumn = !drawerContent
    ? "0px"
    : drawerPush
      ? `minmax(24rem,${drawerWidthRem}rem)`
      : "1fr";
  const columns = `${navColumn} ${mainColumn} ${drawerColumn}`;
  const resolvedFooter = footer ?? attachedFooter;
  return (
    <LayoutRuntimeContext.Provider value={runtime}>
      <bit-layout className={cx("tw-block tw-h-screen", className)}>
        <div
          ref={container}
          className="tw-grid tw-relative tw-size-full tw-overflow-hidden"
          style={{ gridTemplateColumns: columns }}
        >
          <div className="tw-fixed tw-z-50 tw-w-full tw-flex tw-justify-center tw-opacity-0 focus-within:tw-opacity-100 tw-pointer-events-none focus-within:tw-pointer-events-auto">
            <a
              href="#main-content"
              onClick={() => main.current?.focus()}
              className="tw-bg-background-alt3 tw-p-2"
            >
              {skipToContentLabel}
            </a>
          </div>
          {sideNav}
          <main
            ref={main}
            id="main-content"
            tabIndex={-1}
            onScroll={(event: UIEvent<HTMLElement>) => reportScroll(event.currentTarget.scrollTop)}
            // Padding follows the VFO1 flag like Angular's `vfo1Enabled()`. `tw-pt-6` sorts after
            // `tw-p-*`, so it sets the top padding in both modes, as it does in Angular.
            className={cx(
              "tw-col-start-2 tw-overflow-auto tw-bg-background tw-pt-6 tw-@container has-[bit-page]:tw-p-0",
              nav.version === "vfo1" ? "tw-p-10 has-[bit-header]:tw-pt-0" : "tw-p-8",
              rounded && sideNav && "tw-rounded-tl-2xl",
            )}
          >
            {children}
          </main>
          {resolvedFooter && (
            <div className="tw-col-start-2 tw-row-start-1 tw-z-50 tw-contain-layout tw-pointer-events-none">
              {resolvedFooter}
            </div>
          )}
          {!nav.isPushMode && nav.open && (
            <button
              type="button"
              aria-label="Close navigation"
              onClick={nav.toggle}
              className="tw-fixed tw-inset-0 tw-z-40 tw-bg-black/30"
            />
          )}
          {drawerContent && (
            <div className="tw-col-start-3 tw-row-start-1 tw-relative tw-z-30 tw-h-full">
              {drawerContent}
            </div>
          )}
        </div>
      </bit-layout>
    </LayoutRuntimeContext.Provider>
  );
}
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  const { version } = useSideNav();
  return (
    <bit-page
      className={cx("tw-flex tw-h-full tw-min-h-0 tw-flex-col tw-overflow-y-hidden", className)}
    >
      <div
        className={cx(
          "tw-flex tw-min-h-0 tw-flex-1 tw-flex-col tw-overflow-y-auto tw-py-6",
          version === "vfo1" ? "tw-px-10 has-[bit-header]:tw-pt-0" : "tw-px-8",
        )}
      >
        {children}
      </div>
    </bit-page>
  );
}
