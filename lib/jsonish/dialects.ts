export type Dialect =
  | 'json'
  | 'jsonc'
  | 'json5'
  | 'python'
  | 'java-map'
  | 'java-tostring'
  | 'go'
  | 'ruby'
  | 'php'
  | 'mongo'
  | 'stringified'
  | 'ndjson';

export const DIALECTS: { id: Dialect; label: string; example: string }[] = [
  { id: 'json', label: 'Strict JSON', example: '{"name": "Bob"}' },
  { id: 'json5', label: 'JSON5 / JS object', example: "{name: 'Bob', list: [1, 2,]}" },
  { id: 'jsonc', label: 'JSONC (comments)', example: '{"a": 1 // note\n}' },
  { id: 'python', label: 'Python repr', example: "{'a': True, 'b': None}" },
  { id: 'java-map', label: 'Java Map.toString()', example: '{name=Bob, age=3}' },
  { id: 'java-tostring', label: 'Java / Lombok / Kotlin toString()', example: 'User(name=Bob, age=3)' },
  { id: 'go', label: 'Go %v / %+v', example: '{Name:Bob Age:3}' },
  { id: 'ruby', label: 'Ruby hash', example: '{"a" => 1, :b => nil}' },
  { id: 'php', label: 'PHP var_export / print_r', example: "['a' => 1]" },
  { id: 'mongo', label: 'MongoDB shell', example: '{_id: ObjectId("…")}' },
  { id: 'stringified', label: 'Stringified JSON', example: '"{\\"a\\":1}"' },
  { id: 'ndjson', label: 'NDJSON / JSON Lines', example: '{"a":1}\n{"a":2}' },
];

export const DIALECT_LABELS: Record<Dialect, string> = Object.fromEntries(
  DIALECTS.map((d) => [d.id, d.label]),
) as Record<Dialect, string>;

export function isDialect(value: unknown): value is Dialect {
  return typeof value === 'string' && value in DIALECT_LABELS;
}

/** Dialects whose values are unquoted, so types must be guessed. */
export const LOSSY_DIALECTS = new Set<Dialect>(['java-map', 'java-tostring', 'go', 'php']);
