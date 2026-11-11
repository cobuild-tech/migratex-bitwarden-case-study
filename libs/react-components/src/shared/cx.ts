type ClassValue = string | false | null | undefined | ClassValue[];

/** Joins class names, skipping falsy values. The React counterpart of Angular's `[class]` binding. */
export function cx(...values: ClassValue[]): string {
  const out: string[] = [];
  const push = (value: ClassValue) => {
    if (Array.isArray(value)) {
      value.forEach(push);
    } else if (value) {
      out.push(value);
    }
  };
  values.forEach(push);
  return out.join(" ");
}
