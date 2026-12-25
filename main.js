import { clipboard, language, ready, settings, storage } from '/__sdk/index.js';
import { languageName } from './languages.js';
import { closePicker, initPicker, openPicker, render as renderPicker } from './picker.js';
import { translate, TranslateError } from './services.js';
import { TEXTS, pickLanguage } from './texts.js';

/** How long typing has to pause before the text is translated. */
const TYPING_DELAY = 600;
/** How long saving waits for more changes. */
const SAVE_DELAY = 500;
const RECENT_MAX = 6;
/** Errors after which trying again the same way can help. */
const RETRYABLE = new Set(['offline', 'limited', 'failed']);

const translateSection = document.getElementById('translate');
const sourceButton = document.getElementById('source');
const sourceName = document.getElementById('source-name');
const targetButton = document.getElementById('target');
const targetName = document.getElementById('target-name');
const swapButton = document.getElementById('swap');
const input = document.getElementById('input');
const clearButton = document.getElementById('clear');
const resultBox = document.getElementById('result');
const translationLine = document.getElementById('translation');
const dictionaryList = document.getElementById('dictionary');
const statusLine = document.getElementById('status');
const retryButton = document.getElementById('retry');
const copyButton = document.getElementById('copy');
const copyIcon = document.getElementById('copy-icon');

let lang = 'en';
let text = TEXTS.en;
let options;

/**
 * The chosen languages: `source` may be `auto`; `alternate` is used instead of `target` when the
 * detected language already is the target (the target before the last change); `recent` are
 * the last picked languages.
 */
let choice = { source: 'auto', target: 'en', alternate: null, recent: [] };
/**
 * The last translation: what was asked (`input`, `source`, `target`, `alternate`, `service`) and
 * what came back (`text`, `detected`, `used` = the language it is in, `dictionary`).
 */
let result = null;
/** '', 'translating', or why the last try failed (a `TranslateError` reason). */
let status = '';
let errorDetail = '';
/** Number of the latest request, so an older answer that comes late is dropped. */
let latest = 0;
let typingTimer;
let saveTimer;
let copiedTimer;

function name(code) {
  return languageName(code, lang);
}

function sameRequest(previous, request) {
  return (
    !!previous &&
    previous.input === request.input &&
    previous.source === request.source &&
    previous.target === request.target &&
    previous.alternate === request.alternate &&
    previous.service === request.service
  );
}

async function run({ force = false } = {}) {
  clearTimeout(typingTimer);
  typingTimer = undefined;
  const query = input.value.trim();
  if (!query) {
    latest++;
    result = null;
    status = '';
    render();
    save();
    return;
  }
  const request = {
    input: input.value,
    source: choice.source,
    target: choice.target,
    alternate: choice.alternate,
    service: options.service,
  };
  if (!force && !status && sameRequest(result, request)) return;
  const id = ++latest;
  status = 'translating';
  render();
  const ask = (source, target) =>
    translate(request.service, { text: query, source, target, uiLanguage: lang, deeplKey: options.deeplKey ?? '' });
  try {
    let answer = await ask(request.source, request.target);
    let used = request.target;
    const detected = request.source === 'auto' ? answer.detected : null;
    if (detected && detected === request.target && request.alternate && request.alternate !== request.target) {
      answer = await ask(detected, request.alternate);
      used = request.alternate;
    }
    if (id !== latest) return;
    result = { ...request, text: answer.text, detected, used, dictionary: answer.dictionary };
    status = '';
    errorDetail = '';
  } catch (error) {
    if (id !== latest) return;
    console.warn('translation failed', error);
    result = null;
    status = error instanceof TranslateError ? error.reason : 'failed';
    errorDetail = error instanceof TranslateError ? error.detail : '';
  }
  render();
  save();
}

function schedule() {
  clearTimeout(typingTimer);
  typingTimer = options.live ? setTimeout(run, TYPING_DELAY) : undefined;
}

function remember(code) {
  if (code === 'auto') return;
  choice.recent = [code, ...choice.recent.filter((other) => other !== code)].slice(0, RECENT_MAX);
}

/** The language the text is in, when known: the chosen one or the detected one. */
function knownSource() {
  if (choice.source !== 'auto') return choice.source;
  return result && !status ? result.detected : null;
}

function setTarget(code) {
  if (code === choice.target) return;
  if (code === choice.source) choice.source = choice.target;
  choice.alternate = choice.target;
  choice.target = code;
}

function setSource(code) {
  if (code !== 'auto' && code === choice.target) {
    const other = knownSource() ?? choice.alternate;
    if (other && other !== code) {
      choice.alternate = choice.target;
      choice.target = other;
    }
  }
  choice.source = code;
}

function swap() {
  const from = knownSource();
  if (!from) return;
  const to = result && !status ? result.used : choice.target;
  if (choice.source !== 'auto') choice.source = to;
  choice.alternate = to;
  choice.target = from;
  // Text typed since the last translation stays; only a translation of the text shown replaces it.
  if (result && !status && result.input === input.value) input.value = result.text;
  remember(from);
  run({ force: true });
}

