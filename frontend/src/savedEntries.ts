/** この端末から申し込んだ募集の本人用リンク。申込ごとに保存して、別タブでの追加も残す。 */
const legacyKey = (eventId: string) => `teiin:entry:${eventId}`;
const prefix = (eventId: string) => `teiin:entries:${eventId}:`;

export function savedEntries(eventId: string) {
  const entries = new Map<string, string>();
  try {
    const legacy = localStorage.getItem(legacyKey(eventId));
    if (legacy) entries.set(legacy, "");
    const start = prefix(eventId);
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(start)) entries.set(key.slice(start.length), localStorage.getItem(key) ?? "");
    }
  } catch {
    // 端末の保存領域を使えない場合も本人用画面のコピー欄を使える。
  }
  return Array.from(entries, ([token, name]) => ({ token, name }));
}

export function rememberEntry(entry: { eventId: string; token: string; name: string }) {
  try {
    localStorage.setItem(prefix(entry.eventId) + entry.token, entry.name);
  } catch {
    // 申込は完了しているので、本人用画面に進む。
  }
}

export function forgetEntry(eventId: string, token: string) {
  try {
    localStorage.removeItem(prefix(eventId) + token);
    if (localStorage.getItem(legacyKey(eventId)) === token) localStorage.removeItem(legacyKey(eventId));
  } catch {
    // 保存領域を利用できなくても辞退は完了している。
  }
}
