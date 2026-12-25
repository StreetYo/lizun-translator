# Translator for Lizun

Translate text right in the [Lizun](https://github.com/StreetYo/Lizun) island: type or paste
it on the left, the translation appears on the right. Google Translate by default, or DeepL with
your own key, or MyMemory.

## Install

In Lizun, open Settings > Library and press Install on Translator. Or paste this link under Other
sources on the same page:

```
https://github.com/StreetYo/lizun-translator
```

The widget needs a Lizun build with `network.request` and `clipboard.writeText`.

## Using it

- Click the left field and type or paste (Ctrl+V). The text is translated when you pause typing,
  or at once when you press Enter; Shift+Enter starts a new line. With "Translate as you type"
  off in the settings, only Enter translates.
- The language on the left is detected by default ("French · detected"). Click either language
  to pick another one: type a few letters of its name, in your language or in English, and press
  Enter, or click it. The languages you picked last are at the top.
- When the text already is in the language on the right, it is translated into the language you
  had there before (into English at first). The note under the translation says so. So with
  Russian on the right, Russian text goes into English and everything else into Russian.
- The arrows between the languages swap them and put the translation on the left.
- For a single word, Google also lists other meanings by part of speech.
- The button in the corner of the translation copies it; you can also select part of it.
- The last text, its translation and the languages are remembered.

Settings (Settings > Widgets > Translator): which service translates, the DeepL key, and
whether to translate as you type.

## Services

| Service | Key | Notes |
|---|---|---|
| Google Translate | none | The endpoint Google's own web widgets use (`translate.googleapis.com`, `client=gtx`), as other free translators such as Crow Translate do. It is not an official API, so Google may limit it; then the widget says so and another service can be picked. |
| DeepL | yours | Best quality for European languages. A free key from [deepl.com/pro-api](https://www.deepl.com/pro-api) gives 500,000 characters a month; free keys end in `:fx` and go to `api-free.deepl.com`, paid ones to `api.deepl.com`. The key is kept encrypted by Lizun. DeepL knows fewer languages; for the others it answers that it cannot translate. |
| MyMemory | none | An official free API, about 5000 characters a day per address. Translation quality is lower, especially for short phrases. Text is sent in pieces of up to 450 bytes, and a detected language costs one more request. |

## Permissions

| Permission | Why |
|---|---|
| `storage` | Keeps the chosen languages, the recent ones and the last text with its translation. They stay on this computer, in Lizun's own storage. |
| `clipboard:write` | Copies the translation when you click the copy button. |
| Network `https://translate.googleapis.com` | Google Translate. Gets the text you translate. |
| Network `https://api-free.deepl.com`, `https://api.deepl.com` | DeepL, only when picked in the settings. Gets the text and your key. |
| Network `https://api.mymemory.translated.net` | MyMemory, only when picked in the settings. Gets the text. |

Only the text you ask to translate is sent, and only to the service picked in the settings.

## Development

The widget is plain HTML, CSS and JavaScript with no build step:

| File | What it is |
|---|---|
| `manifest.json` | Id, size, permissions, network, settings and their Russian translation |
| `index.html`, `style.css` | Page shown in the island, built on the island theme (`--lz-*` variables) |
| `main.js` | Text field, when to translate, the languages and swapping, drawing, copying, settings and storage |
| `services.js` | Google Translate, DeepL and MyMemory behind one `translate` call, with their errors |
| `languages.js` | The languages offered, their names (`Intl.DisplayNames`) and the services' codes for them |
| `picker.js` | The language picker with search |
| `texts.js` | The widget's texts in English and Russian |
| `icons/` | Icons |

To try changes, choose this folder in Settings > Library > Other sources, or copy it to
`%APPDATA%\app.lizun.desktop\widgets\lizun.translator\` and press Reload. How widgets work:
[Writing a Lizun widget](https://github.com/StreetYo/Lizun/blob/master/docs/widgets.md).

To release a version, raise `version` in `manifest.json` and push, then
[update Lizun's catalog](https://github.com/StreetYo/Lizun/blob/master/docs/widget-catalog.md#adding-your-widget),
which pins every widget to a commit.