function renderDictionary() {
  const entries = result && (!status || status === 'translating') ? result.dictionary : [];
  dictionaryList.replaceChildren(
    ...entries.map((entry) => {
      const line = document.createElement('p');
      const pos = document.createElement('span');
      pos.className = 'pos';
      pos.textContent = `${entry.pos} `;
      line.append(pos, entry.terms.join(', '));
      return line;
    }),
  );
  dictionaryList.hidden = !entries.length;
}

function render() {
  const detected = choice.source === 'auto' && result && !status ? result.detected : null;
  sourceName.textContent = choice.source !== 'auto' ? name(choice.source) : detected ? text.autoFound(name(detected)) : text.auto;
  targetName.textContent = name(choice.target);
  sourceButton.title = text.from;
  targetButton.title = text.to;
  swapButton.title = text.swap;
  swapButton.disabled = !knownSource();

  input.placeholder = options.live ? text.placeholder : text.placeholderEnter;
  clearButton.title = text.clear;
  clearButton.hidden = !input.value;

  const shown = result && (!status || status === 'translating') ? result : null;
  translationLine.textContent = shown?.text ?? '';
  translationLine.hidden = !shown;
  resultBox.classList.toggle('stale', status === 'translating' && !!shown);
  renderDictionary();

  let note = '';
  if (status === 'translating') note = shown ? '' : text.translating;
  else if (status) note = text.errors[status] ?? text.errors.failed;
  else if (result && result.used !== result.target) note = text.flipped(name(result.used));
  if (status === 'failed' && errorDetail) note += ` (${errorDetail})`;
  statusLine.textContent = note;
  statusLine.hidden = !note;
  statusLine.classList.toggle('error', !!status && status !== 'translating');
  retryButton.textContent = text.retry;
  retryButton.hidden = !RETRYABLE.has(status);

  copyButton.hidden = !(result && !status && result.text);
  if (!copiedTimer) copyButton.title = text.copy;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    storage.set('choice', choice).catch((error) => console.warn('could not keep the languages', error));
    storage
      .set('last', { input: input.value, result })
      .catch((error) => console.warn('could not keep the text', error));
  }, SAVE_DELAY);
}

function showPicker(side) {
  translateSection.hidden = true;
  openPicker({ side, current: side === 'source' ? choice.source : choice.target, recent: choice.recent });
}

function hidePicker() {
  closePicker();
  translateSection.hidden = false;
}

let pickerSide = 'target';

initPicker({
  text: () => text,
  language: () => lang,
  onPick(code) {
    if (pickerSide === 'source') setSource(code);
    else setTarget(code);
    remember(code);
    hidePicker();
    render();
    save();
    run();
  },
  onCancel: hidePicker,
});

sourceButton.addEventListener('click', () => {
  pickerSide = 'source';
  showPicker('source');
});

targetButton.addEventListener('click', () => {
  pickerSide = 'target';
  showPicker('target');
});

swapButton.addEventListener('click', swap);

input.addEventListener('input', () => {
  clearButton.hidden = !input.value;
  schedule();
  save();
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    run();
  }
});

clearButton.addEventListener('click', () => {
  input.value = '';
  run();
  input.focus();
});

retryButton.addEventListener('click', () => run({ force: true }));

copyButton.addEventListener('click', async () => {
  if (!result) return;
  clearTimeout(copiedTimer);
  try {
    await clipboard.writeText(result.text);
    copyButton.title = text.copied;
    copyIcon.src = './icons/check.svg';
  } catch (error) {
    console.warn('could not copy', error);
    copyButton.title = text.copyFailed;
  }
  copiedTimer = setTimeout(() => {
    copiedTimer = undefined;
    copyIcon.src = './icons/copy.svg';
    copyButton.title = text.copy;
  }, 1500);
});

const context = await ready();
lang = pickLanguage(context.language);
text = TEXTS[lang];
language.subscribe((next) => {
  lang = pickLanguage(next);
  text = TEXTS[lang];
  render();
  renderPicker();
});
options = context.settings;
settings.subscribe((next) => {
  const changed = next.service !== options.service || (next.service === 'deepl' && next.deeplKey !== options.deeplKey);
  options = next;
  render();
  if (changed) run({ force: true });
});

// A first start translates into the interface language, and back into English.
choice.target = lang;
choice.alternate = lang === 'en' ? null : 'en';
try {
  const stored = await storage.get('choice');
  if (stored?.target) choice = { ...choice, ...stored };
  const last = await storage.get('last');
  if (typeof last?.input === 'string') {
    input.value = last.input;
    if (last.result?.input === last.input) result = last.result;
  }
} catch (error) {
  console.warn('could not read the stored languages', error);
}
render();
if (input.value.trim() && !result) run();
