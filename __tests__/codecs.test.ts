/** @jest-environment node */
import { base64ToBytes, bytesToBase64, bytesToHex, hexToBytes, utf8Decode, utf8Encode } from '../lib/codecs/bytes';
import { compress, decompress, decompressAuto, lz4Decompress, snappyDecompress, streamSupported } from '../lib/codecs/compress';
import {
  ascii85Decode,
  ascii85Encode,
  base45Decode,
  base45Encode,
  base58Decode,
  base58Encode,
  base91Decode,
  base91Encode,
  z85Decode,
  z85Encode,
} from '../lib/codecs/basen';
import {
  decodeMappings,
  drawioDecode,
  drawioEncode,
  encodedWordsDecode,
  encodedWordsEncode,
  krokiDecode,
  krokiEncode,
  mermaidLiveDecode,
  mermaidLiveEncode,
  plantumlDecode,
  plantumlEncode,
  quotedPrintableDecode,
  quotedPrintableEncode,
  samlDecode,
  samlEncode,
  vlqDecode,
  vlqEncode,
} from '../lib/codecs/text-formats';
import { bsonDecode, bsonEncode, cborDecode, cborEncode, decimal128ToString, msgpackDecode, msgpackEncode, protobufDecode } from '../lib/codecs/binary';
import { fromJson, toJson } from '../lib/codecs/json-io';
import { javaDeserializeView, phpSerialize, phpUnserialize, pickleDisassemble } from '../lib/codecs/serialized';
import { base32Decode, base32Encode, decodeOtpMigration, decodeSessionCookie, decodeViewState, encodeOtpMigration, rubyMarshalLoad } from '../lib/codecs/tokens';
import '../lib/tools/encoding';
import { executeTool, runDetection } from '../lib/tools/registry';

const text = (b: Uint8Array) => utf8Decode(b);
const bytes = (s: string) => utf8Encode(s);
const deflateRaw = streamSupported('deflate-raw');
const itRaw = deflateRaw ? it : it.skip;

