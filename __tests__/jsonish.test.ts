// Tests for the JSON-ish parser, emitters and the Fix JSON / JSON to Code tools.
import { execFileSync } from 'child_process';
import * as vm from 'vm';
import {
  convert,
  emit,
  jsonToCode,
  printJson,
  type ConvertOptions,
  type ConvertSuccess,
  type Dialect,
  type EmitTarget,
} from '../lib/jsonish';
import '../lib/tools/formatting';
import '../lib/tools/conversion';
import { executeTool, getToolById, runDetection } from '../lib/tools/registry';

function ok(input: string, options: ConvertOptions = {}): ConvertSuccess {
  const r = convert(input, options);
  if (!r.ok) throw new Error(`Expected success for ${JSON.stringify(input)}, got: ${r.error}`);
  return r;
}

/** Minified output, for compact assertions. */
function min(input: string, options: ConvertOptions = {}): string {
  return ok(input, { ...options, indent: 0 }).output;
}

function fail(input: string, options: ConvertOptions = {}) {
  const r = convert(input, options);
  if (r.ok) throw new Error(`Expected failure for ${JSON.stringify(input)}, got: ${r.output}`);
  return r;
}


/** 6 levels deep in each dialect's syntax. */
const DEEP = {
  json: '{"a":{"b":{"c":{"d":{"e":{"f":[1]}}}}}}',
  expected: '{"a":{"b":{"c":{"d":{"e":{"f":[1]}}}}}}',
};

// ── Strict JSON ─────────────────────────────────────────────────────────────

describe('strict JSON', () => {
  test('passes valid JSON through and names it', () => {
    const r = ok('{"a": [1, 2.5, -3e2, true, false, null, "x"]}');
    expect(r.dialect).toBe('json');
    expect(JSON.parse(r.output)).toEqual({ a: [1, 2.5, -300, true, false, null, 'x'] });
  });

  test('handles 6 levels of nesting and empty containers', () => {
    expect(min(DEEP.json)).toBe(DEEP.expected);
    expect(min('{"o": {}, "a": [], "n": [[], [{}]]}')).toBe('{"o":{},"a":[],"n":[[],[{}]]}');
  });

  test('keeps unicode and escapes', () => {
    expect(min('{"s": "caf\\u00e9 \\ud83d\\ude00 \\"q\\" \\\\ \\n \\t \\/", "k": "日本"}')).toBe(
      '{"s":"café 😀 \\"q\\" \\\\ \\n \\t /","k":"日本"}',
    );
  });

  test('keeps big integers and number text exactly', () => {
    expect(min('{"id": 12345678901234567890123, "f": 1.50, "e": 1E+400, "z": -0}')).toBe(
      '{"id":12345678901234567890123,"f":1.50,"e":1E+400,"z":-0}',
    );
  });

  test('applies indent settings', () => {
    expect(ok('{"a":[1]}', { indent: 4 }).output).toBe('{\n    "a": [\n        1\n    ]\n}');
    expect(ok('{"a":[1]}', { indent: '\t' }).output).toBe('{\n\t"a": [\n\t\t1\n\t]\n}');
  });

  test('reports line and column for malformed JSON', () => {
    const r = fail('{"a": 1,\n  "b": [1 2]}');
    expect([r.line, r.column]).toEqual([2, 11]);
    expect(r.error).toMatch(/^Line 2, column 11: Expected "," or "\]"/);

    const unterminated = fail('{\n  "a": "abc\n}', { dialect: 'json' });
    expect(unterminated.line).toBe(2);
    expect(unterminated.error).toMatch(/Unescaped newline/);

    const open = fail('[1, 2');
    expect([open.line, open.column]).toEqual([1, 1]);
    expect(open.error).toMatch(/never closed/);
  });

  test('rejects JSON5 syntax when strict JSON is forced', () => {
    expect(fail("{'a': 1}", { dialect: 'json' }).error).toMatch(/Line 1, column 2/);
    expect(fail('[1,]', { dialect: 'json' }).error).toMatch(/Trailing commas/);
    expect(fail('[01]', { dialect: 'json' }).error).toMatch(/Invalid number/);
  });

  test('returns an error for empty input', () => {
    expect(convert('   ').ok).toBe(false);
  });
});

// ── JSONC and JSON5 ─────────────────────────────────────────────────────────

describe('JSONC', () => {
  test('strips comments and trailing commas', () => {
    const r = ok('{\n  // line comment\n  "a": 1, /* block */\n  "b": [1, 2,],\n}');
    expect(r.dialect).toBe('jsonc');
    expect(min('{"a": 1, /* x */ "b": [1, 2,],}')).toBe('{"a":1,"b":[1,2]}');
  });

  test('reports an unterminated block comment', () => {
    const r = fail('{"a": 1 /* oops\n}', { dialect: 'jsonc' });
    expect(r.error).toMatch(/Line 1, column 9: Unterminated \/\* comment/);
  });
});

