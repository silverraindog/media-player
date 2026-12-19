const READ_ONLY_ARG_PRAGMAS = new Set([
  'table_info',
  'table_xinfo',
  'index_list',
  'index_info',
  'index_xinfo',
  'foreign_key_list',
  'table_list',
  'integrity_check',
  'quick_check',
  'collation_list',
  'compile_options',
]);

const SQL_WRITE_KEYWORD_RE =
  /\b(INSERT|UPDATE|DELETE|REPLACE|DROP|ALTER|CREATE|ATTACH|DETACH|VACUUM|REINDEX|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|ANALYZE)\b/i;

export function isReadOnlySql(rawSql: string): boolean {
  if (typeof rawSql !== 'string') return false;
  let s = rawSql.trim();
  while (s.length > 0) {
    if (s.startsWith('--')) {
      const nl = s.indexOf('\n');
      s = nl === -1 ? '' : s.slice(nl + 1).trimStart();
    } else if (s.startsWith('/*')) {
      const end = s.indexOf('*/');
      if (end === -1) return false;
      s = s.slice(end + 2).trimStart();
    } else {
      break;
    }
  }
  if (!s) return false;

  // Strip quoted literals/identifiers and comments before checking semicolons & keywords
  let stripped = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      i++;
      let closed = false;
      while (i < s.length) {
        if (s[i] === close) {
          if (close !== ']' && s[i + 1] === close) {
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) return false;
      stripped += ' ';
    } else if (ch === '-' && s[i + 1] === '-') {
      const nl = s.indexOf('\n', i + 2);
      if (nl === -1) break;
      i = nl + 1;
      stripped += ' ';
    } else if (ch === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      if (end === -1) return false;
      i = end + 2;
      stripped += ' ';
    } else {
      stripped += ch;
      i++;
    }
  }

  const normalized = stripped.trim().replace(/;+\s*$/, '').trim();
  if (!normalized || normalized.includes(';')) return false;

  const firstToken = normalized.split(/\s+/)[0]?.toUpperCase();
  if (!firstToken) return false;

  if (firstToken === 'SELECT' || firstToken === 'VALUES' || firstToken === 'WITH' || firstToken === 'EXPLAIN') {
    return !SQL_WRITE_KEYWORD_RE.test(normalized);
  }

  if (firstToken === 'PRAGMA') {
    if (normalized.includes('=')) return false;
    const match = normalized.match(/^PRAGMA\s+(?:[A-Za-z_][A-Za-z0-9_]*\.)?([A-Za-z_][A-Za-z0-9_]*)\s*(\([^()]*\))?$/i);
    if (!match) return false;
    const pragmaName = match[1].toLowerCase();
    const hasArgs = Boolean(match[2]);
    if (hasArgs && !READ_ONLY_ARG_PRAGMAS.has(pragmaName)) return false;
    return true;
  }

  return false;
}