// Fixtures produced by the reference implementations (Python zlib / gzip /
// pickle / quopri / email, the lz4 and brotli CLIs, OpenJDK 8 ObjectOutputStream).
const FX = {
  gzip: 'H4sIAAAAAAACA8tIzcnJVyjPL8pJ0VHIwMEBAAdOaislAAAA',
  zlib: 'eJzLSM3JyVcozy/KSdFRyMDBAQADjA2t',
  raw: 'y0jNyclXKM8vyknRUcjAwQEA',
  plain: 'hello world, hello world, hello world',
  lz4: 'BCJNGGRApyQAAADfaGVsbG8gd29ybGQsIA0ABQ8YAAUJMgAPJQD//4RQd29ybGQAAAAA1I5v3Q==',
  brotli: 'HyQA+I3UTvnDUFRlaA3CwvamZqGmGsiAapYA',
  pickle: 'gASVJgAAAAAAAAB9lCiMAWGUXZQoSwFLAowBeJRljAFilIhOR0AMAAAAAAAAh5R1Lg==',
  pickleEvil: 'gAJjcG9zaXgKc3lzdGVtCnEAWAIAAABpZHEBhXECUnEDLg==',
  pickle0: 'KGxwMApJMQphVnMKcDEKYS4=',
  qp: 'Caf=C3=A9 =E2=80=94 na=C3=AFve r=C3=A9sum=C3=A9 =3D ok',
  mime: '=?utf-8?b?R3LDvMOfZSBhdXMgTcO8bmNoZW4=?=',
  pumlSrc: '@startuml\nAlice -> Bob: hello\n@enduml',
  puml: 'SoWkIImgAStDuNBCoKnELT2rKt3AJx9Io4ZDoSddSaZDIm7A0G00',
  kroki: 'eNpLyUwvSizIUHBXqFZIVNC1U0hSqAUARaAGDQ==',
  mermaid: 'https://mermaid.live/edit#pako:eJyrVkrOT0lVslJQSi9KLMhQCHGJyVNQcNTVtXNS0lFQyk0tyk3MTAHJV9cq1QIAPSINag==',
  drawio:
    '<mxfile><diagram id="x" name="Page-1">UzV2zq1wL0osyPDNT0nNUTV2VTV2LsrPL4GwciucU3NyVI0MMlNUjV1UjYwMgFjVyA0iC2QglAI5aCYBAA==</diagram></mxfile>',
  samlRedirect:
    'https://idp.example.com/sso?SAMLRequest=sylOzM0psHIsLcnIC0otLE0tLlGoyM3JK7YCS9gqlRblWeUnFmcWW%2BUl5qYWW5UkWwU7%2BvpYGekZWBUU5ZfkJ%2BfnKCl4utgqxRsq6dsBAA%3D%3D&RelayState=x',
  samlPost:
    'PHNhbWxwOkF1dGhuUmVxdWVzdCB4bWxuczpzYW1scD0idXJuOm9hc2lzOm5hbWVzOnRjOlNBTUw6Mi4wOnByb3RvY29sIiBJRD0iXzEiLz4=',
  samlXml: '<samlp:AuthnRequest xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_1"/>',
  flask:
    'session=eyJ1c2VyX2lkIjogNDIsICIgdF90ZXN0IjogMSwgImNhcnQiOiB7IiB0IjogWyJhIiwgImIiXX19.ZVPxAA.abcdefghijklmnopqrstuvwxyz0',
  flaskZ: '.eJyrVkpJLElUslJQqhgFRAOlWgA1pJAV.ZVPxAA.abcdefghijklmnopqrstuvwxyz0',
  rails: 'BAh7B0kiD3Nlc3Npb25faWQGOgZFVEkiCGFiYwY7AFRJIgl1c2VyBjsAVGkK--0123456789abcdef0123456789abcdef01234567',
  viewstate: '/wEPDwUFaGVsbG9nAioAAQIDBAUGBwgJCgsMDQ4PEBESEw==',
  otp: 'otpauth-migration://offline?data=CisKCkhlbGxvId6tvu8SEWFsaWNlQGV4YW1wbGUuY29tGgRBQ01FIAEoATACEAEYASAAKLlg',
  javaInteger: 'aced00057372 0011 6a6176612e6c616e672e496e7465676572 12e2a0a4f7818738 02 0001 49 0005 76616c7565 78 72 0010 6a6176612e6c616e672e4e756d626572 86ac951d0b94e08b 02 0000 78 70 00000005',
  javaMap:
    'rO0ABXNyABdqYXZhLnV0aWwuTGlua2VkSGFzaE1hcDTATlwQbMD7AgABWgALYWNjZXNzT3JkZXJ4cgARamF2YS51dGlsLkhhc2hNYXAFB9rBwxZg0QMAAkYACmxvYWRGYWN0b3JJAAl0aHJlc2hvbGR4cD9AAAAAAAAMdwgAAAAQAAAABnQABG5hbWV0AANBZGF0AANhZ2VzcgARamF2YS5sYW5nLkludGVnZXIS4qCk94GHOAIAAUkABXZhbHVleHIAEGphdmEubGFuZy5OdW1iZXKGrJUdC5TgiwIAAHhwAAAAJHQABGxpc3RzcgATamF2YS51dGlsLkFycmF5TGlzdHiB0h2Zx2GdAwABSQAEc2l6ZXhwAAAAAncEAAAAAnQAAXhzcgAOamF2YS5sYW5nLkxvbmc7i+SQzI8j3wIAAUoABXZhbHVleHEAfgAHACAAAAAAAAB4dAAFYnl0ZXN1cgACW0Ks8xf4BghU4AIAAHhwAAAAAmhpdAAEZGF0ZXNyAA5qYXZhLnV0aWwuRGF0ZWhqgQFLWXQZAwAAeHB3CAAAAAAAAAAAeHQABHVuaXR+cgAdamF2YS51dGlsLmNvbmN1cnJlbnQuVGltZVVuaXQAAAAAAAAAABIAAHhyAA5qYXZhLmxhbmcuRW51bQAAAAAAAAAAEgAAeHB0AAdTRUNPTkRTeAA=',
};

describe('bytes', () => {
  it('round-trips Base64, Base64url and hex', () => {
    const b = Uint8Array.from([0, 1, 250, 251, 252, 253, 254, 255]);
    expect(base64ToBytes(bytesToBase64(b))).toEqual(b);
    expect(bytesToBase64(b, true)).not.toMatch(/[+/=]/);
    expect(base64ToBytes(bytesToBase64(b, true))).toEqual(b);
    expect(hexToBytes('0x00 01:fa\\xfb')).toEqual(b.subarray(0, 4));
    expect(bytesToHex(b)).toBe('0001fafbfcfdfeff');
  });

  it('rejects bad Base64 with a position', () => {
    expect(() => base64ToBytes('ab!d')).toThrow(/position 3/);
  });
});