describe('JSON5 / JS object literal', () => {
  test('converts the spec example', () => {
    const r = ok("{name: 'Bob', list: [1, 2,], n: NaN, u: undefined}", { indent: 0 });
    expect(r.dialect).toBe('json5');
    expect(r.output).toBe('{"name":"Bob","list":[1,2],"n":null,"u":null}');
    expect(r.warnings.map((w) => w.message)).toEqual([
      'NaN has no JSON equivalent and became null',
      'undefined has no JSON equivalent and became null',
    ]);
  });

  test('maps NaN / Infinity / undefined to strings when asked', () => {
    expect(min('{a: NaN, b: -Infinity, c: +Infinity, d: undefined}', { nonFinite: 'string' })).toBe(
      '{"a":"NaN","b":"-Infinity","c":"Infinity","d":"undefined"}',
    );
  });

  test('normalizes JSON5 numbers', () => {
    expect(min('{a: 0x1F, b: .5, c: +3, d: 5., e: 123n, f: 1_000}')).toBe('{"a":31,"b":0.5,"c":3,"d":5,"e":123,"f":1000}');
  });

  test('handles escapes, line continuations, unicode keys and computed keys', () => {
    expect(min("{'it\\'s': 'a\\\nb', ключ: '\\x41\\u{1F600}', ['__proto__']: 1}")).toBe(
      '{"it\'s":"ab","ключ":"A😀","__proto__":1}',
    );
  });

  test('nests 6 levels with empty containers and trailing commas', () => {
    expect(min("{a: {b: {c: {d: {e: {f: [1,],},},},},}, o: {}, l: [],}")).toBe('{"a":{"b":{"c":{"d":{"e":{"f":[1]}}}}},"o":{},"l":[]}');
  });

  test('reports a bare identifier value with its position', () => {
    const r = fail('{\n  name: Bob\n}', { dialect: 'json5' });
    expect(r.error).toBe('Line 2, column 9: Unexpected identifier "Bob" (parsed as JSON5 / JS object)');
  });
});

// ── Python ──────────────────────────────────────────────────────────────────

describe('Python repr', () => {
  test('converts the spec example', () => {
    const r = ok("{'a': True, 'b': None, 't': (1, 2), 's': {1, 2}}", { indent: 0 });
    expect(r.dialect).toBe('python');
    expect(r.output).toBe('{"a":true,"b":null,"t":[1,2],"s":[1,2]}');
  });

  test('converts wrapper types in plain mode', () => {
    expect(
      min("{'d': Decimal('1.2'), 'dt': datetime.datetime(2024, 1, 2, 3, 4), 'day': datetime.date(2024, 1, 2), 'u': UUID('123e4567-e89b-12d3-a456-426614174000')}"),
    ).toBe('{"d":"1.2","dt":"2024-01-02T03:04:00","day":"2024-01-02","u":"123e4567-e89b-12d3-a456-426614174000"}');
  });

  test('converts wrapper types in extended mode', () => {
    expect(min("{'d': Decimal('1.2'), 'dt': datetime.datetime(2024, 1, 2, 3, 4, 5, tzinfo=datetime.timezone.utc)}", { wrapperMode: 'extended' })).toBe(
      '{"d":{"$numberDecimal":"1.2"},"dt":{"$date":"2024-01-02T03:04:05Z"}}',
    );
  });

  test('converts bytes and unicode prefixes, warning about bytes', () => {
    const r = ok("{'b': b'hi\\xff', 'u': u'caf\\xe9', 'r': r'\\d+'}", { indent: 0 });
    expect(r.output).toBe('{"b":"hiÿ","u":"café","r":"\\\\d+"}');
    expect(r.warnings[0].message).toMatch(/bytes literal converted to a string/);
  });

  test('handles floats, inf and nan', () => {
    expect(min("{'e': 1e5, 'i': -inf, 'n': nan, 'f': float('inf'), 'x': 1_000.5}")).toBe(
      '{"e":1e5,"i":null,"n":null,"f":null,"x":1000.5}',
    );
  });

  test('handles escapes, unicode and quotes', () => {
    expect(min("{'q': 'it\\'s \"x\"', 'u': '\\u00e9\\U0001F600', 'n': 'a\\nb', '中': '文'}")).toBe(
      '{"q":"it\'s \\"x\\"","u":"é😀","n":"a\\nb","中":"文"}',
    );
  });

  test('converts non-string keys and OrderedDict', () => {
    expect(min("{(1, 2): 'x', True: 1, None: 2, 3: 4}")).toBe('{"[1,2]":"x","true":1,"null":2,"3":4}');
    expect(min("OrderedDict([('a', 1), ('b', [])])")).toBe('{"a":1,"b":[]}');
    expect(min("{'s': set(), 'f': frozenset({1}), 't': (), 'one': (1,)}")).toBe('{"s":[],"f":[1],"t":[],"one":[1]}');
  });

  test('keeps object reprs as strings with a warning', () => {
    const r = ok("{'cls': <class 'int'>}", { indent: 0 });
    expect(r.output).toBe('{"cls":"<class \'int\'>"}');
    expect(r.warnings[0].message).toMatch(/kept as a string/);
  });

  test('nests 6 levels with big ints', () => {
    expect(min("{'a': {'b': {'c': {'d': {'e': {'f': [123456789012345678901234567890]}}}}}}")).toBe(
      '{"a":{"b":{"c":{"d":{"e":{"f":[123456789012345678901234567890]}}}}}}',
    );
  });

  test('reports malformed input with line and column', () => {
    const r = fail("{'a': True,\n 'b': ,}");
    expect(r.error).toBe('Line 2, column 7: Unexpected "," (parsed as Python repr)');
  });
});

