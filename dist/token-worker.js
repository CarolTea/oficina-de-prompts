import { countTokens } from "./vendor/o200k.js";

const literalText = { disallowedSpecial: new Set() };
const utf8 = new TextEncoder();

function estimateClaude(text) {
  let estimate = 0;
  for (const match of text.matchAll(/\p{N}+|[\p{L}\p{M}]+|\s+|[^\p{L}\p{M}\p{N}\s]+/gu)) {
    const part = match[0];
    if (/^\p{N}/u.test(part)) {
      estimate += Math.ceil([...part].length / 3);
    } else if (/^[\p{L}\p{M}]/u.test(part)) {
      estimate += Math.max(1, utf8.encode(part).length / 4);
    } else if (/^\s/u.test(part)) {
      estimate += part === " " ? 0 : Math.max(1, part.length / 4);
    } else {
      estimate += Math.max(1, [...part].length * 0.75);
    }
  }
  return Math.round(estimate);
}

self.addEventListener("message", ({ data: { request, texts } }) => {
  try {
    const openai = texts.map(text => countTokens(text, literalText));
    const claude = texts.map(estimateClaude);
    self.postMessage({ request, openai, claude });
  } catch {
    self.postMessage({ request, error: true });
  }
});