describe('base-N encodings', () => {
  it('Base58 matches the Bitcoin alphabet and keeps leading zeros', () => {
    expect(base58Encode(bytes('Hello World!'))).toBe('2NEpo7TZRRrLZSi2U');
    expect(base58Encode(Uint8Array.from([0, 0, 1]))).toBe('112');
    expect(base58Decode('112')).toEqual(Uint8Array.from([0, 0, 1]));
    expect(() => base58Decode('0OIl')).toThrow(/Invalid Base58/);
  });

  it('Base45 matches the RFC 9285 examples', () => {
    expect(base45Encode(bytes('AB'))).toBe('BB8');
    expect(base45Encode(bytes('Hello!!'))).toBe('%69 VD92EX0');
    expect(text(base45Decode('QED8WEX0'))).toBe('ietf!');
    expect(text(base45Decode('HC1:BB8'))).toBe('AB');
  });

  it('Ascii85 and Z85 match the reference vectors', () => {
    expect(ascii85Encode(bytes('Man '), false)).toBe('9jqo^');
    expect(ascii85Encode(bytes('sure.'))).toBe('<~F*2M7/c~>');
    expect(ascii85Encode(new Uint8Array(4), false)).toBe('z');
    expect(text(ascii85Decode('<~F*2M7/c~>'))).toBe('sure.');
    expect(z85Encode(hexToBytes('864FD26FB559F75B'))).toBe('HelloWorld');
    expect(bytesToHex(z85Decode('HelloWorld'))).toBe('864fd26fb559f75b');
  });

  it('round-trips random data through every encoding', () => {
    for (let n = 0; n < 40; n++) {
      const b = Uint8Array.from({ length: n * 4 }, (_, i) => (i * 73 + n * 11) & 0xff);
      expect(base58Decode(base58Encode(b))).toEqual(b);
      expect(base45Decode(base45Encode(b))).toEqual(b);
      expect(ascii85Decode(ascii85Encode(b))).toEqual(b);
      expect(z85Decode(z85Encode(b))).toEqual(b);
      expect(base91Decode(base91Encode(b))).toEqual(b);
      expect(base32Decode(base32Encode(b))).toEqual(b);
      const odd = b.subarray(0, Math.max(0, b.length - 1));
      expect(base91Decode(base91Encode(odd))).toEqual(odd);
      expect(base45Decode(base45Encode(odd))).toEqual(odd);
    }
  });
});

describe('compression', () => {
  itRaw('inflates gzip, zlib and raw deflate from the reference encoders', async () => {
    for (const [k, format] of [['gzip', 'gzip'], ['zlib', 'deflate'], ['raw', 'deflate-raw']] as const) {
      const r = await decompressAuto(base64ToBytes(FX[k]));
      expect(r.format).toBe(format);
      expect(text(r.bytes)).toBe(FX.plain);
    }
  });

  it('round-trips gzip and zlib', async () => {
    const input = bytes('ünïcödé '.repeat(100));
    for (const f of ['gzip', 'deflate'] as const) {
      expect(await decompress(await compress(input, f), f)).toEqual(input);
    }
  });

  it('reports corrupt data', async () => {
    await expect(decompress(Uint8Array.from([0x1f, 0x8b, 8, 0, 1, 2, 3]), 'gzip')).rejects.toThrow(/Not valid gzip/);
  });

  (streamSupported('brotli') ? it : it.skip)('decodes Brotli', async () => {
    expect(text(await decompress(base64ToBytes(FX.brotli), 'brotli'))).toBe(FX.plain);
  });

  it('decodes an LZ4 frame from the lz4 CLI and a raw block', () => {
    const r = lz4Decompress(base64ToBytes(FX.lz4));
    expect(r.container).toBe('frame');
    expect(text(r.bytes)).toBe(FX.plain.repeat(20));
    // token 0x35: 3 literals "abc", match offset 3 length 9
    const block = lz4Decompress(Uint8Array.from([0x35, 0x61, 0x62, 0x63, 0x03, 0x00]));
    expect(block.container).toBe('block');
    expect(text(block.bytes)).toBe('abcabcabcabc');
  });

  it('decodes raw and framed Snappy', () => {
    const raw = Uint8Array.from([0x0c, 0x08, 0x61, 0x62, 0x63, 0x15, 0x03]);
    expect(text(snappyDecompress(raw).bytes)).toBe('abcabcabcabc');
    const framed = Uint8Array.from([0xff, 6, 0, 0, ...bytes('sNaPpY'), 0x00, raw.length + 4, 0, 0, 0, 0, 0, 0, ...raw]);
    expect(text(snappyDecompress(framed).bytes)).toBe('abcabcabcabc');
    expect(() => snappyDecompress(Uint8Array.from([0x05, 0x08, 0x61]))).toThrow();
  });

  it('rejects back-references before the start of the output', () => {
    expect(() => lz4Decompress(Uint8Array.from([0x10, 0x61, 0x05, 0x00]))).toThrow(/before the start/);
  });
});