// ── Java ────────────────────────────────────────────────────────────────────

describe('Java Map.toString()', () => {
  test('converts the spec example with inferred types', () => {
    const r = ok('{name=Bob, age=3, tags=[a, b], nested={x=1}}', { indent: 0 });
    expect(r.dialect).toBe('java-map');
    expect(r.output).toBe('{"name":"Bob","age":3,"tags":["a","b"],"nested":{"x":1}}');
    expect(r.warnings).toEqual([]);
  });

  test('keeps everything as strings when Infer types is off', () => {
    expect(min('{a=1, b=true, c=null, d=x}', { inferTypes: false })).toBe('{"a":"1","b":"true","c":"null","d":"x"}');
  });

  test('handles values with spaces, empty values, unicode and deep nesting', () => {
    expect(min('{full name=Ada Lovelace, empty=, 名字=张三, a={b={c={d={e={f=[1]}}}}}}')).toBe(
      '{"full name":"Ada Lovelace","empty":"","名字":"张三","a":{"b":{"c":{"d":{"e":{"f":[1]}}}}}}',
    );
    expect(min('{a={}, b=[], c=[{x=1}, {x=2}]}')).toBe('{"a":{},"b":[],"c":[{"x":1},{"x":2}]}');
  });

  test('keeps big integers and does not infer leading-zero numbers', () => {
    expect(min('{id=12345678901234567890, zip=007, f=1.0E10}')).toBe('{"id":12345678901234567890,"zip":"007","f":1.0E10}');
  });

  test('reports a mismatched bracket with line and column', () => {
    const r = fail('{a=1,\n b=[1, 2}', { dialect: 'java-map' });
    expect(r.error).toBe('Line 2, column 9: Expected "," or "]" but found "}" (parsed as Java Map.toString())');
  });

  test('reports a key without "=" at the start of the map', () => {
    expect(fail('{oops}', { dialect: 'java-map' }).error).toMatch(/^Line 1, column 6: Expected "=" after the key/);
  });
});

describe('Java Map.toString() ambiguity warnings', () => {
  test('a value containing ", " is kept whole and warned about', () => {
    const r = ok('{msg=hello, world, n=1}', { indent: 0 });
    expect(r.output).toBe('{"msg":"hello, world","n":1}');
    expect(r.warnings).toEqual([
      { message: 'Ambiguous value "hello, world" contains ", "; kept as one value', line: 1, column: 6 },
    ]);
  });

  test('a value containing "=" is kept whole and warned about', () => {
    const r = ok('{q=a=b, n=1}', { indent: 0 });
    expect(r.output).toBe('{"q":"a=b","n":1}');
    expect(r.warnings[0].message).toBe('Ambiguous value "a=b" contains "="; kept as one value');
  });

  test('a comma followed by key= splits, even when the value looked like prose', () => {
    // Inherently ambiguous: "world=x" reads as a new key, so no warning is possible.
    expect(min('{msg=hello, world=x}')).toBe('{"msg":"hello","world":"x"}');
  });

  test('multiple ambiguities are each reported with their own position', () => {
    const r = ok('{a=x, y, b=p=q,\nc=1, 2, 3}');
    expect(r.warnings.map((w) => [w.line, w.column])).toEqual([
      [1, 4],
      [1, 12],
      [2, 3],
    ]);
  });

  test('list items are always split on commas without warnings', () => {
    const r = ok('{tags=[a, b c, d]}', { indent: 0 });
    expect(r.output).toBe('{"tags":["a","b c","d"]}');
    expect(r.warnings).toEqual([]);
  });
});

