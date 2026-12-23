/**
 * Landing pages for the Fix JSON and JSON to Code Literal tools. Several pages
 * share one tool id; each preselects a dialect or output target. The example
 * output on each page is computed from `exampleInput` at build time.
 */
import type { ToolSeoData } from './seo-data';

const PRIVACY_FAQ = {
  q: 'Is my data uploaded anywhere?',
  a: 'No. Parsing and conversion run entirely in your browser with a hand-written parser. Nothing you paste is sent to a server or logged.',
};

export const JSONISH_SEO_DATA: ToolSeoData[] = [
  {
    id: 'fix-json',
    slug: 'fix-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-23',
    heading: 'Fix JSON — Convert JSON-like Text to Valid JSON Online',
    primaryKeyword: 'fix json online',
    metaDescription:
      'Turn almost-JSON into valid JSON: Python dicts, JS objects, JSON5, Java toString, Go structs, Ruby hashes, PHP arrays and MongoDB output. Free, in-browser.',
    intro:
      'Fix JSON reads the object dumps you copy from logs, debuggers and consoles and rewrites them as strict RFC 8259 JSON. ' +
      'It detects the dialect for you (Python repr, JSON5, JSONC, Java, Go, Ruby, PHP, MongoDB shell, stringified JSON or NDJSON) and shows how sure it is. ' +
      'Errors point at the exact line and column, and ambiguous values are flagged as warnings instead of being silently guessed.',
    useCases: [
      'Turning a logged Python dict or Java object into JSON for jq, Postman or a test fixture',
      'Cleaning up JSON5 / JSONC config files with comments and trailing commas',
      'Converting MongoDB shell documents with ObjectId and ISODate to plain or Extended JSON',
      'Unwrapping double-encoded JSON strings copied from log lines',
      'Merging NDJSON / JSON Lines output into a single JSON array',
    ],
    faqs: [
      {
        q: 'Which formats can it convert?',
        a: 'Strict JSON, JSON5 and JavaScript object literals, JSONC, Python repr (including Decimal, datetime, tuples, sets and bytes), Java Map.toString(), Lombok / Kotlin / record toString(), Go %v and %+v, Ruby hash inspect, PHP var_export and print_r, MongoDB shell output, stringified JSON and NDJSON.',
      },
      {
        q: 'What happens to big integers?',
        a: 'Numbers are kept as their original digits, so IDs such as 12345678901234567890 are not rounded the way JSON.parse would round them.',
      },
      {
        q: 'Why do I see warnings?',
        a: 'Formats such as Java Map.toString() and Go %v do not quote strings, so a value like "hello, world" cannot be told apart from two fields. The converter keeps going, picks the most likely reading and tells you where it had to guess.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['json-formatter', 'json-to-code', 'json-unescape', 'json-to-yaml'],
    keywords: ['fix json', 'repair json', 'convert to json', 'invalid json fixer', 'relaxed json to json', 'json-like to json'],
    exampleInput: "{\n  // copied from a debugger\n  id: 42,\n  name: 'Ada',\n  tags: ['admin', 'ops',],\n  score: NaN,\n}",
    limitations: [
      'Only data is converted. Object identities such as <__main__.User object at 0x7f…> or Java’s [I@1b6d3586 carry no values and are kept as strings with a warning.',
      'Duplicate keys keep the last value, as JSON.parse does, and are reported as warnings.',
      'Comments are dropped; strict JSON has nowhere to put them.',
    ],
    examples: [
      { label: 'JS object with comments', input: "{\n  // copied from a debugger\n  id: 42,\n  name: 'Ada',\n  tags: ['admin', 'ops',],\n  score: NaN,\n}" },
      { label: 'Python dict', input: "{'id': 42, 'active': True, 'manager': None, 'tags': ('admin', 'ops')}" },
      { label: 'MongoDB shell', input: '{ _id: ObjectId("5f1d7f0e2c3b4a0012345678"), createdAt: ISODate("2024-01-02T03:04:05Z"), count: NumberLong(42) }' },
      { label: 'Stringified JSON', input: '"{\\"user\\":{\\"id\\":42,\\"name\\":\\"Ada\\"}}"' },
    ],
    troubleshooting: [
      {
        problem: 'The whole input came back as one JSON string',
        fix: 'Text before the opening { or [ — a log prefix such as INFO payload= — makes the input look like a plain value. Delete everything before the first brace and convert again.',
      },
      {
        problem: '“Unexpected end of input: "[" opened here is never closed”',
        fix: 'The dump was cut off, which log shippers and terminals do to long lines. The message names where the unclosed bracket starts; copy the full value from the source instead of the truncated log line.',
      },
      {
        problem: 'Warnings about ambiguous values',
        fix: 'Formats that do not quote strings (Java toString, Go %v) cannot always tell a comma inside a value from a field separator. Check each flagged position; the converter keeps going and never drops data silently.',
      },
    ],
  },
  {
    id: 'fix-json',
    slug: 'python-dict-to-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-23',
    heading: 'Python Dict to JSON — Convert Python repr Output Online',
    primaryKeyword: 'python dict to json',
    metaDescription:
      "Convert a printed Python dict to JSON: True/False/None, single quotes, tuples, sets, Decimal and datetime are all handled. Free and runs in your browser.",
    intro:
      "Python's print() and repr() show dicts with single quotes, True, False and None, which JSON parsers reject. " +
      'Paste the output here to get valid JSON: tuples and sets become arrays, Decimal("1.2") becomes "1.2", datetime values become ISO-8601 strings, and b\'...\' bytes become text with a warning. ' +
      'Everything is parsed with a real tokenizer, never eval.',
    useCases: [
      'Converting dicts printed by Django, Flask or FastAPI logs into JSON',
      'Turning pytest assertion diffs into JSON fixtures',
      'Reading boto3 / AWS SDK responses printed with print()',
    ],
    faqs: [
      {
        q: 'Why not just replace single quotes with double quotes?',
        a: "Because values like \"it's\" contain quotes, and True, None, tuples, Decimal and datetime also need rewriting. A tokenizer handles all of those correctly; a search-and-replace breaks on the first apostrophe.",
      },
      {
        q: 'How are datetime and Decimal values converted?',
        a: 'By default datetime.datetime(2024, 1, 2, 3, 4) becomes "2024-01-02T03:04:00" and Decimal(\'1.2\') becomes "1.2". Switch Wrappers to Extended JSON to get {"$date": ...} and {"$numberDecimal": ...} instead.',
      },
      {
        q: 'What about NaN and inf?',
        a: 'JSON has no NaN or Infinity, so they become null by default. You can choose to keep them as the strings "NaN" and "Infinity".',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['json-to-code', 'json-formatter', 'fix-json'],
    keywords: ['python dict to json', 'python repr to json', 'convert python dict to json online', 'single quote json to json', 'python print to json'],
    preset: { dialect: 'python' },
    exampleInput:
      "{'id': 42, 'name': 'Ada', 'active': True, 'manager': None, 'score': Decimal('9.5'), 'tags': ('admin', 'ops'), 'joined': datetime.datetime(2024, 1, 2, 3, 4)}",
    limitations: [
      'Instances of your own classes, such as User(name=\'a\'), are kept as strings with a warning: their repr is not guaranteed to show the real fields.',
      'Non-string keys (1, (1, 2)) are turned into strings, because JSON object keys must be strings.',
      'This reads repr() / print() output. Pickle files and other binary formats are not supported.',
    ],
    examples: [
      { label: 'Dict with Decimal & datetime', input: "{'id': 42, 'name': 'Ada', 'active': True, 'manager': None, 'score': Decimal('9.5'), 'tags': ('admin', 'ops'), 'joined': datetime.datetime(2024, 1, 2, 3, 4)}" },
      { label: 'boto3 response', input: "{'ResponseMetadata': {'RequestId': 'abc-123', 'HTTPStatusCode': 200, 'RetryAttempts': 0}, 'Buckets': [{'Name': 'logs', 'CreationDate': datetime.datetime(2024, 5, 1, 8, 30, tzinfo=tzutc())}]}" },
      { label: 'Sets, bytes and NaN', input: "{'ids': {1, 2, 3}, 'pair': (1, 'a'), 'raw': b'abc', 'ratio': float('nan')}" },
    ],
    troubleshooting: [
      {
        problem: 'datetime lost its timezone',
        fix: 'Offsets are kept when the repr includes them: tzinfo=tzutc() and datetime.timezone.utc become Z. A naive datetime has no offset in Python either, so none is added.',
      },
      {
        problem: '<__main__.User object at 0x7f…> in the output',
        fix: 'That is Python’s default repr for a class without __repr__ — the data was never printed. Print obj.__dict__ or dataclasses.asdict(obj) instead and paste that.',
      },
      {
        problem: 'NaN became null',
        fix: 'JSON has no NaN or Infinity. Choose "string" under NaN / Infinity / undefined to keep them as "NaN" and "Infinity".',
      },
    ],
  },
  {
    id: 'fix-json',
    slug: 'java-tostring-to-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-23',
    heading: 'Java toString to JSON — Convert Map, Lombok and Kotlin Output',
    primaryKeyword: 'java tostring to json',
    metaDescription:
      'Convert Java Map.toString(), Lombok @ToString, Kotlin data class and record output to JSON. Types are inferred and ambiguous values are flagged. Free.',
    intro:
      'Java toString() output such as {name=Bob, age=3} or User(name=Bob, address=Address(city=HZ)) is readable but not parseable. ' +
      'This converter rebuilds the structure, turns numbers, booleans and null into real JSON types (switch off Infer types to keep everything as strings), and handles Lombok, IntelliJ-style User{name=\'Bob\'}, Kotlin data classes and Java records. ' +
      'When a value contains ", " or "=" and could be read two ways, you get a warning with its position.',
    useCases: [
      'Turning objects logged by SLF4J or Log4j into JSON',
      'Converting Spring debug output or IntelliJ variable views into test data',
      'Reading Kotlin data class and Java record toString() output',
    ],
    faqs: [
      {
        q: 'Why are some values flagged as ambiguous?',
        a: 'Map.toString() does not quote strings, so {msg=hello, world, n=1} could mean msg is "hello, world" or that "world" is a broken key. The converter keeps "hello, world" together because "world" is not followed by "=", and warns you so you can check.',
      },
      {
        q: 'What does Infer types do?',
        a: 'With it on, 3 becomes the number 3, true and false become booleans and null becomes null. With it off, every unquoted value stays a string, which is safer for IDs like 007.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['fix-json', 'json-to-code', 'json-formatter'],
    keywords: ['java tostring to json', 'java map tostring to json', 'lombok tostring to json', 'kotlin data class to json', 'java object string to json'],
    preset: { dialect: 'java-tostring' },
    exampleInput: 'User(id=42, name=Ada Lovelace, address=Address(city=Hangzhou, zip=310000), roles=[ADMIN, OPS], manager=null)',
    limitations: [
      'Java arrays print as type@hash (for example [I@1b6d3586) unless the code uses Arrays.toString(); the values were never in the output, so they cannot be recovered.',
      'Unquoted strings that contain ", " or "=" can be read two ways. They are kept as one value and flagged, but check those positions by hand.',
      'Every value is either inferred (numbers, booleans, null) or left as a string; Java types such as LocalDate or BigDecimal are not reconstructed.',
    ],
    examples: [
      { label: 'Lombok @ToString', input: 'User(id=42, name=Ada Lovelace, address=Address(city=Hangzhou, zip=310000), roles=[ADMIN, OPS], manager=null)' },
      { label: 'Map.toString()', input: '{name=Bob, age=3, tags=[a, b], note=hello, world}' },
      { label: 'IntelliJ-style toString', input: "User{id=42, name='Ada', active=true}" },
      { label: 'Kotlin data class', input: 'Order(id=7, items=[Item(sku=A-1, qty=2)], paid=false)' },
    ],
    troubleshooting: [
      {
        problem: 'The whole input came back as one JSON string',
        fix: 'Text before the opening { or [ — a log prefix such as INFO payload= — makes the input look like a plain value. Delete everything before the first brace and convert again.',
      },
      {
        problem: '“Unexpected end of input: "[" opened here is never closed”',
        fix: 'The dump was cut off, which log shippers and terminals do to long lines. The message names where the unclosed bracket starts; copy the full value from the source instead of the truncated log line.',
      },
      {
        problem: 'IDs such as 007 turned into 7',
        fix: 'Infer types turns unquoted digits into numbers. Switch it off to keep every unquoted value as a string.',
      },
      {
        problem: 'Warnings about ambiguous values',
        fix: 'Formats that do not quote strings (Java toString, Go %v) cannot always tell a comma inside a value from a field separator. Check each flagged position; the converter keeps going and never drops data silently.',
      },
    ],
  },
  {
    id: 'fix-json',
    slug: 'json5-to-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
    heading: 'JSON5 to JSON — Convert JSON5, JSONC and JS Objects Online',
    primaryKeyword: 'json5 to json',
    metaDescription:
      'Convert JSON5, JSONC and JavaScript object literals to strict JSON: comments, unquoted keys, single quotes, trailing commas, hex and Infinity handled.',
    intro:
      'JSON5 and JSONC (the format of tsconfig.json and VS Code settings) allow comments, trailing commas, unquoted keys and single-quoted strings. ' +
      'This tool strips the comments and rewrites everything else as standard JSON that any parser accepts. ' +
      'Hex numbers become decimal, NaN / Infinity / undefined become null (or strings, if you prefer), and BigInt literals keep all their digits.',
    useCases: [
      'Converting tsconfig.json, .eslintrc or VS Code settings to strict JSON',
      'Turning a JavaScript object copied from source code or DevTools into JSON',
      'Preparing JSON5 config files for tools that only read JSON',
    ],
    faqs: [
      {
        q: 'Are comments kept?',
        a: 'No. Strict JSON has no comment syntax, so // and /* */ comments are removed. Everything else is kept in its original order.',
      },
      {
        q: 'Can it read a JavaScript object with unquoted keys?',
        a: 'Yes. {name: \'Bob\', list: [1, 2,]} becomes {"name": "Bob", "list": [1, 2]}. Values must be literals: variables and function calls cannot be evaluated.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['fix-json', 'json-formatter', 'json-to-yaml'],
    keywords: ['json5 to json', 'jsonc to json', 'js object to json', 'remove comments from json', 'json with comments to json', 'trailing comma json'],
    preset: { dialect: 'json5' },
    exampleInput: "{\n  // service config\n  name: 'api',\n  port: 0x1F90,\n  hosts: ['a.internal', 'b.internal',],\n  timeout: Infinity,\n}",
  },
  {
    id: 'fix-json',
    slug: 'go-struct-to-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
    heading: 'Go Struct Print to JSON — Convert %v and %+v Output Online',
    primaryKeyword: 'go struct print to json',
    metaDescription:
      'Convert Go fmt %v and %+v output such as {Name:Bob Age:3}, &{...} and map[k:v] to JSON. Nested structs, slices, maps and <nil> are supported. Free.',
    intro:
      'fmt.Printf("%+v") prints structs as {Name:Bob Age:3} and maps as map[age:3 name:Bob], with no quotes and spaces as separators. ' +
      'This tool parses that output back into JSON, including pointers (&{...}), nested structs, slices and <nil>. ' +
      'Values that contain spaces are joined until the next Field: and reported as warnings, so you can spot the guesses.',
    useCases: [
      'Converting structs logged with log.Printf("%+v") into JSON',
      'Reading map[...] output from Go tests and debugging sessions',
      'Turning Go debugger output into fixtures',
    ],
    faqs: [
      {
        q: 'What is the difference between %v and %+v?',
        a: '%+v prints field names ({Name:Bob Age:3}) and converts to a JSON object. Plain %v prints only values ({Bob 3}), so the struct becomes a JSON array and you get a warning suggesting %+v.',
      },
      {
        q: 'Why is a value with spaces flagged?',
        a: 'Go does not quote strings in %v output, so {Name:Bob Smith Age:3} is ambiguous. Words that are not followed by a colon are kept with the previous value, and a warning is shown.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['fix-json', 'json-formatter', 'json-to-code'],
    keywords: ['go struct to json', 'golang %+v to json', 'go fmt print to json', 'go map print to json', 'golang struct string to json'],
    preset: { dialect: 'go' },
    exampleInput: '&{ID:42 Name:Ada Tags:[admin ops] Address:{City:Hangzhou Zip:310000} Manager:<nil>}',
  },
  {
    id: 'fix-json',
    slug: 'php-array-to-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
    heading: 'PHP Array to JSON — Convert var_export and print_r Output',
    primaryKeyword: 'php array to json',
    metaDescription:
      "Convert PHP arrays to JSON: var_export output, array('a' => 1), short ['a' => 1] syntax and print_r dumps. Lists and associative arrays are detected.",
    intro:
      "PHP arrays printed with var_export(), written as array('a' => 1) or ['a' => 1], or dumped with print_r() can all be pasted here. " +
      'Arrays whose keys are 0, 1, 2… in order become JSON arrays; everything else becomes an object. ' +
      'print_r output has no quotes and prints true as 1 and false or null as empty text, so those values are inferred and flagged.',
    useCases: [
      'Converting config arrays from Laravel or Symfony into JSON',
      'Turning print_r() debug output into readable JSON',
      'Moving PHP fixtures into a JavaScript or Python project',
    ],
    faqs: [
      {
        q: 'Does it support print_r output?',
        a: 'Yes. Array ( [a] => 1 ) blocks, nested arrays and stdClass Object dumps are supported. Because print_r loses type information, empty values become "" and a warning explains why.',
      },
      {
        q: 'How are single-quoted strings handled?',
        a: "With PHP's own rules: only \\\\ and \\' are escapes inside single quotes, so a literal \\n stays as backslash-n instead of becoming a newline.",
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['fix-json', 'json-to-code', 'json-formatter'],
    keywords: ['php array to json', 'var_export to json', 'print_r to json', 'php associative array to json', 'convert php array to json online'],
    preset: { dialect: 'php' },
    exampleInput: "array (\n  'id' => 42,\n  'name' => 'Ada',\n  'roles' => \n  array (\n    0 => 'admin',\n    1 => 'ops',\n  ),\n  'manager' => NULL,\n)",
  },
  {
    id: 'fix-json',
    slug: 'ruby-hash-to-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
    heading: 'Ruby Hash to JSON — Convert Hash#inspect Output Online',
    primaryKeyword: 'ruby hash to json',
    metaDescription:
      'Convert Ruby hashes to JSON: hash rockets, :symbol keys and values, key: value shorthand and nil. Paste inspect or pp output from irb or Rails logs.',
    intro:
      'Ruby prints hashes as {"a" => 1, :b => nil} or, since Ruby 3.4, {"a" => 1, b: nil}. ' +
      'This converter understands hash rockets, symbol keys and values, the key: shorthand, nil and Ruby string escapes, and produces standard JSON. ' +
      'Symbols become plain strings, so :admin turns into "admin".',
    useCases: [
      'Converting params hashes from Rails logs into JSON',
      'Turning irb or pry output into fixtures',
      'Sharing Ruby data with JavaScript or Python services',
    ],
    faqs: [
      {
        q: 'What happens to symbols?',
        a: 'JSON has no symbol type, so :name and name: keys become the string "name", and symbol values such as :admin become "admin".',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['fix-json', 'json-to-code', 'json-formatter'],
    keywords: ['ruby hash to json', 'ruby inspect to json', 'rails params to json', 'hash rocket to json', 'convert ruby hash to json online'],
    preset: { dialect: 'ruby' },
    exampleInput: '{"id" => 42, :name => "Ada", active: true, "roles" => [:admin, :ops], "manager" => nil}',
  },
  {
    id: 'fix-json',
    slug: 'mongodb-shell-to-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
    heading: 'MongoDB Shell to JSON — Convert ObjectId, ISODate and NumberLong',
    primaryKeyword: 'mongodb shell to json',
    metaDescription:
      'Convert mongosh / mongo shell documents to JSON. ObjectId, ISODate, NumberLong, NumberDecimal, Timestamp and BinData become plain values or Extended JSON.',
    intro:
      'Documents printed by mongosh contain helpers such as ObjectId("..."), ISODate("..."), NumberLong(5) and NumberDecimal("1.5") that JSON cannot represent. ' +
      'Choose Plain values to get strings and numbers, or Extended JSON to get MongoDB Extended JSON v2 ({"$oid": ...}, {"$date": ...}, {"$numberLong": ...}) that mongoimport and the drivers read back without losing types.',
    useCases: [
      'Copying documents from mongosh or Compass into API tests',
      'Preparing mongoimport files from shell output',
      'Sharing query results with people who do not use MongoDB',
    ],
    faqs: [
      {
        q: 'Should I choose plain values or Extended JSON?',
        a: 'Plain values are easiest to read and use in other systems. Extended JSON keeps BSON types, which matters if the data goes back into MongoDB.',
      },
      {
        q: 'Are large NumberLong values safe?',
        a: 'Yes. The digits are copied exactly, so values beyond 2^53 are not rounded.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['fix-json', 'json-to-code', 'json-formatter'],
    keywords: ['mongodb shell to json', 'mongosh to json', 'objectid to json', 'isodate to json', 'mongodb extended json converter'],
    preset: { dialect: 'mongo' },
    exampleInput:
      '{\n  _id: ObjectId("65a1f0c2e4b0a1b2c3d4e5f6"),\n  name: "Ada",\n  createdAt: ISODate("2024-01-02T03:04:05Z"),\n  visits: NumberLong(1234567890123),\n  balance: NumberDecimal("19.99")\n}',
  },
  {
    id: 'fix-json',
    slug: 'unescape-stringified-json',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
    heading: 'Unescape Stringified JSON — Decode Nested, Double-Encoded JSON',
    primaryKeyword: 'unescape stringified json',
    metaDescription:
      'Turn a stringified JSON value like "{\\"a\\":1}" back into JSON, including strings nested inside strings. Handles quoted and unquoted escaped JSON.',
    intro:
      'Logs and message queues often carry JSON that was serialized twice: "{\\"event\\":\\"login\\"}". ' +
      'This tool removes every layer of string encoding and, unlike a plain unescape, also expands JSON that is nested inside string fields, so the whole document becomes one readable JSON value. ' +
      'It also accepts escaped JSON without the outer quotes, such as {\\"a\\":1}.',
    useCases: [
      'Reading JSON payloads embedded in CloudWatch, Datadog or ELK log lines',
      'Decoding message bodies from SQS, Kafka or webhooks that were stringified twice',
      'Expanding JSON stored in string columns of a database export',
    ],
    faqs: [
      {
        q: 'How is this different from JSON Unescape?',
        a: 'JSON Unescape turns escape sequences back into text. This tool parses the result as JSON, repeats until no string layer is left, and also expands string fields that contain JSON.',
      },
      {
        q: 'Can I keep nested JSON strings as strings?',
        a: 'Yes. Untick "Unwrap nested JSON strings" to unwrap only the outer layers.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['json-unescape', 'fix-json', 'json-formatter'],
    keywords: ['unescape stringified json', 'double encoded json', 'parse json string inside json', 'json string to json object', 'remove backslashes from json'],
    preset: { dialect: 'stringified' },
    exampleInput: '"{\\"event\\":\\"login\\",\\"user\\":{\\"id\\":42},\\"meta\\":\\"{\\\\\\"ip\\\\\\":\\\\\\"10.0.0.1\\\\\\"}\\"}"',
  },
  {
    id: 'json-to-code',
    slug: 'json-to-code-literal',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-18',
    heading: 'JSON to Code Literal — Python, JavaScript, PHP, Ruby and Java',
    primaryKeyword: 'json to code literal',
    metaDescription:
      'Turn JSON into a Python dict, JavaScript object, PHP array, Ruby hash, Java Map.of / List.of, or a correctly escaped string literal for five languages.',
    intro:
      'Paste JSON and get the same data as source code you can drop into a test, script or config. ' +
      'Each output follows the target language exactly: Python uses True/False/None and is valid ast.literal_eval input, JavaScript keeps identifier keys unquoted, and Java uses Map.of / List.of, switching to Map.ofEntries above 10 entries and to null-safe collections when values are null. ' +
      'The string literal mode escapes minified JSON for Java, C#, Python, Go or JavaScript.',
    useCases: [
      'Embedding an API response as a fixture in unit tests',
      'Pasting JSON into Java or C# code as an escaped string',
      'Converting JSON config into a PHP or Ruby array',
    ],
    faqs: [
      {
        q: 'Why does the Java output sometimes use LinkedHashMap?',
        a: 'Map.of and List.of throw on null. When a map or list holds null, the output switches to new LinkedHashMap<>() {{ put(...); }} or Arrays.asList(...), and a warning says so.',
      },
      {
        q: 'What happens to integers larger than 2^53?',
        a: 'JavaScript output uses BigInt literals (123n), Java uses long or BigInteger, and Python and Ruby keep them as-is because their integers have no size limit.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['fix-json', 'json-escape', 'json-formatter'],
    keywords: ['json to code', 'json to java map', 'json to php array', 'json to ruby hash', 'json to javascript object', 'json to string literal'],
    preset: { target: 'java' },
    exampleInput: '{"id": 42, "name": "Ada", "active": true, "tags": ["admin", "ops"], "createdAt": 1704164645000}',
  },
  {
    id: 'json-to-code',
    slug: 'json-to-python-dict',
    createdAt: '2026-12-18',
    updatedAt: '2026-12-23',
    heading: 'JSON to Python Dict — Convert JSON to a Python Literal Online',
    primaryKeyword: 'json to python dict',
    metaDescription:
      'Convert JSON to a Python dict literal with True, False and None, ready to paste into code or tests. Output is valid ast.literal_eval input. Free, in-browser.',
    intro:
      'Python code cannot use JSON directly: true, false and null are not Python names. ' +
      'This tool rewrites JSON as a Python dict literal with True, False and None, your choice of single or double quotes, and escapes that ast.literal_eval reads back to exactly the same data. ' +
      'Big integers keep every digit, since Python ints have no size limit.',
    useCases: [
      'Pasting an API response into a pytest fixture',
      'Creating Python constants from JSON config',
      'Writing Jupyter notebook test data',
    ],
    faqs: [
      {
        q: 'Why not just use json.loads?',
        a: 'json.loads is right at runtime. A dict literal is better when the data lives in source code, such as a test fixture, because it reads as normal Python and needs no parsing step.',
      },
      {
        q: 'Is the output safe for ast.literal_eval?',
        a: 'Yes. Only dicts, lists, strings, numbers, True, False and None are emitted, which is exactly what ast.literal_eval accepts.',
      },
      PRIVACY_FAQ,
    ],
    relatedToolIds: ['json-to-code', 'fix-json', 'json-formatter'],
    keywords: ['json to python dict', 'json to python', 'convert json to python dictionary online', 'json true false null to python'],
    preset: { target: 'python' },
    exampleInput: '{"id": 42, "name": "Ada", "active": true, "manager": null, "tags": ["admin", "ops"]}',
    limitations: [
      'NaN and Infinity (accepted in relaxed input) become None, with a warning.',
      'Output is a literal, not a class: if your code expects dataclasses or Pydantic models, construct them from the dict.',
    ],
    examples: [
      { label: 'API response', input: '{"id": 42, "name": "Ada", "active": true, "manager": null, "tags": ["admin", "ops"]}' },
      { label: 'Big integer & Unicode', input: '{"id": 12345678901234567890, "city": "Zürich", "ok": false, "items": [{"sku": "A-1"}]}' },
    ],
    troubleshooting: [
      {
        problem: 'My input is not strict JSON',
        fix: 'Relaxed input — single quotes, trailing commas, comments, JSON5 — is read as well; the badge shows which format was recognised. For anything else, run it through Fix JSON first.',
      },
      {
        problem: 'I need double quotes',
        fix: 'Switch Quotes to "double". Both are valid Python; double quotes avoid escaping apostrophes in text.',
      },
    ],
  },
];
