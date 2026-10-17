/**
 * The translation services. Each takes `{ text, source, target, uiLanguage, deeplKey }` with the
 * widget's language codes (`source` may be `auto`) and returns
 * `{ text, detected, dictionary }`: the translation, the source language it saw (widget code or
 * null) and, for a single word, other meanings by part of speech.
 *
 * Lizun sends the requests (`network.request`), so CORS does not matter; the hosts are in the
 * manifest's `network`.
 */
import { network } from '/__sdk/index.js';
import { fromServiceCode } from './languages.js';

const GOOGLE = 'https://translate.googleapis.com';
const DEEPL_FREE = 'https://api-free.deepl.com';
const DEEPL_PRO = 'https://api.deepl.com';
const MYMEMORY = 'https://api.mymemory.translated.net';

/** MyMemory takes up to 500 bytes of text per request. */
const MYMEMORY_CHUNK_BYTES = 450;

/**
 * Why a translation failed: `offline`, `limited` (too many requests for now), `noKey`, `badKey`,
 * `quota` (the free amount is used up), `unsupported` (language) or `failed`; `detail` is the
 * service's own words when it gave any.
 */
export class TranslateError extends Error {
  constructor(reason, detail = '') {
    super(detail || reason);
    this.reason = reason;
    this.detail = detail;
  }
}

async function send(url, init) {
  try {
    return await network.request(url, init);
  } catch (error) {
    console.warn('request failed', url.split('?')[0], error);
    throw new TranslateError('offline');
  }
}

function parse(response) {
  try {
    return response.json();
  } catch {
    throw new TranslateError('failed', `HTTP ${response.status}`);
  }
}

// Google Translate, the endpoint its own web widgets use; no key.

function googleCode(code) {
  return { 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }[code] ?? code;
}

async function google({ text, source, target, uiLanguage }) {
  const params = new URLSearchParams({ client: 'gtx', sl: googleCode(source), tl: googleCode(target), hl: uiLanguage, dj: '1' });
  params.append('dt', 't');
  params.append('dt', 'bd');
  const response = await send(`${GOOGLE}/translate_a/single?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams({ q: text }).toString(),
  });
  if (response.status === 429 || response.status === 503) throw new TranslateError('limited');
  if (response.status === 400) throw new TranslateError('unsupported');
  if (!response.ok) throw new TranslateError('failed', `HTTP ${response.status}`);
  const data = parse(response);
  return {
    text: (data.sentences ?? []).map((sentence) => sentence.trans ?? '').join(''),
    detected: fromServiceCode(data.src),
    dictionary: (data.dict ?? [])
      .filter((entry) => entry.pos && entry.terms?.length)
      .map((entry) => ({ pos: entry.pos, terms: entry.terms.slice(0, 6) })),
  };
}

// DeepL API, with the user's key: free keys end in `:fx` and go to api-free.deepl.com.

function deeplSource(code) {
  if (code.startsWith('zh')) return 'ZH';
  if (code === 'no') return 'NB';
  return code.toUpperCase();
}

function deeplTarget(code) {
  return { en: 'EN-US', pt: 'PT-BR', 'zh-Hans': 'ZH-HANS', 'zh-Hant': 'ZH-HANT', no: 'NB' }[code] ?? code.toUpperCase();
}

async function deepl({ text, source, target, deeplKey }) {
  const key = deeplKey.trim();
  if (!key) throw new TranslateError('noKey');
  const body = { text: [text], target_lang: deeplTarget(target) };
  if (source !== 'auto') body.source_lang = deeplSource(source);
  const response = await send(`${key.endsWith(':fx') ? DEEPL_FREE : DEEPL_PRO}/v2/translate`, {
    method: 'POST',
    headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401 || response.status === 403) throw new TranslateError('badKey');
  if (response.status === 456) throw new TranslateError('quota');
  if (response.status === 429) throw new TranslateError('limited');
  if (!response.ok) {
    let detail = '';
    try {
      detail = String(response.json().message ?? '');
    } catch {
      // No JSON in the answer.
    }
    throw new TranslateError(response.status === 400 ? 'unsupported' : 'failed', detail || `HTTP ${response.status}`);
  }
  const translation = parse(response).translations?.[0];
  if (!translation) throw new TranslateError('failed');
  return { text: translation.text, detected: fromServiceCode(translation.detected_source_language), dictionary: [] };
}

// MyMemory, free without a key, about 5000 characters a day per address.

function myMemoryCode(code) {
  return { 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }[code] ?? code;
}

const encoder = new TextEncoder();
const bytes = (value) => encoder.encode(value).length;

/** Splits text into pieces of at most `max` bytes: at sentence ends, then spaces, then anywhere. */
export function splitText(text, max = MYMEMORY_CHUNK_BYTES) {
  const pieces = [];
  for (const sentence of text.split(/(?<=[.!?。！？\n])/)) {
    if (bytes(sentence) <= max) {
      pieces.push(sentence);
      continue;
    }
    for (const word of sentence.split(/(?<=\s)/)) {
      if (bytes(word) <= max) {
        pieces.push(word);
        continue;
      }
      let part = '';
      for (const char of word) {
        if (bytes(part + char) > max) {
          pieces.push(part);
          part = '';
        }
        part += char;
      }
      if (part) pieces.push(part);
    }
  }
  const chunks = [];
  let chunk = '';
  for (const piece of pieces) {
    if (chunk && bytes(chunk + piece) > max) {
      chunks.push(chunk);
      chunk = '';
    }
    chunk += piece;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

/** MyMemory answers with HTML entities such as `&#39;` in places. */
function decodeEntities(value) {
  if (!value.includes('&')) return value;
  return new DOMParser().parseFromString(value, 'text/html').documentElement.textContent ?? value;
}

async function myMemoryRequest(text, pair) {
  const params = new URLSearchParams({ q: text, langpair: pair });
  const response = await send(`${MYMEMORY}/get?${params}`, { method: 'GET' });
  if (response.status === 429) throw new TranslateError('quota');
  const data = parse(response);
  const status = Number(data.responseStatus);
  if (data.quotaFinished || status === 429) throw new TranslateError('quota');
  if (status === 403) throw new TranslateError('unsupported', String(data.responseDetails ?? ''));
  if (status !== 200) throw new TranslateError('failed', String(data.responseDetails ?? `HTTP ${response.status}`));
  return { text: decodeEntities(String(data.responseData?.translatedText ?? '')), detected: data.responseData?.detectedLanguage };
}

async function myMemory({ text, source, target }) {
  const chunks = splitText(text);
  let from = source;
  let detected = null;
  if (source === 'auto') {
    // Its `autodetect` finds the language but then often answers in the wrong one, so the text is
    // translated again with the language it found.
    detected = fromServiceCode((await myMemoryRequest(chunks[0], `autodetect|${myMemoryCode(target)}`)).detected);
    if (!detected) throw new TranslateError('failed', 'language not detected');
    if (detected === target) return { text, detected, dictionary: [] };
    from = detected;
  }
  const pair = `${myMemoryCode(from)}|${myMemoryCode(target)}`;
  const parts = [];
  for (const chunk of chunks) {
    const core = chunk.trim();
    if (!core) {
      parts.push(chunk);
      continue;
    }
    const lead = chunk.match(/^\s*/)[0];
    const trail = chunk.match(/\s*$/)[0];
    parts.push(lead + (await myMemoryRequest(core, pair)).text.trim() + trail);
  }
  return { text: parts.join(''), detected, dictionary: [] };
}

const SERVICES = { google, deepl, mymemory: myMemory };

export function translate(service, request) {
  return (SERVICES[service] ?? google)(request);
}
