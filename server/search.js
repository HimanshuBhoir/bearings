const words = (text) =>
  String(text ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1);

const count = (term, list) => list.filter((word) => word === term || (term.length > 2 && word.startsWith(term))).length;

// ranks cards and notes: a rare term counts more, and the id and the purpose count more than the body
export function search(kb, query, limit = 5) {
  const docs = [
    ...kb.repos.map((item) => ({ item, folder: 'repos', fields: [[item.id, 3], [item.meta.purpose, 2], [item.body, 1]] })),
    ...kb.notes.map((item) => ({ item, folder: 'notes', fields: [[`${item.id} ${item.meta.title}`, 3], [item.body, 1]] })),
  ].map((doc) => ({ ...doc, score: 0, fields: doc.fields.map(([text, weight]) => [words(text), weight]) }));

  for (const term of new Set(words(query))) {
    const weights = docs.map((doc) =>
      doc.fields.reduce((sum, [list, weight]) => {
        const n = count(term, list);
        return sum + (weight * n) / (n + 1);
      }, 0),
    );
    const rarity = Math.log(1 + docs.length / (weights.filter(Boolean).length || 1));
    docs.forEach((doc, i) => {
      doc.score += weights[i] * rarity;
    });
  }
  return docs
    .filter((doc) => doc.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item, folder }) => ({ item, folder }));
}
