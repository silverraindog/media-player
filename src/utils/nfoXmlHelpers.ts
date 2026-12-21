import { MediaMetadata } from '../types';

export interface XmlSyntaxError {
  line?: number;
  column?: number;
  message: string;
  rawText?: string;
}

export interface RequiredTagWarning {
  tag: string;
  label: string;
  description: string;
  severity: 'required' | 'recommended';
  exampleSnippet: string;
}

export interface NfoXmlValidationResult {
  isValid: boolean;
  errors: XmlSyntaxError[];
  missingTags: RequiredTagWarning[];
}

const VALID_NFO_ROOT_TAGS = new Set(['movie', 'tvshow', 'episodedetails', 'album', 'musicvideo']);

function findUnescapedAmpersands(xml: string): XmlSyntaxError[] {
  const errors: XmlSyntaxError[] = [];
  const lines = xml.split('\n');
  lines.forEach((line, idx) => {
    const matches = line.match(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g);
    if (matches) {
      errors.push({
        line: idx + 1,
        message: `Unescaped '&' found. In XML, replace '&' with '&amp;'`,
        rawText: line.trim(),
      });
    }
  });
  return errors;
}

function validateStructureWithTagStack(xml: string): {
  rootTag: string | null;
  errors: XmlSyntaxError[];
  extractTagText: (tagName: string) => string | null;
} {
  const stripped = xml
    .replace(/<\?xml[\s\S]*?\?>/gi, (m) => '\n'.repeat((m.match(/\n/g) || []).length))
    .replace(/<!--[\s\S]*?-->/g, (m) => '\n'.repeat((m.match(/\n/g) || []).length))
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, (m) => '\n'.repeat((m.match(/\n/g) || []).length));

  const errors: XmlSyntaxError[] = [];
  const stack: Array<{ tag: string; line: number }> = [];
  let rootTag: string | null = null;

  const tagRegex = /<\/?([a-zA-Z_][\w:.-]*)(?:\s+[^<>]*?)?\s*\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(stripped)) !== null) {
    const full = match[0];
    const tagName = match[1];
    const lineNum = stripped.slice(0, match.index).split('\n').length;

    if (full.startsWith('</')) {
      const top = stack.pop();
      if (!top) {
        errors.push({ line: lineNum, message: `Unexpected closing tag </${tagName}>` });
      } else if (top.tag !== tagName) {
        errors.push({
          line: lineNum,
          message: `Mismatched closing tag </${tagName}> (expected </${top.tag}> opened on line ${top.line})`,
        });
      }
    } else if (!full.endsWith('/>')) {
      if (!rootTag && stack.length === 0) {
        rootTag = tagName;
      }
      stack.push({ tag: tagName, line: lineNum });
    } else if (!rootTag && stack.length === 0) {
      rootTag = tagName;
    }
  }

  for (const unclosed of stack) {
    errors.push({
      line: unclosed.line,
      message: `Unclosed XML tag <${unclosed.tag}>`,
    });
  }

  if (!rootTag) {
    errors.push({ message: 'No root XML element found' });
  }

  const extractTagText = (tagName: string): string | null => {
    const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
    const found = stripped.match(regex);
    if (!found) return null;
    const text = found[1].trim();
    return text || null;
  };

  return { rootTag, errors, extractTagText };
}

function buildRequiredTagWarnings(
  rootTag: string,
  getTagValue: (tagName: string) => string | null,
  media?: Partial<MediaMetadata>
): RequiredTagWarning[] {
  const warnings: RequiredTagWarning[] = [];
  const normalizedRoot = rootTag.toLowerCase();

  if (!getTagValue('plot')) {
    warnings.push({
      tag: 'plot',
      label: '<plot>',
      description: 'Required by Kodi & Jellyfin scrapers to display the storyline synopsis and plot overview.',
      severity: 'required',
      exampleSnippet: `<plot>${media?.overview || 'A compelling storyline overview goes here.'}</plot>`,
    });
  }

  if (!getTagValue('rating')) {
    warnings.push({
      tag: 'rating',
      label: '<rating>',
      description: 'Required by Kodi & Jellyfin to calculate and render star ratings and community score badges.',
      severity: 'required',
      exampleSnippet: `<rating>${typeof media?.rating === 'number' ? media.rating.toFixed(1) : '8.5'}</rating>`,
    });
  }

  if (!getTagValue('title')) {
    warnings.push({
      tag: 'title',
      label: '<title>',
      description: 'Required tag to identify and index the primary media title.',
      severity: 'required',
      exampleSnippet: `<title>${media?.title || 'Title'}</title>`,
    });
  }

  if (['movie', 'tvshow'].includes(normalizedRoot) && !getTagValue('year') && !getTagValue('premiered')) {
    warnings.push({
      tag: 'year',
      label: '<year>',
      description: 'Recommended by Kodi & Jellyfin for timeline ordering, release year filters, and folder sorting.',
      severity: 'recommended',
      exampleSnippet: `<year>${media?.year || new Date().getFullYear()}</year>`,
    });
  }

  if (['movie', 'tvshow'].includes(normalizedRoot) && !getTagValue('genre')) {
    const firstGenre = media?.genres && media.genres[0] ? media.genres[0] : 'Drama';
    warnings.push({
      tag: 'genre',
      label: '<genre>',
      description: 'Recommended by Kodi & Jellyfin for genre browsing and category indexation.',
      severity: 'recommended',
      exampleSnippet: `<genre>${firstGenre}</genre>`,
    });
  }

  return warnings;
}

