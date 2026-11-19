import { act, renderHook } from "@testing-library/react";
import { Subject } from "rxjs";

import { useSmRefresh } from "./use-sm-refresh.react";

describe("useSmRefresh", () => {
  it("increments for every shared service event and unsubscribes on unmount", () => {
    const secret$ = new Subject<unknown>();
    const project$ = new Subject<unknown>();
    const sources = [secret$, project$];
    const { result, unmount } = renderHook(() => useSmRefresh(sources));

    expect(result.current).toBe(0);
    act(() => secret$.next(null));
    act(() => project$.next({ id: "p1" }));
    expect(result.current).toBe(2);
    expect(secret$.observers).toHaveLength(1);
    expect(project$.observers).toHaveLength(1);

    unmount();
    expect(secret$.observers).toHaveLength(0);
    expect(project$.observers).toHaveLength(0);
  });
});