describe('Java / Lombok / Kotlin toString()', () => {
  test('converts nested Lombok objects', () => {
    const r = ok('User(name=Bob, age=3, address=Address(city=HZ))', { indent: 0 });
    expect(r.dialect).toBe('java-tostring');
    expect(r.output).toBe('{"name":"Bob","age":3,"address":{"city":"HZ"}}');
  });

  test('converts IntelliJ-style quoted values', () => {
    expect(min("User{name='Bob', age=3, nick='O'Brien, Jr.', empty=''}")).toBe('{"name":"Bob","age":3,"nick":"O\'Brien, Jr.","empty":""}');
  });

  test('converts records, empty objects and JVM identity strings', () => {
    expect(min('Point[x=1, y=2]')).toBe('{"x":1,"y":2}');
    expect(min('Empty()')).toBe('{}');
    expect(min('Holder(arr=[I@1b6d3586, opt=Optional[x], list=[a])')).toBe('{"arr":"[I@1b6d3586","opt":"Optional[x]","list":["a"]}');
  });

  test('converts lists of objects and 6-level nesting', () => {
    expect(min('[A(x=1), A(x=2)]')).toBe('[{"x":1},{"x":2}]');
    expect(min('A(b=B(c=C(d=D(e=E(f=F(g=[1]))))))')).toBe('{"b":{"c":{"d":{"e":{"f":{"g":[1]}}}}}}');
  });

  test('reports an unclosed object', () => {
    const r = fail('User(name=Bob, age=3', { dialect: 'java-tostring' });
    expect(r.error).toMatch(/^Line 1, column 5: Unexpected end of input: "\(" opened here is never closed/);
  });
});

// ── Go ──────────────────────────────────────────────────────────────────────

describe('Go %v / %+v', () => {
  test('converts the spec examples', () => {
    expect(ok('map[age:3 name:Bob]').dialect).toBe('go');
    expect(min('map[age:3 name:Bob]')).toBe('{"age":3,"name":"Bob"}');
    expect(min('{Name:Bob Age:3}')).toBe('{"Name":"Bob","Age":3}');
    expect(min('&{Name:Bob Tags:[a b] Addr:{City:HZ} P:<nil>}')).toBe('{"Name":"Bob","Tags":["a","b"],"Addr":{"City":"HZ"},"P":null}');
  });

  test('joins values with spaces and warns', () => {
    const r = ok('{Name:Bob Smith Age:3}', { indent: 0 });
    expect(r.output).toBe('{"Name":"Bob Smith","Age":3}');
    expect(r.warnings[0].message).toBe('Ambiguous value "Bob Smith" contains spaces; kept as one value');
  });

  test('handles empty values, empty containers and deep nesting', () => {
    expect(min('{Name: Age:3 Tags:[] M:map[] S:{}}')).toBe('{"Name":"","Age":3,"Tags":[],"M":{},"S":{}}');
    expect(min('{A:{B:{C:{D:{E:{F:[1 2]}}}}}}')).toBe('{"A":{"B":{"C":{"D":{"E":{"F":[1,2]}}}}}}');
    expect(min('map[a:map[b:map[c:1]] u:日本]')).toBe('{"a":{"b":{"c":1}},"u":"日本"}');
  });

  test('turns %v structs without field names into arrays with a warning', () => {
    const r = ok('{Bob 3 [a b]}', { dialect: 'go', indent: 0 });
    expect(r.output).toBe('["Bob",3,["a","b"]]');
    expect(r.warnings[0].message).toMatch(/without field names/);
  });

  test('reports an unclosed map', () => {
    expect(fail('map[a:1 b:2', { dialect: 'go' }).error).toMatch(/^Line 1, column 1: Unexpected end of input: "map\["/);
  });
});

// ── Ruby ────────────────────────────────────────────────────────────────────

describe('Ruby hash', () => {
  test('converts the spec example', () => {
    const r = ok('{"a" => 1, :b => nil, c: true}', { indent: 0 });
    expect(r.dialect).toBe('ruby');
    expect(r.output).toBe('{"a":1,"b":null,"c":true}');
  });

  test('handles symbols, escapes and deep nesting', () => {
    expect(min('{"s" => [:admin, :"two words"], "e" => "tab\\t\\e\\#{x} \\u{1F600}", "a"=>{"b"=>{"c"=>{"d"=>{"e"=>{"f"=>[]}}}}}}')).toBe(
      '{"s":["admin","two words"],"e":"tab\\t\\u001b#{x} 😀","a":{"b":{"c":{"d":{"e":{"f":[]}}}}}}',
    );
  });

  test('reports malformed input', () => {
    expect(fail('{"a" => }', { dialect: 'ruby' }).error).toMatch(/^Line 1, column 9: Unexpected "}"/);
  });
});

// ── PHP ─────────────────────────────────────────────────────────────────────