export function validateNfoXmlContent(
  xml: string,
  media?: Partial<MediaMetadata>
): NfoXmlValidationResult {
  if (!xml.trim()) {
    return {
      isValid: false,
      errors: [{ message: 'XML document is empty' }],
      missingTags: [],
    };
  }

  const errors: XmlSyntaxError[] = [...findUnescapedAmpersands(xml)];
  let missingTags: RequiredTagWarning[] = [];

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'text/xml');
      const parserError = doc.querySelector('parsererror');
      if (parserError) {
        const errorText = parserError.textContent || 'Syntax error in XML markup';
        const lineMatch = errorText.match(/line\s*(\d+)/i);
        const colMatch = errorText.match(/column\s*(\d+)/i);
        errors.push({
          line: lineMatch ? parseInt(lineMatch[1], 10) : undefined,
          column: colMatch ? parseInt(colMatch[1], 10) : undefined,
          message: errorText.split('\n')[0] || errorText,
        });
      }

      const rootElement = doc.documentElement;
      if (rootElement && !VALID_NFO_ROOT_TAGS.has(rootElement.tagName.toLowerCase())) {
        errors.push({
          message: `Unrecognized root tag <${rootElement.tagName}>. Recommended: <movie>, <tvshow>, <episodedetails>, or <album>`,
        });
      }

      if (rootElement && !parserError) {
        missingTags = buildRequiredTagWarnings(
          rootElement.tagName,
          (tagName) => {
            const el = doc.querySelector(tagName);
            return el && el.textContent ? el.textContent.trim() : null;
          },
          media
        );
      }
    } catch (err: any) {
      errors.push({ message: err?.message || 'XML Parsing exception' });
      missingTags = [];
    }
  } else {
    const stackCheck = validateStructureWithTagStack(xml);
    errors.push(...stackCheck.errors);
    if (stackCheck.rootTag && !VALID_NFO_ROOT_TAGS.has(stackCheck.rootTag.toLowerCase())) {
      errors.push({
        message: `Unrecognized root tag <${stackCheck.rootTag}>. Recommended: <movie>, <tvshow>, <episodedetails>, or <album>`,
      });
    }
    if (stackCheck.rootTag && stackCheck.errors.length === 0) {
      missingTags = buildRequiredTagWarnings(stackCheck.rootTag, stackCheck.extractTagText, media);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    missingTags,
  };
}

export function insertMissingTagIntoXml(xml: string, warning: RequiredTagWarning): string {
  const closingRegex = /(<\/(movie|tvshow|episodedetails|album|musicvideo)>)/i;
  const match = xml.match(closingRegex);
  if (match && match.index !== undefined) {
    const tagToInsert = `  ${warning.exampleSnippet}\n`;
    return xml.slice(0, match.index) + tagToInsert + xml.slice(match.index);
  }
  return xml + `\n  ${warning.exampleSnippet}`;
}

export function insertAllMissingTagsIntoXml(
  xml: string,
  warnings: RequiredTagWarning[]
): string {
  if (warnings.length === 0) return xml;
  const closingRegex = /(<\/(movie|tvshow|episodedetails|album|musicvideo)>)/i;
  const match = xml.match(closingRegex);
  const tagsStr = warnings.map((t) => `  ${t.exampleSnippet}`).join('\n') + '\n';
  if (match && match.index !== undefined) {
    return xml.slice(0, match.index) + tagsStr + xml.slice(match.index);
  }
  return xml + '\n' + tagsStr;
}

export function autoFixNfoXmlSyntax(xml: string): string {
  let fixed = xml.replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
  if (!fixed.trim().startsWith('<?xml')) {
    fixed = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n` + fixed;
  }
  return fixed;
}
