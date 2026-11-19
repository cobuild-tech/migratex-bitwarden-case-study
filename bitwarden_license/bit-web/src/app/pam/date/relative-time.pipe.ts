import { LOCALE_ID, Pipe, PipeTransform, inject } from "@angular/core";

import { relativeTime } from "./relative-time";

/** A localized relative phrase, e.g. "5 min. ago" or "in 2 hr.". */
@Pipe({
  name: "relativeTime",
})
export class RelativeTimePipe implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);

  transform(value: string | null | undefined): string {
    return relativeTime(this.locale, value);
  }
}
