import {
  DataSet,
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers,
  pattern,
} from "obscenity";

// Hate names that the English word list leaves out. "|" marks a word boundary.
const words = new DataSet<{ originalWord: string }>().addAll(englishDataset);
for (const [word, patterns] of [
  ["hitler", [pattern`hitler`]],
  ["nazi", [pattern`|nazi`]],
  ["kkk", [pattern`|kkk|`]],
  ["heil", [pattern`|heil|`]],
  ["pedo", [pattern`|pedo|`, pattern`pedoph`, pattern`paedo`]],
  ["molest", [pattern`molest`]],
  ["fuck", [pattern`phuck`]],
] as const) {
  words.addPhrase((phrase) => {
    phrase.setMetadata({ originalWord: word });
    for (const p of patterns) phrase.addPattern(p);
    return phrase;
  });
}

// Repeats are undone, so this would otherwise read as something else.
words.addPhrase((phrase) => phrase.setMetadata({ originalWord: "" }).addWhitelistedTerm("shiitake"));

// The recommended steps undo look-alike letters, digits for letters, and repeats.
const matcher = new RegExpMatcher({ ...words.build(), ...englishRecommendedTransformers });
const exact = new RegExpMatcher({ ...words.build() });

/** The name as it will be shown: at most 12 visible characters. */
export function cleanName(raw: string): string {
  const visible = raw.normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim();
  return [...visible].slice(0, 12).join("").trim();
}

export function isOffensive(name: string): boolean {
  const plain = name.normalize("NFKD").replace(/\p{M}/gu, "");
  // Joins letters that are spaced or dotted out ("f.u.c.k"), and leaves whole words apart.
  const joined = plain.replace(/(?<![\p{L}\p{N}])[\p{L}\p{N}@$!](?:[^\p{L}\p{N}@$!]+[\p{L}\p{N}@$!](?![\p{L}\p{N}]))+/gu, (run) =>
    run.replace(/[^\p{L}\p{N}@$!]/gu, ""),
  );
  return [plain, joined].some((text) => matcher.hasMatch(text) || exact.hasMatch(text.toLowerCase()));
}
