export const validDomainNameRegex =
  /^(?!(http(s)?:\/\/|www\.))([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

export function isValidDomainName(value: string): boolean {
  return value.length === 0 || validDomainNameRegex.test(value);
}

export function isUniqueDomainName(value: string, values: readonly string[]): boolean {
  if (value.length === 0) {
    return true;
  }

  const lowerTrimmedValue = value.toLowerCase().trim();
  return !values.some((item) => item.toLowerCase().trim() === lowerTrimmedValue);
}
