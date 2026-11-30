import { ElementRef, Injectable, signal } from "@angular/core";
import { toObservable } from "@angular/core/rxjs-interop";

/**
 * A service is needed because we can't inject a directive defined in the template of a parent component. The parent's template is initialized after projected content.
 **/
@Injectable({ providedIn: "root" })
export class ScrollLayoutService {
  readonly scrollableRef = signal<ElementRef<HTMLElement> | null>(null);
  scrollableRef$ = toObservable(this.scrollableRef);

  /**
   * Whether the page is restoring a scroll position, so the collapsing regions start collapsed.
   */
  readonly restoredScrolled = signal(false);
}
