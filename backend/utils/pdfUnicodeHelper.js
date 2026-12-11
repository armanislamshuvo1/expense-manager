import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const FONTS_DIR = path.resolve(__dirname, '../assets/fonts');

export const FONT_NAMES = {
  LATIN: 'NotoSans',
  LATIN_BOLD: 'NotoSans-Bold',
  BENGALI: 'NotoSansBengali',
  BENGALI_BOLD: 'NotoSansBengali-Bold',
  ARABIC: 'NotoSansArabic',
  ARABIC_BOLD: 'NotoSansArabic-Bold',
  DEVANAGARI: 'NotoSansDevanagari',
  DEVANAGARI_BOLD: 'NotoSansDevanagari-Bold',
  CJK: 'NotoSansSC',
  KOREAN: 'NotoSansKR'
};

const FONT_FILES = {
  [FONT_NAMES.LATIN]: 'NotoSans-Regular.ttf',
  [FONT_NAMES.LATIN_BOLD]: 'NotoSans-Bold.ttf',
  [FONT_NAMES.BENGALI]: 'NotoSansBengali-Regular.ttf',
  [FONT_NAMES.BENGALI_BOLD]: 'NotoSansBengali-Bold.ttf',
  [FONT_NAMES.ARABIC]: 'NotoSansArabic-Regular.ttf',
  [FONT_NAMES.ARABIC_BOLD]: 'NotoSansArabic-Bold.ttf',
  [FONT_NAMES.DEVANAGARI]: 'NotoSansDevanagari-Regular.ttf',
  [FONT_NAMES.DEVANAGARI_BOLD]: 'NotoSansDevanagari-Bold.ttf',
  [FONT_NAMES.CJK]: 'NotoSansSC.ttf',
  [FONT_NAMES.KOREAN]: 'NotoSansKR.ttf'
};

/**
 * Determines the appropriate registered Noto font for a given Unicode code point.
 */
export function getFontForCodePoint(cp, bold = false) {
  // Bengali (including Taka sign U+09F3)
  if (cp >= 0x0980 && cp <= 0x09FF) {
    return bold ? FONT_NAMES.BENGALI_BOLD : FONT_NAMES.BENGALI;
  }
  // Arabic (Standard, Supplement, Extended, Presentation Forms)
  if (
    (cp >= 0x0600 && cp <= 0x06FF) ||
    (cp >= 0x0750 && cp <= 0x077F) ||
    (cp >= 0x08A0 && cp <= 0x08FF) ||
    (cp >= 0xFB50 && cp <= 0xFDFF) ||
    (cp >= 0xFE70 && cp <= 0xFEFF)
  ) {
    return bold ? FONT_NAMES.ARABIC_BOLD : FONT_NAMES.ARABIC;
  }
  // Devanagari
  if ((cp >= 0x0900 && cp <= 0x097F) || (cp >= 0xA8E0 && cp <= 0xA8FF)) {
    return bold ? FONT_NAMES.DEVANAGARI_BOLD : FONT_NAMES.DEVANAGARI;
  }
  // Korean Hangul
  if (
    (cp >= 0xAC00 && cp <= 0xD7AF) ||
    (cp >= 0x1100 && cp <= 0x11FF) ||
    (cp >= 0x3130 && cp <= 0x318F) ||
    (cp >= 0xA960 && cp <= 0xA97F) ||
    (cp >= 0xD7B0 && cp <= 0xD7FF)
  ) {
    return FONT_NAMES.KOREAN;
  }
  // CJK (Simplified/Traditional Chinese, Japanese Kanji/Hiragana/Katakana)
  if (
    (cp >= 0x2E80 && cp <= 0x2EFF) ||
    (cp >= 0x3000 && cp <= 0x303F) ||
    (cp >= 0x3040 && cp <= 0x309F) ||
    (cp >= 0x30A0 && cp <= 0x30FF) ||
    (cp >= 0x3100 && cp <= 0x312F) ||
    (cp >= 0x31F0 && cp <= 0x31FF) ||
    (cp >= 0x3200 && cp <= 0x32FF) ||
    (cp >= 0x3400 && cp <= 0x4DBF) ||
    (cp >= 0x4E00 && cp <= 0x9FFF) ||
    (cp >= 0xF900 && cp <= 0xFAFF) ||
    (cp >= 0xFF00 && cp <= 0xFFEF) ||
    (cp >= 0x20000 && cp <= 0x2FA1F)
  ) {
    return FONT_NAMES.CJK;
  }

  return bold ? FONT_NAMES.LATIN_BOLD : FONT_NAMES.LATIN;
}