describe('PHP', () => {
  test('converts var_export output', () => {
    const r = ok("array (\n  'a' => 1,\n  'b' => \n  array (\n    0 => 'x',\n    1 => NULL,\n  ),\n  'c' => true,\n)", { indent: 0 });
    expect(r.dialect).toBe('php');
    expect(r.output).toBe('{"a":1,"b":["x",null],"c":true}');
  });

  test('converts short arrays and keeps single-quote escape rules', () => {
    expect(min("['a' => 1, 'list' => ['x', 'y'], 'raw' => 'a\\nb\\'c']")).toBe('{"a":1,"list":["x","y"],"raw":"a\\\\nb\'c"}');
    expect(min("['x', 'y']", { dialect: 'php' })).toBe('["x","y"]');
    expect(min("[5 => 'a', 'b']")).toBe('{"5":"a","6":"b"}');
  });

  test('converts __set_state and (object) casts', () => {
    expect(min("\\Foo::__set_state(array(\n   'id' => 1,\n))")).toBe('{"id":1}');
    expect(min("(object) array('a' => (object) array())")).toBe('{"a":{}}');
  });

  test('converts print_r output', () => {
    const input = 'Array\n(\n    [a] => 1\n    [b] => Array\n        (\n            [0] => x\n            [1] => y z\n        )\n\n    [c:protected] => \n)\n';
    const r = ok(input, { indent: 0 });
    expect(r.dialect).toBe('php');
    expect(r.output).toBe('{"a":1,"b":["x","y z"],"c":""}');
    expect(r.warnings[0].message).toMatch(/print_r prints false and null as empty text/);
  });

  test('reports malformed print_r', () => {
    const r = fail('Array\n(\n    [a] => 1\n\n    oops\n)', { dialect: 'php' });
    expect([r.line, r.column]).toEqual([5, 5]);
  });
});

// ── MongoDB ─────────────────────────────────────────────────────────────────

describe('MongoDB shell', () => {
  const doc =
    '{_id: ObjectId("507f1f77bcf86cd799439011"), d: ISODate("2024-01-02T03:04:05Z"), n: NumberLong(5), big: NumberLong("9223372036854775807"), x: NumberDecimal("1.5"), i: NumberInt(7), ts: Timestamp(1700000000, 1)}';

  test('converts to plain values', () => {
    const r = ok(doc, { indent: 0 });
    expect(r.dialect).toBe('mongo');
    expect(r.output).toBe(
      '{"_id":"507f1f77bcf86cd799439011","d":"2024-01-02T03:04:05Z","n":5,"big":9223372036854775807,"x":"1.5","i":7,"ts":{"t":1700000000,"i":1}}',
    );
  });

  test('converts to Extended JSON', () => {
    expect(min(doc, { wrapperMode: 'extended' })).toBe(
      '{"_id":{"$oid":"507f1f77bcf86cd799439011"},"d":{"$date":"2024-01-02T03:04:05Z"},"n":{"$numberLong":"5"},"big":{"$numberLong":"9223372036854775807"},"x":{"$numberDecimal":"1.5"},"i":{"$numberInt":"7"},"ts":{"$timestamp":{"t":1700000000,"i":1}}}',
    );
  });

  test('handles mongosh helpers, new Date and BinData', () => {
    expect(min("{a: Long('5'), b: Decimal128('2.5'), c: new Date(0), d: BinData(0, 'AQID')}", { wrapperMode: 'extended' })).toBe(
      '{"a":{"$numberLong":"5"},"b":{"$numberDecimal":"2.5"},"c":{"$date":"1970-01-01T00:00:00.000Z"},"d":{"$binary":{"base64":"AQID","subType":"00"}}}',
    );
  });

  test('reports an invalid NumberLong', () => {
    expect(fail('{n: NumberLong("abc")}').error).toMatch(/Invalid number in NumberLong\(\)/);
  });
});

// ── Stringified JSON and NDJSON ─────────────────────────────────────────────

describe('stringified JSON', () => {
  test('unwraps the spec example recursively', () => {
    const r = ok('"{\\"a\\":1,\\"b\\":\\"{\\\\\\"c\\\\\\":2}\\"}"', { indent: 0 });
    expect(r.dialect).toBe('stringified');
    expect(r.output).toBe('{"a":1,"b":{"c":2}}');
  });

  test('keeps nested strings when unwrapping is turned off', () => {
    expect(min('"{\\"a\\":1,\\"b\\":\\"{\\\\\\"c\\\\\\":2}\\"}"', { unwrapNested: false })).toBe('{"a":1,"b":"{\\"c\\":2}"}');
  });

  test('accepts escaped JSON without outer quotes and multiple layers', () => {
    expect(min('{\\"a\\":[1,\\"x\\"]}')).toBe('{"a":[1,"x"]}');
    const twice = JSON.stringify(JSON.stringify({ deep: { ok: true } }));
    expect(min(twice)).toBe('{"deep":{"ok":true}}');
  });

  test('leaves plain JSON strings alone', () => {
    expect(ok('"hello"').dialect).toBe('json');
  });

  test('the unwrap option also works for other dialects', () => {
    expect(min('{"payload": "{\\"x\\": [1]}", "text": "{not json"}', { unwrapNested: true })).toBe('{"payload":{"x":[1]},"text":"{not json"}');
  });
});

