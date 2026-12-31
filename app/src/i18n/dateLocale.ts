// Locale date-fns correspondant a la langue choisie dans l'application.
import { fr, enGB, de, es, it } from 'date-fns/locale';

const LOCALES = { fr, en: enGB, de, es, it };

export function dateLocaleFor(lang: string) {
  return LOCALES[lang.slice(0, 2) as keyof typeof LOCALES] ?? enGB;
}