/**
 * Neutral characters (ASCII whitespace, digits, basic punctuation, ZWJ/ZWNJ, combining marks)
 * inherit the active run's font so ligatures and numbers inside non-Latin text stay contiguous.
 */
function isNeutralCodePoint(cp) {
  return (
    cp <= 0x0040 ||
    (cp >= 0x005B && cp <= 0x0060) ||
    (cp >= 0x007B && cp <= 0x007F) ||
    cp === 0x200C ||
    cp === 0x200D ||
    (cp >= 0x0300 && cp <= 0x036F)
  );
}

/**
 * Segments a string into contiguous font runs so mixed-script text (e.g. "Food খাবার")
 * renders every character without dropping or garbling glyphs.
 */
export function segmentTextByFont(str, bold = false) {
  if (!str || typeof str !== 'string') return [];

  const defaultFont = bold ? FONT_NAMES.LATIN_BOLD : FONT_NAMES.LATIN;
  const runs = [];
  let currentFont = null;
  let currentText = '';

  for (const ch of str) {
    const cp = ch.codePointAt(0);
    const font = isNeutralCodePoint(cp)
      ? (currentFont || defaultFont)
      : getFontForCodePoint(cp, bold);

    if (font !== currentFont && currentText.length > 0) {
      runs.push({ font: currentFont, text: currentText });
      currentText = '';
    }
    currentFont = font;
    currentText += ch;
  }

  if (currentText.length > 0) {
    runs.push({ font: currentFont, text: currentText });
  }

  return runs;
}

/**
 * Registers all bundled Unicode TrueType fonts on a PDFDocument instance.
 */
export function registerUnicodeFonts(doc) {
  for (const [fontName, fileName] of Object.entries(FONT_FILES)) {
    doc.registerFont(fontName, path.join(FONTS_DIR, fileName));
  }
  doc.font(FONT_NAMES.LATIN);
}

/**
 * Installs Unicode font registration and script-aware text/height wrappers on a PDFDocument
 * so both direct doc.text() calls and pdfkit-table cell rendering support mixed Unicode scripts.
 */
export function initPdfUnicodeSupport(doc) {
  registerUnicodeFonts(doc);

  const origText = doc.text.bind(doc);
  const origHeightOfString = doc.heightOfString.bind(doc);

  doc.text = function unicodeAwareText(text, x, y, options) {
    if (typeof text !== 'string' || text.length === 0) {
      return origText(text, x, y, options);
    }

    let opt = options;
    let px = x;
    let py = y;
    if (typeof x === 'object' && x !== null) {
      opt = x;
      px = undefined;
      py = undefined;
    }
    opt = opt || {};

    const currentFontName = doc._font?.name || FONT_NAMES.LATIN;
    const isBold = currentFontName.includes('Bold');
    const runs = segmentTextByFont(text, isBold);

    if (runs.length <= 1) {
      if (runs.length === 1 && runs[0].font !== currentFontName) {
        doc.font(runs[0].font);
      }
      const res = px !== undefined ? origText(text, px, py, opt) : origText(text, opt);
      if (currentFontName !== doc._font?.name) {
        doc.font(currentFontName);
      }
      return res;
    }

    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      const isFirst = i === 0;
      const isLast = i === runs.length - 1;
      doc.font(run.font);
      const runOpt = {
        ...opt,
        continued: isLast ? Boolean(opt.continued) : true
      };
      if (isFirst && px !== undefined) {
        origText(run.text, px, py, runOpt);
      } else {
        origText(run.text, runOpt);
      }
    }

    doc.font(currentFontName);
    return doc;
  };

  doc.heightOfString = function unicodeAwareHeightOfString(text, options) {
    if (typeof text !== 'string' || text.length === 0) {
      return origHeightOfString(text, options);
    }

    const currentFontName = doc._font?.name || FONT_NAMES.LATIN;
    const isBold = currentFontName.includes('Bold');
    const runs = segmentTextByFont(text, isBold);

    const nonLatinRun = runs.find(
      r => r.font !== FONT_NAMES.LATIN && r.font !== FONT_NAMES.LATIN_BOLD
    );
    if (!nonLatinRun) {
      return origHeightOfString(text, options);
    }

    doc.font(nonLatinRun.font);
    const height = origHeightOfString(text, options);
    doc.font(currentFontName);
    return height;
  };

  return doc;
}