describe('NDJSON', () => {
  test('turns lines into an array', () => {
    const r = ok('{"a":1}\n{"a":2}\r\n\n[3]\n', { indent: 0 });
    expect(r.dialect).toBe('ndjson');
    expect(r.output).toBe('[{"a":1},{"a":2},[3]]');
  });

  test('reports errors with the real line number', () => {
    const r = fail('{"a":1}\n{"a":2}\n{"a":}\n', { dialect: 'ndjson' });
    expect([r.line, r.column]).toEqual([3, 6]);
  });
});

// ── General behaviour ───────────────────────────────────────────────────────

describe('general behaviour', () => {
  test('duplicate keys keep the last value and warn', () => {
    const r = ok('{"a": 1, "b": 2, "a": 3}', { indent: 0 });
    expect(r.output).toBe('{"a":3,"b":2}');
    expect(r.warnings[0].message).toBe('Duplicate key "a": the last value was kept');
  });

  test('nesting beyond the limit is an error, not a stack overflow', () => {
    const r = fail('['.repeat(5000) + ']'.repeat(5000));
    expect(r.error).toMatch(/Nesting deeper than 1000 levels/);
  });

  test('a dialect override is honoured', () => {
    expect(ok('{a: 1}', { dialect: 'go' }).dialect).toBe('go');
    expect(ok('{a: 1}', { dialect: 'go' }).confidence).toBe(1);
  });

  test('large inputs convert in linear time', () => {
    const row = (i: number) => `{'id': ${i}, 'name': 'user ${i}', 'ok': True, 'tags': ('a', 'b'), 'n': None}`;
    const small = '[' + Array.from({ length: 5000 }, (_, i) => row(i)).join(', ') + ']';
    const large = '[' + Array.from({ length: 40000 }, (_, i) => row(i)).join(', ') + ']';
    const time = (s: string) => {
      const t = Date.now();
      expect(convert(s).ok).toBe(true);
      return Date.now() - t;
    };
    time(small);
    const tSmall = Math.max(time(small), 5);
    const tLarge = time(large);
    // 8x the input: allow generous noise, but quadratic growth (64x) would fail.
    expect(tLarge).toBeLessThan(tSmall * 30);
  });

  test('pathological unquoted input stays fast', () => {
    const q = '{' + Array.from({ length: 50000 }, (_, i) => `a${i}='x`).join(', ') + '}';
    const t = Date.now();
    convert(q);
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

// ── Detection ───────────────────────────────────────────────────────────────

describe('dialect detection', () => {
  const samples: [string, Dialect][] = [
    ['{"a": 1}', 'json'],
    ['[1, 2, 3]', 'json'],
    ['"plain string"', 'json'],
    ['{"a": {"b": [true, null]}}', 'json'],
    ['{\n  // comment\n  "a": 1\n}', 'jsonc'],
    ['{"a": 1 /* note */}', 'jsonc'],
    ['{"a": 1, // c\n "b": [1,],}', 'jsonc'],
    ["{name: 'Bob'}", 'json5'],
    ['{a: 1, b: [1, 2,]}', 'json5'],
    ['{"a": NaN}', 'json5'],
    ['[1, 2, Infinity]', 'json5'],
    ['{x: 0x1F}', 'json5'],
    ['{"a": 1,}', 'json5'],
    ["{'a': True}", 'python'],
    ["{'a': None, 'b': False}", 'python'],
    ["{'t': (1, 2)}", 'python'],
    ["{'d': Decimal('1.2')}", 'python'],
    ["[{'a': 1}, {'b': 2}]", 'python'],
    ["{'b': b'raw'}", 'python'],
    ["{'when': datetime.datetime(2024, 1, 2)}", 'python'],
    ['{name=Bob, age=3}', 'java-map'],
    ['{a=1, b=[x, y], c={d=2}}', 'java-map'],
    ['[{id=1}, {id=2}]', 'java-map'],
    ['User(name=Bob, age=3)', 'java-tostring'],
    ["User{name='Bob', age=3}", 'java-tostring'],
    ['com.acme.Order(id=7, lines=[Line(sku=A)])', 'java-tostring'],
    ['Point[x=1, y=2]', 'java-tostring'],
    ['map[age:3 name:Bob]', 'go'],
    ['{Name:Bob Age:3}', 'go'],
    ['&{Name:Bob Tags:[a b]}', 'go'],
    ['[{ID:1} {ID:2}]', 'go'],
    ['{"a" => 1, :b => nil}', 'ruby'],
    ['{:sym => "v"}', 'ruby'],
    ['{"a" => {"b" => 2}}', 'ruby'],
    ["array('a' => 1)", 'php'],
    ["['a' => 1, 'b' => 2]", 'php'],
    ['Array\n(\n    [a] => 1\n)', 'php'],
    ['stdClass Object\n(\n    [a] => 1\n)', 'php'],
    ['{_id: ObjectId("507f1f77bcf86cd799439011")}', 'mongo'],
    ['{d: ISODate("2024-01-02T00:00:00Z"), n: NumberLong(5)}', 'mongo'],
    ['"{\\"a\\":1}"', 'stringified'],
    ['{\\"a\\":1}', 'stringified'],
    ['{"a":1}\n{"a":2}', 'ndjson'],
    ['[1]\n[2]\n[3]', 'ndjson'],
  ];

  test.each(samples)('%j is %s', (input, dialect) => {
    const r = ok(input);
    expect(r.dialect).toBe(dialect);
  });

  test('has at least 40 samples', () => {
    expect(samples.length).toBeGreaterThanOrEqual(40);
  });

  test('confident detections score at least 0.8', () => {
    for (const [input] of samples) {
      expect(ok(input).confidence).toBeGreaterThanOrEqual(0.8);
    }
  });
});

// ── Emitters ────────────────────────────────────────────────────────────────

describe('emitters', () => {
  const ast = (json: string) => ok(json, { indent: 0 }).ast;

  test('Python literal', () => {
    expect(emit(ast('{"a": true, "b": null, "c": [1, "it\'s"]}'), { target: 'python', indent: 0 }).output).toBe(
      "{'a': True, 'b': None, 'c': [1, 'it\\'s']}",
    );
    expect(emit(ast('{"a": "x"}'), { target: 'python', quote: 'double' }).output).toBe('{\n  "a": "x"\n}');
  });

  test('JavaScript literal', () => {
    const r = emit(ast('{"id": 1, "my-key": "v", "__proto__": 2, "big": 12345678901234567890}'), { target: 'javascript', indent: 0 });
    expect(r.output).toBe("{id: 1, 'my-key': 'v', ['__proto__']: 2, big: 12345678901234567890n}");
    expect(r.warnings[0]).toMatch(/BigInt/);
  });

  test('PHP short array', () => {
    expect(emit(ast('{"a": 1, "o": {}, "l": [true, null], "s": "back\\\\slash \'q\'"}'), { target: 'php', indent: 0 }).output).toBe(
      "['a' => 1, 'o' => (object) [], 'l' => [true, null], 's' => 'back\\\\slash \\'q\\'']",
    );
  });

  test('Ruby hash escapes interpolation', () => {
    expect(emit(ast('{"a": null, "s": "#{x} #$y #@z #plain"}'), { target: 'ruby', indent: 0 }).output).toBe(
      '{"a" => nil, "s" => "\\#{x} \\#$y \\#@z #plain"}',
    );
  });

  test('Java Map.of / List.of', () => {
    expect(emit(ast('{"a": 1, "b": [true, "x"]}'), { target: 'java', indent: 0 }).output).toBe('Map.of("a", 1, "b", List.of(true, "x"))');
  });

  test('Java switches to Map.ofEntries above 10 entries', () => {
    const json = JSON.stringify(Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, i])));
    const r = emit(ast(json), { target: 'java', indent: 0 });
    expect(r.output.startsWith('Map.ofEntries(Map.entry("k0", 0), ')).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/at most 10 entries/);
    const ten = JSON.stringify(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`k${i}`, i])));
    expect(emit(ast(ten), { target: 'java', indent: 0 }).output.startsWith('Map.of("k0", 0, ')).toBe(true);
  });

  test('Java falls back to null-safe collections and sizes numbers', () => {
    const r = emit(ast('{"n": null, "l": [1, null], "i": 2147483647, "long": 2147483648, "big": 9223372036854775808}'), { target: 'java', indent: 0 });
    expect(r.output).toBe(
      'new LinkedHashMap<String, Object>() {{ put("n", null); put("l", Arrays.asList(1, null)); put("i", 2147483647); put("long", 2147483648L); put("big", new BigInteger("9223372036854775808")); }}',
    );
  });

  test('Java strings use octal escapes for control characters', () => {
    expect(emit(ast('["a\\u0001b\\nc\\"d"]'), { target: 'java', indent: 0 }).output).toBe('List.of("a\\001b\\nc\\"d")');
  });

  test('string literals per language', () => {
    const node = ast('{"a":"x\\ny\\"z"}');
    const lit = (stringLanguage: 'java' | 'csharp' | 'python' | 'go' | 'javascript') =>
      emit(node, { target: 'string', stringLanguage }).output;
    expect(lit('java')).toBe('"{\\"a\\":\\"x\\\\ny\\\\\\"z\\"}"');
    expect(lit('csharp')).toBe('"{\\"a\\":\\"x\\\\ny\\\\\\"z\\"}"');
    expect(lit('python')).toBe('\'{"a":"x\\\\ny\\\\"z"}\'');
    expect(lit('javascript')).toBe('\'{"a":"x\\\\ny\\\\"z"}\'');
    expect(lit('go')).toBe('`{"a":"x\\ny\\"z"}`');
    expect(emit(ast('["`"]'), { target: 'string', stringLanguage: 'go' }).output).toBe('"[\\"`\\"]"');
  });
});