describe('diagram links, SAML and mail encodings', () => {
  itRaw('decodes PlantUML from the reference encoder and round-trips', async () => {
    expect(await plantumlDecode(FX.puml)).toBe(FX.pumlSrc);
    expect(await plantumlDecode(`https://www.plantuml.com/plantuml/svg/${FX.puml}`)).toBe(FX.pumlSrc);
    expect(await plantumlDecode(await plantumlEncode('@startuml\nA -> B: 你好\n@enduml'))).toBe('@startuml\nA -> B: 你好\n@enduml');
  });

  it('decodes Kroki URLs and round-trips', async () => {
    expect((await krokiDecode(FX.kroki)).source).toBe('digraph G { a -> b }');
    const url = await krokiDecode(`https://kroki.io/graphviz/svg/${FX.kroki}`);
    expect(url).toEqual({ diagramType: 'graphviz', outputFormat: 'svg', source: 'digraph G { a -> b }' });
    expect((await krokiDecode(await krokiEncode('graph TD; A-->B'))).source).toBe('graph TD; A-->B');
  });

  it('decodes and builds mermaid.live links', async () => {
    expect((await mermaidLiveDecode(FX.mermaid)).code).toBe('graph TD\n  A-->B');
    const link = await mermaidLiveEncode('sequenceDiagram\n  A->>B: hi');
    expect(link).toMatch(/^https:\/\/mermaid\.live\/edit#pako:/);
    expect((await mermaidLiveDecode(link)).code).toBe('sequenceDiagram\n  A->>B: hi');
  });

  itRaw('decodes draw.io files and round-trips', async () => {
    const xml = '<mxGraphModel><root><mxCell id="0"/></root></mxGraphModel>';
    expect(await drawioDecode(FX.drawio)).toContain(xml);
    expect(await drawioDecode(await drawioEncode(xml))).toBe(xml);
  });

  itRaw('decodes SAML redirect and POST bindings', async () => {
    const r = await samlDecode(FX.samlRedirect);
    expect(r).toEqual({ parameter: 'SAMLRequest', binding: 'redirect (deflated)', xml: FX.samlXml });
    expect((await samlDecode(FX.samlPost)).xml).toBe(FX.samlXml);
    const enc = await samlEncode(FX.samlXml);
    expect((await samlDecode(`SAMLRequest=${enc.redirect}`)).xml).toBe(FX.samlXml);
  });

  it('decodes quoted-printable and encoded-words from Python', () => {
    expect(quotedPrintableDecode(FX.qp)).toBe('Café — naïve résumé = ok');
    expect(quotedPrintableDecode('soft=\nbreak')).toBe('softbreak');
    expect(encodedWordsDecode(FX.mime)).toBe('Grüße aus München');
    expect(encodedWordsDecode('=?ISO-8859-1?Q?Caf=E9_cr=E8me?= =?UTF-8?B?IQ==?=')).toBe('Café crème!');
  });

  it('round-trips quoted-printable and encoded-words', () => {
    const s = 'Ünïcode line that is quite long so that it must be wrapped at seventy-six characters = ok\nsecond line ';
    const qp = quotedPrintableEncode(s);
    expect(qp.split('\n').every((l) => l.length <= 76)).toBe(true);
    expect(quotedPrintableDecode(qp)).toBe(s);
    const subject = '会议纪要：2026 年第四季度计划 — 请查收附件中的详细内容';
    expect(encodedWordsDecode(encodedWordsEncode(subject))).toBe(subject);
    expect(encodedWordsEncode('plain ascii')).toBe('plain ascii');
  });

  it('decodes source map VLQ', () => {
    expect(vlqDecode('AAgBC')).toEqual([0, 0, 16, 1]);
    expect(vlqDecode('D')).toEqual([-1]);
    expect(vlqDecode(vlqEncode([123456, -98765, 0]))).toEqual([123456, -98765, 0]);
    const map = JSON.stringify({ version: 3, sources: ['a.ts'], names: ['foo'], mappings: 'AAAAA,SAAS;AACA' });
    expect(decodeMappings(map)).toEqual([
      { generatedLine: 1, generatedColumn: 0, source: 'a.ts', originalLine: 1, originalColumn: 0, name: 'foo' },
      { generatedLine: 1, generatedColumn: 9, source: 'a.ts', originalLine: 1, originalColumn: 9 },
      { generatedLine: 2, generatedColumn: 0, source: 'a.ts', originalLine: 2, originalColumn: 9 },
    ]);
  });
});

describe('binary serialization', () => {
  it('keeps big integers exact through JSON', () => {
    const v = fromJson('{"big": 12345678901234567890, "n": -1.5, "b": {"$binary": "AAE="}}');
    expect(toJson(v, 0)).toBe('{"big":12345678901234567890,"n":-1.5,"b":{"$binary":"AAE="}}');
  });

  it('MessagePack decodes the spec examples and round-trips', () => {
    expect(msgpackDecode(hexToBytes('82a16101a162920203'))).toEqual({ a: 1, b: [2, 3] });
    expect(msgpackDecode(hexToBytes('cf ffffffffffffffff'))).toBe(BigInt('18446744073709551615'));
    expect(msgpackDecode(hexToBytes('d3 8000000000000000'))).toBe(BigInt('-9223372036854775808'));
    expect(msgpackDecode(hexToBytes('d6ff 00000000'))).toEqual(new Date(0));
    const v = fromJson('{"s": "ünï", "i": [0, -1, -33, 127, 128, 65535, 65536, -2147483649, 1.5, true, null], "big": 18446744073709551615}');
    expect(toJson(msgpackDecode(msgpackEncode(v)))).toBe(toJson(v));
    expect(() => msgpackDecode(hexToBytes('c1'))).toThrow(/Unknown MessagePack type/);
  });

  it('CBOR decodes RFC 8949 examples and round-trips', () => {
    expect(cborDecode(hexToBytes('a26161016162820203'))).toEqual({ a: 1, b: [2, 3] });
    expect(cborDecode(hexToBytes('1bffffffffffffffff'))).toBe(BigInt('18446744073709551615'));
    expect(cborDecode(hexToBytes('c249010000000000000000'))).toBe(BigInt('18446744073709551616'));
    expect(cborDecode(hexToBytes('3bffffffffffffffff'))).toBe(BigInt('-18446744073709551616'));
    expect(cborDecode(hexToBytes('f97c00'))).toBe(Infinity);
    expect(cborDecode(hexToBytes('f93e00'))).toBe(1.5);
    expect(cborDecode(hexToBytes('9f018202039f0405ffff'))).toEqual([1, [2, 3], [4, 5]]);
    expect(cborDecode(hexToBytes('7f657374726561646d696e67ff'))).toBe('streaming');
    expect(cborDecode(hexToBytes('c074323031332d30332d32315432303a30343a30305a'))).toEqual(new Date('2013-03-21T20:04:00Z'));
    expect(toJson(cborDecode(hexToBytes('a201020304')))).toBe('{\n  "1": 2,\n  "3": 4\n}');
    const v = fromJson('{"x": [1, -1, -1000000, 1.25, "ü", null, true, false], "huge": -18446744073709551617}');
    expect(toJson(cborDecode(cborEncode(v)))).toBe(toJson(v));
  });

  it('BSON decodes MongoDB types and round-trips', () => {
    expect(bsonDecode(hexToBytes('160000000268656c6c6f0006000000776f726c640000'))).toEqual({ hello: 'world' });
    const v = fromJson('{"_id": {"$oid": "507f1f77bcf86cd799439011"}, "n": 5, "big": 9007199254740993, "f": 1.5, "arr": ["a", null, true], "sub": {"x": 1}}');
    const back = bsonDecode(bsonEncode(v));
    expect(toJson(back, 0)).toBe('{"_id":{"$oid":"507f1f77bcf86cd799439011"},"n":5,"big":{"$numberLong":"9007199254740993"},"f":1.5,"arr":["a",null,true],"sub":{"x":1}}');
    expect(() => bsonEncode([1] as never)).toThrow(/object at the top level/);
  });

  it('decodes decimal128', () => {
    const d = (hex: string) => decimal128ToString(hexToBytes(hex).reverse());
    expect(d('30400000000000000000000000000001')).toBe('1');
    expect(d('303C0000000000000000000000000001')).toBe('0.01');
    expect(d('B03C0000000000000000000000003039')).toBe('-123.45');
    expect(d('B03E0000000000000000000000003039')).toBe('-1234.5');
    expect(d('78000000000000000000000000000000')).toBe('Infinity');
  });

  it('decodes protobuf without a schema, including gRPC frames', () => {
    const msg = hexToBytes('089601120774657374696e671a03089601');
    expect(protobufDecode(msg).message).toEqual({ 1: 150, 2: 'testing', 3: { 1: 150 } });
    const framed = new Uint8Array([0, 0, 0, 0, msg.length, ...msg]);
    expect(protobufDecode(framed)).toEqual({ message: { 1: 150, 2: 'testing', 3: { 1: 150 } }, grpc: true });
    expect(protobufDecode(hexToBytes('08011002 0803')).message).toEqual({ 1: [1, 3], 2: 2 });
    expect(() => protobufDecode(hexToBytes('0f'))).toThrow();
  });
});

describe('language serialization viewers', () => {
  it('unserializes PHP arrays, objects and references, keeping key order', () => {
    const v = phpUnserialize('a:3:{i:0;s:6:"héllo";s:3:"obj";O:4:"User":2:{s:4:"name";s:3:"bob";s:6:"\0*\0age";i:30;}i:5;d:1.5;}');
    expect(toJson(v, 0)).toBe('{"0":"héllo","obj":{"__class":"User","name":"bob","age":30},"5":1.5}');
    expect(phpUnserialize('a:2:{i:0;s:1:"a";i:1;s:1:"b";}')).toEqual(['a', 'b']);
    expect(phpUnserialize('a:2:{i:0;a:0:{}i:1;R:2;}')).toEqual([[], []]);
    expect(() => phpUnserialize('a:1:{i:0;s:5:"abc";}')).toThrow(/at byte/);
  });

  it('serializes JSON to PHP and back', () => {
    const json = '{"name": "Zoë", "tags": ["a", "b"], "n": 3, "f": 1.5, "ok": true, "none": null, "user": {"__class": "User", "id": 7}}';
    const php = phpSerialize(fromJson(json));
    expect(php).toContain('s:4:"name";s:4:"Zoë";');
    expect(php).toContain('O:4:"User":1:{s:2:"id";i:7;}');
    expect(toJson(phpUnserialize(php))).toBe(toJson(fromJson(json)));
  });

  it('describes Java serialization streams without loading classes', () => {
    expect(javaDeserializeView(hexToBytes(FX.javaInteger)).contents).toEqual([5]);
    const r = javaDeserializeView(base64ToBytes(FX.javaMap));
    expect(r.classes).toContain('java.util.LinkedHashMap');
    expect(toJson(r.contents[0], 0)).toBe(
      '{"$class":"java.util.LinkedHashMap","entries":{"name":"Ada","age":36,"list":{"$class":"java.util.ArrayList","items":["x",9007199254740992]},' +
        '"bytes":{"$class":"byte[]","hex":"6869"},"date":{"$class":"java.util.Date","value":"1970-01-01T00:00:00.000Z"},' +
        '"unit":{"$enum":"java.util.concurrent.TimeUnit","constant":"SECONDS"}}}',
    );
    expect(() => javaDeserializeView(bytes('nope'))).toThrow(/AC ED/);
  });

  it('disassembles pickles and flags dangerous imports', () => {
    const p = pickleDisassemble(base64ToBytes(FX.pickle));
    expect(p.protocol).toBe(4);
    expect(p.listing).toMatch(/SHORT_BINUNICODE\s+'a'/);
    expect(p.listing).toMatch(/BINFLOAT\s+3\.5/);
    expect(p.dangerous).toEqual([]);
    const evil = pickleDisassemble(base64ToBytes(FX.pickleEvil));
    expect(evil.dangerous).toEqual(['posix.system']);
    const old = pickleDisassemble(base64ToBytes(FX.pickle0));
    expect(old.protocol).toBeNull();
    expect(old.listing).toMatch(/INT\s+1/);
  });

  it('reads Ruby Marshal data', () => {
    const b = base64ToBytes(FX.rails.split('--')[0]);
    expect(rubyMarshalLoad(b)).toEqual({ session_id: 'abc', user: 5 });
  });
});

describe('tokens', () => {
  it('decodes and re-encodes Google Authenticator exports', () => {
    const r = decodeOtpMigration(FX.otp);
    expect(r.batchId).toBe(12345);
    expect(r.accounts).toHaveLength(1);
    expect(r.accounts[0]).toMatchObject({ type: 'totp', name: 'alice@example.com', issuer: 'ACME', algorithm: 'SHA1', digits: 6 });
    expect(r.accounts[0].secret).toBe(base32Encode(Uint8Array.from([...bytes('Hello!'), 0xde, 0xad, 0xbe, 0xef])));
    expect(r.accounts[0].uri).toBe(`otpauth://totp/ACME:alice%40example.com?secret=${r.accounts[0].secret}&issuer=ACME`);
    const again = decodeOtpMigration(encodeOtpMigration(r.accounts.map((a) => a.uri).join('\n')));
    expect(again.accounts.map(({ uri }) => uri)).toEqual(r.accounts.map(({ uri }) => uri));
  });

  it('decodes Flask, Django, Rails and cookie-session cookies', async () => {
    const f = await decodeSessionCookie(FX.flask);
    expect(f.framework).toBe('Flask (itsdangerous)');
    expect(f.payload).toEqual({ user_id: 42, ' t_test': 1, cart: ['a', 'b'] });
    expect(f.issuedAt).toBe('2023-11-14T22:13:20.000Z');
    expect((await decodeSessionCookie(FX.flaskZ)).payload).toEqual({ data: 'x'.repeat(300) });
    const d = await decodeSessionCookie('eyJ1IjoxfQ:1qZ5Xa:abcdefghijklmnopqrstuvwxyz0123456789ABCDE');
    expect(d.framework).toBe('Django (signed cookie)');
    expect(d.payload).toEqual({ u: 1 });
    const r = await decodeSessionCookie(FX.rails);
    expect(r).toMatchObject({ framework: 'Rails (signed cookie)', payload: { session_id: 'abc', user: 5 } });
    const enc = await decodeSessionCookie('abc--def--ghi');
    expect(enc.framework).toBe('Rails (encrypted cookie)');
    const cs = await decodeSessionCookie(bytesToBase64(bytes('{"views":3}')));
    expect(cs.payload).toEqual({ views: 3 });
  });

  it('decodes ASP.NET ViewState and finds the MAC', () => {
    const r = decodeViewState(FX.viewstate);
    expect(r.value).toEqual({ $pair: [{ $pair: ['hello', true] }, 42] });
    expect(r.mac).toBe('000102030405060708090a0b0c0d0e0f10111213');
    expect(r.macAlgorithmGuess).toBe('HMAC-SHA1');
    expect(() => decodeViewState('dDw=')).toThrow(/LosFormatter/);
  });
});

describe('tool registry', () => {
  const top = (input: string) => runDetection(input)[0]?.toolId;

  it('auto-detects each format', () => {
    expect(top(FX.gzip)).toBe('gzip-decompress');
    expect(top(FX.zlib)).toBe('gzip-decompress');
    expect(top(FX.lz4)).toBe('lz4-decompress');
    expect(top(`https://www.plantuml.com/plantuml/svg/${FX.puml}`)).toBe('plantuml-decode');
    expect(top(`https://kroki.io/graphviz/svg/${FX.kroki}`)).toBe('kroki-decode');
    expect(top(FX.mermaid)).toBe('mermaid-live-decode');
    expect(top(FX.drawio)).toBe('drawio-decode');
    expect(top(FX.samlRedirect)).toBe('saml-decode');
    expect(top(FX.samlPost)).toBe('saml-decode');
    expect(top('a:1:{s:1:"a";i:1;}')).toBe('php-unserialize');
    expect(top(FX.javaMap)).toBe('java-serialized-decode');
    expect(top(FX.pickle)).toBe('pickle-disassemble');
    expect(top(FX.otp)).toBe('otp-migration-decode');
    expect(top(FX.flask)).toBe('session-cookie-decode');
    expect(top(FX.rails)).toBe('session-cookie-decode');
    expect(top(FX.viewstate)).toBe('viewstate-decode');
    expect(top('HC1:6BFOXN*TS0BI$ZD4N9:9S6RCVN5+O30K3/XIV0W23NTDE')).toBe('base45-decode');
    expect(top('<~87cURD]i,"Ebo80~>')).toBe('ascii85-decode');
    expect(top(FX.mime)).toBe('mime-header-decode');
    expect(top(FX.qp)).toBe('quoted-printable-decode');
    expect(top('{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA"}')).toBe('sourcemap-decode');
  });

  it('does not claim ordinary input', () => {
    const ours = /decompress|decode|unserialize|disassemble/;
    for (const input of ['hello world', '{"a": 1}', 'SGVsbG8gd29ybGQ=', 'https://example.com/path?q=1', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln', '1234567890']) {
      const hits = runDetection(input).filter((d) => d.confidence >= 0.3 && ours.test(d.toolId) && !['base64-decode', 'url-decode', 'html-decode', 'base32-decode', 'lz-string-decompress', 'jwt-inspector'].includes(d.toolId));
      expect({ input, hits }).toEqual({ input, hits: [] });
    }
  });

  it('runs encoders and decoders end to end', async () => {
    expect((await executeTool('gzip-decompress', FX.gzip)).output).toBe(FX.plain);
    const gz = await executeTool('gzip-compress', 'round trip');
    expect(gz.output).toMatch(/^H4sI/);
    expect((await executeTool('gzip-decompress', gz.output)).output).toBe('round trip');
    expect((await executeTool('zlib-compress', 'x')).output).toMatch(/^eJ/);
    expect((await executeTool('lz4-decompress', FX.lz4)).output).toBe(FX.plain.repeat(20));
    const php = await executeTool('php-unserialize', 'a:1:{s:1:"a";i:1;}');
    expect(php).toEqual({ output: '{\n  "a": 1\n}', outputLanguage: 'json' });
    const mp = await executeTool('msgpack-encode', '{"a": 1}');
    expect(mp.output.split('\n')[0]).toBe('gaFhAQ==');
    expect((await executeTool('msgpack-decode', 'gaFhAQ==')).output).toBe('{\n  "a": 1\n}');
    expect((await executeTool('msgpack-decode', '81 a1 61 01')).output).toBe('{\n  "a": 1\n}');
    expect((await executeTool('pickle-disassemble', FX.pickleEvil)).output).toMatch(/^⚠ DANGEROUS: .*posix\.system/);
    expect((await executeTool('base58-encode', 'Hello World!')).output).toBe('2NEpo7TZRRrLZSi2U');
    expect((await executeTool('base58-decode', '2NEpo7TZRRrLZSi2U')).output).toBe('Hello World!');
    expect((await executeTool('base58-decode', '1112')).output).toMatch(/^Binary data \(4 bytes\)/);
    expect((await executeTool('z85-encode', 'abc')).error).toMatch(/multiple of 4/);
    expect((await executeTool('vlq-encode', '0, 0, 16, 1')).output).toBe('AAgBC');
    expect((await executeTool('sourcemap-decode', 'AAgBC')).output).toBe('[0, 0, 16, 1]');
    expect((await executeTool('mime-header-decode', FX.mime)).output).toBe('Grüße aus München');
    expect((await executeTool('php-serialize', 'a:0:{}')).error).toMatch(/already looks like PHP/);
    expect((await executeTool('java-serialized-decode', 'rO0ABXQABWhlbGxv')).output).toContain('"contents": "hello"');
    expect((await executeTool('otp-migration-decode', 'otpauth-migration://offline?data=')).error).toBeTruthy();
  });
});

describe('landing pages', () => {
  it('have unique slugs and examples that run without errors', async () => {
    const { CODEC_SEO_DATA } = await import('../lib/tools/seo-data-codecs');
    const { TOOL_SEO_DATA } = await import('../lib/tools/seo-data');
    const slugs = TOOL_SEO_DATA.map((t) => t.slug);
    expect(slugs.length).toBe(new Set(slugs).size);
    for (const page of CODEC_SEO_DATA) {
      // Every page carries a long-form article like the LZ-String pages.
      expect({ slug: page.slug, sections: (page.bodySections?.length ?? 0) > 0 }).toEqual({ slug: page.slug, sections: true });
      if (page.id === 'brotli-decompress' && !streamSupported('brotli')) continue;
      const r = await executeTool(page.id, page.exampleInput ?? '');
      expect({ slug: page.slug, error: r.error, empty: !r.output }).toEqual({ slug: page.slug, error: undefined, empty: false });
    }
  });
});
