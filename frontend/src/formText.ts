// API の String.strip() と同じ空白。改行以外の制御区切りを含み、改行禁止の空白（NBSP など）は含まない。
const STRIP_CHARACTERS =
  "\t\n\v\f\r\u001c\u001d\u001e\u001f \u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2008\u2009\u200a\u2028\u2029\u205f\u3000";

export function stripText(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && STRIP_CHARACTERS.includes(value.charAt(start))) start++;
  while (end > start && STRIP_CHARACTERS.includes(value.charAt(end - 1))) end--;
  return value.slice(start, end);
}

export function validateText(input: HTMLInputElement, max: number): void {
  const normalized = stripText(input.value);
  let message = "";
  if (normalized.includes("\0")) message = "使用できない文字が含まれています。";
  else if (!normalized || [...normalized].length > max) message = `前後の空白を除いて1〜${max}文字で入力してください。`;
  input.setCustomValidity(message);
}
