// Shared NSE index-name key: lower case, the word "index" dropped,
// & -> and, punctuation and spaces removed ("NIFTY Healthcare Index" -> "niftyhealthcare").
export function normIndexName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\bindex\b/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}