describe('round trips', () => {
  const fixture = JSON.stringify({
    s: 'quotes \' " backslash \\ newline \n tab \t ctrl \u0001 del \u007f ls \u2028 emoji 😀 日本',
    n: [0, -1, 1.5, 1e-7, 3.25e10],
    b: [true, false],
    z: null,
    e: { o: {}, a: [] },
    deep: { a: { b: { c: { d: { e: { f: ['x'] } } } } } },
    'odd key': 1,
    'interp': '#{x} #$y #@z',
  }).replace('"n":[0,', '"n":[12345678901234567890,0,');

  const expected = min(fixture);

  const cases: [EmitTarget, Dialect, Record<string, unknown>][] = [
    ['json', 'json', {}],
    ['python', 'python', {}],
    ['python', 'python', { quote: 'double' }],
    ['javascript', 'json5', {}],
    ['javascript', 'json5', { quote: 'double', indent: 0 }],
    ['ruby', 'ruby', {}],
    ['php', 'php', {}],
  ];

  test.each(cases)('JSON → %s → parse as %s', (target, dialect, extra) => {
    const code = jsonToCode(fixture, { target, ...extra });
    expect(code.ok).toBe(true);
    expect(min(code.output, { dialect })).toBe(expected);
  });

  test.each(['python', 'javascript'] as const)('string literal for %s parses back to the same JSON', (lang) => {
    const literal = jsonToCode(fixture, { target: 'string', stringLanguage: lang }).output;
    const inner = ok(literal, { dialect: lang === 'python' ? 'python' : 'json5' }).ast;
    expect(inner.type).toBe('string');
    expect(min((inner as { value: string }).value)).toBe(expected);
  });

  test('JavaScript output evaluates to the same data', () => {
    const code = jsonToCode(fixture, { target: 'javascript' }).output;
    const value = vm.runInNewContext(`(${code})`);
    const reviver = (_: string, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v);
    const exp = JSON.parse(fixture.replace('12345678901234567890', '"12345678901234567890n"'));
    expect(JSON.parse(JSON.stringify(value, reviver))).toEqual(exp);
  });

  const python = (() => {
    try {
      execFileSync('python3', ['-c', 'pass']);
      return true;
    } catch {
      return false;
    }
  })();

  (python ? test : test.skip)('Python output is valid ast.literal_eval input', () => {
    const code = jsonToCode(fixture, { target: 'python' }).output;
    const literal = jsonToCode(fixture, { target: 'string', stringLanguage: 'python' }).output;
    const script =
      'import ast, json, sys\n' +
      'data = json.loads(sys.argv[1])\n' +
      'assert ast.literal_eval(sys.argv[2]) == data\n' +
      'assert json.loads(ast.literal_eval(sys.argv[3])) == data\n' +
      'print("ok")';
    expect(execFileSync('python3', ['-I', '-c', script, fixture, code, literal]).toString().trim()).toBe('ok');
  });

  test('printJson keeps raw numbers', () => {
    expect(printJson({ type: 'array', items: [{ type: 'number', raw: '1.10' }] }, 0)).toBe('[1.10]');
  });
});

