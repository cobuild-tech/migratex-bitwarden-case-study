import { Ref, RefCallback, useCallback } from "react";

/** One callback ref that sets every given ref. */
export function mergeRefs<T>(...refs: (Ref<T> | undefined)[]): RefCallback<T> {
  return (value) => {
    const cleanups = refs.map((ref) => {
      if (typeof ref === "function") {
        return ref(value);
      }
      if (ref != null) {
        (ref as { current: T | null }).current = value;
      }
      return undefined;
    });
    return () => {
      refs.forEach((ref, i) => {
        const cleanup = cleanups[i];
        if (typeof cleanup === "function") {
          cleanup();
        } else if (typeof ref === "function") {
          ref(null);
        } else if (ref != null) {
          (ref as { current: T | null }).current = null;
        }
      });
    };
  };
}

/**
 * `mergeRefs` as a stable callback ref. Use it in components: the refs are only touched when React
 * attaches the element, never during render.
 */
export function useMergeRefs<T>(
  ...refs: [Ref<T> | undefined, Ref<T> | undefined, (Ref<T> | undefined)?]
): RefCallback<T> {
  const [first, second, third] = refs;
  return useCallback(
    (value: T | null) => mergeRefs(first, second, third)(value),
    [first, second, third],
  );
}
