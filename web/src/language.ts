import { languageMessages, type Message } from './language-messages';

export type Language = 'es' | 'en';

export function message(key: Message): string {
  return languageMessages[key][language()];
}

const preferenceKey = 'mkd_ui_language';
const translatedAttributes = {
  title: 'data-es-title',
  placeholder: 'data-es-placeholder',
  'aria-label': 'data-es-aria-label',
  alt: 'data-es-alt',
} as const;

export function language(): Language {
  const defaultLanguage = typeof window === 'undefined' || !window.location?.origin ? 'en' : 'es';
  try {
    const saved = localStorage.getItem(preferenceKey);
    return saved === 'en' || saved === 'es' ? saved : defaultLanguage;
  } catch {
    return defaultLanguage;
  }
}

export function uiText(english: string, spanish: string): string {
  return language() === 'es' ? spanish : english;
}

function translateMarkup(root: Document, selected: Language): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const markers: Comment[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const comment = node as Comment;
    if (comment.data.startsWith('es:')) markers.push(comment);
  }
  for (const marker of markers) {
    const text = marker.nextSibling;
    if (selected === 'es' && text?.nodeType === Node.TEXT_NODE) {
      const trailingWhitespace = text.textContent?.match(/\s*$/)?.[0] ?? '';
      text.textContent = decodeURIComponent(marker.data.slice(3)) + trailingWhitespace;
    }
    marker.remove();
  }
  if (selected === 'es') {
    for (const [attribute, source] of Object.entries(translatedAttributes)) {
      root.querySelectorAll(`[${source}]`).forEach((element) => {
        element.setAttribute(attribute, element.getAttribute(source) ?? '');
      });
    }
  }
}

export function applyDocumentLanguage(): void {
  const selected = language();
  document.documentElement.lang = selected === 'es' ? 'es-CO' : 'en';
  translateMarkup(document, selected);

  document.querySelectorAll<HTMLSelectElement>('select[data-language-preference]').forEach((select) => {
    select.value = selected;
    select.addEventListener('change', () => {
      try {
        localStorage.setItem(preferenceKey, select.value === 'en' ? 'en' : 'es');
      } catch {
        select.value = selected;
        return;
      }
      window.location.reload();
    });
  });
}
