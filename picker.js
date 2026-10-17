/**
 * The language picker: takes the place of the text panes, with a search field, the recent
 * languages and all of them. A click or Enter picks one.
 */
import { keyboard } from '/__sdk/index.js';
import { languageName, sortedLanguages } from './languages.js';

const section = document.getElementById('picker');
const title = document.getElementById('picker-title');
const input = document.getElementById('query');
const cancel = document.getElementById('cancel');
const list = document.getElementById('list');

/** @type {{ text: () => object, language: () => string, onPick: (code: string) => void, onCancel: () => void }} */
let hooks;
/** What is being picked: `source` (offers Detect) or `target`. */
let side = 'target';
let current = '';
let recent = [];
/** Search matches in order, and the one chosen with the arrow keys. */
let matches = [];
let active = 0;

function normalize(value) {
  return value.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** All choices as `{ code, name, keys }`, Detect first for the source. */
function choices() {
  const ui = hooks.language();
  const all = sortedLanguages(ui).map(({ code, name }) => ({
    code,
    name,
    keys: [normalize(name), normalize(languageName(code, 'en')), code.toLowerCase()],
  }));
  if (side === 'source') all.unshift({ code: 'auto', name: hooks.text().auto, keys: [normalize(hooks.text().auto), 'auto'] });
  return all;
}

function search(query) {
  const needle = normalize(query.trim());
  const starts = [];
  const contains = [];
  for (const choice of choices()) {
    if (choice.keys.some((key) => key.startsWith(needle))) starts.push(choice);
    else if (choice.keys.some((key) => key.includes(needle))) contains.push(choice);
  }
  return [...starts, ...contains];
}

function item(choice, index) {
  const button = document.createElement('button');
  button.className = 'item';
  if (choice.code === current) button.classList.add('current');
  if (index === active) button.classList.add('active');
  button.textContent = choice.name;
  button.title = choice.name;
  button.addEventListener('click', () => pick(choice.code));
  return button;
}

function heading(label) {
  const element = document.createElement('p');
  element.className = 'heading';
  element.textContent = label;
  return element;
}

function grid(items) {
  const element = document.createElement('div');
  element.className = 'grid';
  element.append(...items);
  return element;
}

export function render() {
  if (section.hidden) return;
  const text = hooks.text();
  title.textContent = side === 'source' ? text.from : text.to;
  input.placeholder = text.search;
  cancel.title = text.cancel;
  if (input.value.trim()) {
    matches = search(input.value);
    active = Math.min(active, Math.max(matches.length - 1, 0));
    list.replaceChildren(matches.length ? grid(matches.map(item)) : heading(text.nothingFound));
    list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  matches = [];
  const all = choices();
  const byCode = new Map(all.map((choice) => [choice.code, choice]));
  const recentChoices = recent.map((code) => byCode.get(code)).filter(Boolean);
  const children = [];
  if (recentChoices.length) children.push(heading(text.recent), grid(recentChoices.map((choice) => item(choice, -1))));
  children.push(heading(text.all), grid(all.map((choice) => item(choice, -1))));
  list.replaceChildren(...children);
}

function pick(code) {
  keyboard.release();
  hooks.onPick(code);
}

/** Shows the picker for `side`; the cursor goes to the search field (it opens from a click). */
export function openPicker(options) {
  side = options.side;
  current = options.current;
  recent = options.recent.filter((code) => side === 'source' || code !== 'auto');
  section.hidden = false;
  input.value = '';
  active = 0;
  render();
  list.scrollTop = 0;
  input.focus();
}

export function closePicker() {
  section.hidden = true;
}

export function initPicker(options) {
  hooks = options;

  input.addEventListener('input', () => {
    active = 0;
    render();
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!matches.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + matches.length) % matches.length;
      render();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (matches.length) pick(matches[active].code);
    } else if (event.key === 'Escape') {
      hooks.onCancel();
    }
  });

  cancel.addEventListener('click', () => {
    keyboard.release();
    hooks.onCancel();
  });
}
