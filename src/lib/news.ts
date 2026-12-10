export type NewsItem = { version: number; text: string };

/** Entries newer than the last version Martin closed. A phone with no memory shows only the latest batch. */
export function unseenNews(entries: NewsItem[], seen: string | null | undefined): NewsItem[] {
  const seenVersion = versionNumber(seen);
  if (!seenVersion) {
    const latest = entries.reduce((max, item) => Math.max(max, item.version), 0);
    return entries.filter((item) => item.version === latest);
  }
  return entries.filter((item) => item.version > seenVersion);
}

export function versionNumber(value: string | null | undefined): number {
  const match = value?.match(/(\d+)\s*$/);
  return match ? Number(match[1]) : 0;
}

/** The further-along of the phone memory and the account memory. */
export function highestSeen(...values: Array<string | null | undefined>): string | null {
  let best: string | null = null;
  let bestNumber = 0;
  for (const value of values) {
    const number = versionNumber(value);
    if (value && number > bestNumber) {
      best = value;
      bestNumber = number;
    }
  }
  return best;
}