// ── Tool registry integration ───────────────────────────────────────────────

describe('Fix JSON tool', () => {
  const fixJson = () => getToolById('fix-json')!;

  test('leaves valid JSON to the JSON Formatter', () => {
    expect(fixJson().detect('{"a": 1}')).toBe(0);
    expect(runDetection('{"a": 1}')[0].toolId).toBe('json-formatter');
  });

  test('is the top suggestion for high-confidence dialects', () => {
    for (const input of ["{'a': True, 'b': None}", '{name=Bob, age=3}', 'map[a:1]', '{a: 1, b: undefined}', '"{\\"a\\":1}"']) {
      expect(runDetection(input)[0].toolId).toBe('fix-json');
    }
  });

  test('stays silent for unrelated text', () => {
    for (const input of ['hello world', 'SELECT * FROM t', 'SGVsbG8=', '12345', 'https://example.com', 'a: 1\nb: 2']) {
      expect(fixJson().detect(input)).toBe(0);
    }
  });

  test('executes with options', async () => {
    const r = await executeTool('fix-json', "{'a': Decimal('1.5')}", { wrapperMode: 'extended', indent: 0 });
    expect(r).toEqual({ output: '{"a":{"$numberDecimal":"1.5"}}', outputLanguage: 'json' });
    const bad = await executeTool('fix-json', '{"a": }');
    expect(bad.error).toMatch(/^Line 1, column 7/);
  });
});

describe('JSON to Code tool', () => {
  test('executes with a target', async () => {
    const r = await executeTool('json-to-code', '{"a": true}', { target: 'ruby', indent: 0 });
    expect(r).toEqual({ output: '{"a" => true}', outputLanguage: 'ruby' });
  });

  test('never suggests itself during detection', () => {
    expect(getToolById('json-to-code')!.detect('{"a": 1}')).toBe(0);
  });
});
