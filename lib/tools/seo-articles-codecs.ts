/**
 * Long-form article sections for the encode / decode landing pages, keyed by
 * slug. Kept apart from seo-data-codecs.ts so the page metadata stays readable.
 */
import type { ToolSeoData } from './seo-data';

type Sections = NonNullable<ToolSeoData['bodySections']>;

export const CODEC_ARTICLES: Record<string, Sections> = {
  // ── Compression ──────────────────────────────────────────────────────────
  'zlib-decompress': [
    {
      heading: 'What zlib data looks like',
      paragraphs: [
        'A zlib stream is a DEFLATE stream with a 2-byte header in front and a 4-byte Adler-32 checksum at the end. The first byte is almost always 78; the second encodes the compression level and makes the pair divisible by 31. That is why zlib data Base64-encodes to a recognisable prefix: eJ (78 9C, the default level), eN (78 DA, best compression), eF (78 5E) or eAE (78 01, fastest).',
        'Many libraries produce it under different names. Python’s zlib.compress(), PHP’s gzcompress(), Java’s Deflater with default settings, Node’s zlib.deflateSync() and .NET’s ZLibStream all write zlib. PHP’s gzdeflate() writes raw deflate and gzencode() writes gzip; this tool reads all three, so you do not need to remember which is which.',
      ],
    },
    {
      heading: 'Troubleshooting',
      paragraphs: [
        'If you get "Not valid zlib data", the input is usually truncated (common when copying from a log viewer that cuts long lines) or was Base64-encoded twice. Try Base64 Decode first and look at the result: if it starts with eJ again, decode it once more.',
        'When the decompressed bytes are not text, for example a pickled Python object or a protobuf message, the output switches to a hex dump. Copy the Base64 or hex into the matching viewer to read the structure.',
      ],
    },
  ],
  'gzip-compress': [
    {
      heading: 'What goes into a gzip stream',
      paragraphs: [
        'Gzip wraps DEFLATE-compressed data in a 10-byte header (magic bytes 1F 8B, method, flags, modification time, extra flags and an operating system byte) and an 8-byte trailer with a CRC-32 and the uncompressed length. The header is why every gzip Base64 string starts with H4sI.',
        'This tool uses the browser’s built-in CompressionStream. Different gzip implementations can produce different bytes for the same input, because compression level and header fields vary, but every gzip decoder reads the result the same way.',
      ],
    },
    {
      heading: 'When to use gzip rather than another format',
      paragraphs: [
        'Use gzip when the receiver expects it: HTTP Content-Encoding: gzip, .gz files, gzip-compressed Kafka or S3 objects, or a library function named gunzip. If the receiver calls zlib.decompress() or gzuncompress(), use Zlib Compress instead; if it calls inflateRaw() or gzinflate(), use Raw Deflate Compress.',
        'For very short strings gzip can make the data bigger, because the header and trailer add 18 bytes. To pack small JSON objects into a URL, LZ-String Compress usually gives shorter output.',
      ],
    },
  ],
  'zlib-compress': [
    {
      heading: 'zlib in practice',
      paragraphs: [
        'Zlib output is DEFLATE data with a 2-byte header and an Adler-32 checksum. It is the default format of Python’s zlib module, PHP’s gzcompress(), Java’s Deflater and Node’s deflateSync(), so it is the right choice when you are writing a test fixture for code that uses any of those.',
        'Several diagram tools also expect zlib plus Base64: Kroki URLs use zlib with Base64url, and Mermaid Live “pako” links store zlib-compressed JSON. The dedicated Kroki and Mermaid encoders here build those links for you.',
      ],
    },
    {
      heading: 'Reading the output',
      paragraphs: [
        'The result is standard Base64 starting with eJ. If you need URL-safe Base64, replace + with - and / with _ and remove trailing = signs; the decoders on this site accept both forms.',
        'To check the round trip, paste the output into Zlib Decompress. You should get your original text back byte for byte.',
      ],
    },
  ],
  'deflate-compress': [
    {
      heading: 'Raw deflate and where it is required',
      paragraphs: [
        'Raw deflate (RFC 1951) is the compressed stream with no header and no checksum. Formats that add their own framing use it: ZIP entries, PNG chunks (inside zlib), the SAML HTTP-Redirect binding, draw.io diagram files and PlantUML links.',
        'The SAML bindings specification requires raw DEFLATE for SAMLRequest and SAMLResponse in redirect URLs. Sending zlib instead (with the 78 9C header) is a common cause of “unable to inflate” errors at the identity provider.',
      ],
    },
    {
      heading: 'Decoding it again',
      paragraphs: [
        'Raw deflate has no magic number, so a decoder must be told what it is. Gzip Decompress on this site tries raw deflate automatically when the data is neither gzip nor zlib. In PHP use gzinflate(); in Python use zlib.decompress(data, -15); in Node use zlib.inflateRawSync().',
      ],
    },
  ],
  'brotli-decompress': [
    {
      heading: 'About Brotli',
      paragraphs: [
        'Brotli (RFC 7932) is a compression format from Google that combines LZ77, Huffman coding and a built-in dictionary of common web strings. It typically compresses HTML, CSS and JavaScript 15–25% better than gzip, which is why CDNs and servers send it as Content-Encoding: br. WOFF2 web fonts also use Brotli internally.',
        'Unlike gzip and zlib, a Brotli stream has no magic number or header that identifies it. A decoder cannot tell Brotli apart from random bytes until it tries to decompress, so this tool is not suggested automatically. Open it when you know the data is Brotli.',
      ],
    },
    {
      heading: 'Getting Brotli data to paste',
      paragraphs: [
        'Browser dev tools show response bodies already decompressed. To see raw br bytes, capture traffic with a proxy such as mitmproxy or Charles, or export a HAR file and copy the Base64 body of a response whose content-encoding is br. Running curl --compressed decompresses automatically; leave that flag out to keep the raw bytes, and pipe them through base64.',
        'Decoding uses the browser’s native Brotli decoder. If your browser does not support it, the tool says so instead of returning garbage.',
      ],
    },
  ],
  'lz4-decompress': [
    {
      heading: 'LZ4 frames and blocks',
      paragraphs: [
        'LZ4 has two layers. An LZ4 block is the bare compressed data: a sequence of tokens, each with some literal bytes and a back-reference to copy earlier output. The LZ4 frame format wraps blocks with a magic number (04 22 4D 18, which Base64-encodes to BCJNGA), a frame descriptor, optional checksums and an end mark. The lz4 command line tool and most language bindings write frames.',
        'This tool detects the frame magic. Data without it is decoded as one raw block. Some systems add their own header around blocks, such as a length prefix, a checksum or a codec byte. If decoding fails, strip those bytes first.',
      ],
    },
    {
      heading: 'Where LZ4 shows up',
      paragraphs: [
        'Kafka producers configured with compression.type=lz4 write LZ4 frames. Databases and storage engines such as ClickHouse, Cassandra and RocksDB use LZ4 for pages and SSTables, usually with their own framing. The Linux kernel uses it for compressed initramfs images and zram swap.',
        'LZ4 trades compression ratio for speed, so compressed data is often only 2–3 times smaller than the original. If the output looks like binary, the payload may be another format such as Avro or protobuf after decompression.',
      ],
    },
  ],
  'snappy-decompress': [
    {
      heading: 'How Snappy data is laid out',
      paragraphs: [
        'A raw Snappy block starts with the uncompressed length as a varint, followed by elements that are either literals (copy the next N bytes) or copies (repeat bytes from earlier in the output). The framing format adds a stream identifier chunk containing the text sNaPpY, then compressed or uncompressed chunks, each with a masked CRC-32C checksum.',
        'This tool recognises framed streams by their stream identifier and decodes anything else as a raw block. The declared length must match the decoded output, which catches most corrupted or misidentified input.',
      ],
    },
    {
      heading: 'Common sources of Snappy data',
      paragraphs: [
        'Prometheus remote write sends protobuf messages compressed as a raw Snappy block, so decompress here and paste the hex into the Protobuf Decoder. Kafka with compression.type=snappy, LevelDB and Parquet pages also use Snappy, sometimes with their own framing: Hadoop and Kafka’s Java client, for example, use a different block framing from the official framed format.',
      ],
    },
  ],

  // ── Diagram links ────────────────────────────────────────────────────────
  'plantuml-decoder': [
    {
      heading: 'Why decode a PlantUML link?',
      paragraphs: [
        'Teams often paste PlantUML image links into documentation and lose the original .puml file. Because the link itself contains the compressed source, nothing is really lost: decoding it gives you the exact text that produced the image.',
        'Decoding runs locally. The link is never requested, so private diagrams do not reach the PlantUML server.',
      ],
    },
    {
      heading: 'How the encoding works',
      paragraphs: [
        'PlantUML compresses the UTF-8 source with raw deflate, then writes the bytes in groups of three as four characters from its own 64-character alphabet: digits first, then upper-case and lower-case letters, then - and _. It is similar to Base64 but with a different character order and no padding, which is why standard Base64 decoders fail on it.',
        'Links can also start with ~1 (the same deflate encoding, marked explicitly) or ~h (the source written as plain hex). The decoder handles all three, and accepts full URLs for the svg, png, txt and uml endpoints as well as just the encoded part.',
      ],
    },
  ],
  'plantuml-encoder': [
    {
      heading: 'From source to image URL',
      paragraphs: [
        'The encoder compresses your diagram with raw deflate and writes it in PlantUML’s URL-safe alphabet. Add the result to a server endpoint: /svg/ for a scalable image, /png/ for a bitmap, /uml/ to open the online editor. The image is rendered on request, so the link works anywhere an image URL does, including Markdown, Confluence and GitHub issues.',
        'Compressed output varies slightly between zlib implementations, so your string may differ from one produced by the Java library. Both decode to the same source.',
      ],
    },
    {
      heading: 'Privacy and self-hosted servers',
      paragraphs: [
        'Encoding happens in your browser, but opening the generated link sends the diagram to plantuml.com for rendering. For confidential diagrams, swap the host for your own PlantUML server (for example a plantuml/plantuml-server container): the path format is the same.',
        'Very large diagrams make long URLs. Most servers and browsers handle several thousand characters, but some proxies and chat tools truncate long links.',
      ],
    },
  ],
  'kroki-decoder': [
    {
      heading: 'Anatomy of a Kroki URL',
      paragraphs: [
        'A Kroki GET URL has three parts after the host: the diagram type (graphviz, mermaid, plantuml, bpmn, d2 and about twenty others), the output format (svg, png, pdf or txt) and the encoded source. The source is compressed with zlib and encoded as URL-safe Base64, usually starting with eNp.',
        'The decoder reports the type and format along with the source, so you know which syntax you are looking at before editing it.',
      ],
    },
    {
      heading: 'Editing and re-publishing',
      paragraphs: [
        'After editing the source, use Kroki Encoder to build a new link. If you run a private Kroki instance, the same encoding works against your own host.',
        'Decoding is entirely local: the Kroki server is never contacted, which matters if the diagram describes internal systems.',
      ],
    },
  ],
  'kroki-encoder': [
    {
      heading: 'How the encoder picks the diagram type',
      paragraphs: [
        'Kroki needs to know which renderer to use. The encoder guesses from the first line: @startuml means PlantUML, digraph or graph followed by braces means Graphviz, and keywords such as flowchart, sequenceDiagram or erDiagram mean Mermaid. For other syntaxes the link contains a <diagram-type> placeholder; replace it with the type name from the Kroki documentation, such as d2, bpmn or vega.',
        'The encoded part is zlib-compressed Base64url, so it is the same for any diagram type: you can reuse it with a different type or output format by editing the URL.',
      ],
    },
    {
      heading: 'GET links versus POST',
      paragraphs: [
        'GET links are convenient for embedding images, but the whole diagram is in the URL. For very large diagrams, send the source in a POST request body to the Kroki API instead. Encoding itself happens in your browser; the diagram is only sent to Kroki when the link is opened.',
      ],
    },
  ],
  'mermaid-live-decoder': [
    {
      heading: 'What a mermaid.live link contains',
      paragraphs: [
        'When you share from the Mermaid Live Editor, everything after the # is the editor state: a JSON object with the diagram code, the Mermaid configuration (as a JSON string), and editor flags such as autoSync and updateDiagram. Current links compress that JSON with pako (zlib) and mark it pako:; older links use plain Base64 and are marked base64:.',
        'Because the state is in the fragment, it is never sent to the mermaid.live server when the page loads. That makes these links a popular way to share diagrams without an account, and it means the link is the only copy of the diagram.',
      ],
    },
    {
      heading: 'Using the result',
      paragraphs: [
        'The decoder prints the diagram code first, ready to paste into a ```mermaid block in GitHub, GitLab or Notion Markdown. The full editor state follows as a comment, so you can see a custom theme or other configuration the diagram relied on.',
      ],
    },
  ],
  'mermaid-live-encoder': [
    {
      heading: 'How the link is built',
      paragraphs: [
        'The encoder wraps your code in the same JSON state the Mermaid Live Editor uses (code, configuration with the default theme, auto-sync on), compresses it with zlib and appends it to https://mermaid.live/edit#pako:. Opening the link loads the diagram in the editor, where it can be viewed, edited or exported as SVG or PNG.',
        'No server stores the diagram: it lives entirely in the URL fragment. Anyone with the link can see the diagram, and changing the diagram produces a new link.',
      ],
    },
    {
      heading: 'Tips',
      paragraphs: [
        'Check the syntax in the editor after opening the link: the encoder does not validate Mermaid code. For a read-only image instead of an editor, replace /edit with /view, or use Kroki Encoder with the mermaid diagram type.',
      ],
    },
  ],
  'drawio-decoder': [
    {
      heading: 'Compressed and uncompressed draw.io files',
      paragraphs: [
        'A .drawio file is an <mxfile> with one <diagram> element per page. Older versions of draw.io, and files saved with compression turned on, store each page as text that was URL-encoded, compressed with raw deflate and Base64-encoded. Recent versions save plain mxGraphModel XML by default; you can switch with File > Properties > Compressed.',
        'This decoder reverses the three steps for every compressed page and leaves uncompressed pages untouched. The surrounding <mxfile> and <diagram> attributes (page names, ids, modification dates) are kept, so the output is still a valid draw.io file.',
      ],
    },
    {
      heading: 'Why decompress diagrams',
      paragraphs: [
        'Compressed diagrams are opaque to Git: every change shows as one changed line of Base64. Decompressing gives you XML where you can see which cell, label or style changed, and you can search labels with grep or fix a broken reference by hand.',
        'Diagrams exported as PNG or SVG with an embedded copy store the same compressed text in an attribute or text chunk. Extract it and paste it here to recover an editable diagram.',
      ],
    },
  ],
  'drawio-encoder': [
    {
      heading: 'What the encoder produces',
      paragraphs: [
        'Paste an <mxGraphModel> and you get a complete <mxfile> with one compressed page. The XML is URL-encoded, deflated and Base64-encoded exactly as draw.io does, so you can open the file in diagrams.net, the desktop app or the VS Code extension.',
        'Compression is optional: draw.io opens uncompressed XML too. Use it when a tool or wiki plugin expects the compressed form, or to keep large diagrams small.',
      ],
    },
    {
      heading: 'Generating diagrams from code',
      paragraphs: [
        "Because the encoder accepts any mxGraphModel, you can generate diagrams from scripts (an architecture inventory, a dependency graph, a network map), write the XML with a template and compress it here, or reproduce the same steps in your own code: encodeURIComponent, raw deflate and Base64.",
        "To check the result, paste it into draw.io Decoder: you should get your XML back unchanged. Encoding runs in your browser, so internal diagrams never leave your machine.",
      ],
    },
  ],

  // ── SAML ─────────────────────────────────────────────────────────────────
  'saml-decoder': [
    {
      heading: 'What to check in a decoded SAML message',
      paragraphs: [
        'In an AuthnRequest, compare the Issuer with the entity ID your identity provider expects, and check that AssertionConsumerServiceURL and Destination match the URLs registered on both sides. A mismatch in any of the three is the most common reason an IdP rejects a login.',
        'In a Response, look at the StatusCode first: anything other than urn:oasis:names:tc:SAML:2.0:status:Success explains the failure. Then check the assertion’s Conditions (NotBefore and NotOnOrAfter, which fail when server clocks drift), the AudienceRestriction (must equal the service provider’s entity ID), InResponseTo (must match the request ID) and the NameID and attributes your application maps to a user.',
      ],
    },
    {
      heading: 'Bindings and encrypted assertions',
      paragraphs: [
        'With the HTTP-Redirect binding the message travels in the URL, so it is deflated to keep it short and then Base64- and URL-encoded. With the HTTP-POST binding it is posted in a hidden form field and only Base64-encoded. Paste either form, or a whole URL or form body, and the decoder finds the SAMLRequest or SAMLResponse parameter.',
        'If the response contains an EncryptedAssertion, the assertion itself is encrypted for the service provider and cannot be read without its private key. The rest of the response, including the status and issuer, is still visible.',
      ],
    },
  ],
  'saml-encoder': [
    {
      heading: 'Choosing the binding',
      paragraphs: [
        'Use the HTTP-Redirect output when the message goes in a URL: append it as SAMLRequest= (or SAMLResponse=) to the IdP’s single sign-on or logout URL. It is raw-deflated, Base64-encoded and percent-encoded, as the bindings specification requires. Use the HTTP-POST output as the value of a hidden form field: it is only Base64-encoded.',
        'Edit the XML before encoding: give the request a fresh ID, set IssueInstant to the current time, and set Destination to the endpoint you are sending it to. Many IdPs reject stale or replayed IDs.',
      ],
    },
    {
      heading: 'Signing',
      paragraphs: [
        'The encoder does not sign messages. With the Redirect binding, signatures are not inside the XML: the sender signs the query string and adds SigAlg and Signature parameters. With POST, the signature is an XML Signature element inside the message. If your IdP requires signed requests, sign them with your SAML library.',
      ],
    },
  ],

  // ── Language serialization ───────────────────────────────────────────────
  'php-unserialize': [
    {
      heading: 'Reading the serialize() format',
      paragraphs: [
        'Every value starts with a type letter: i:42; is an integer, d:1.5; a float, b:1; a boolean, N; null, s:5:"hello"; a string with its byte length, a:2:{…} an array with its number of elements, and O:4:"User":2:{…} an object with its class name and property count. Arrays alternate keys and values inside the braces.',
        'The converter maps PHP lists (keys 0, 1, 2… in order) to JSON arrays and other arrays to JSON objects, keeping PHP’s key order. Objects get a "__class" key; private properties (stored as \\0Class\\0name) and protected ones (\\0*\\0name) lose their prefixes. References (r: and R:) point back to the value they repeat, and classes implementing Serializable (C:) show their raw payload.',
      ],
    },
    {
      heading: 'Why not just call unserialize()?',
      paragraphs: [
        'Calling unserialize() on untrusted input is a well-known PHP object injection risk: it can instantiate any loaded class and trigger magic methods such as __wakeup() and __destruct(). This tool never runs PHP, so you can inspect suspicious values from logs, cookies or a database safely.',
        'It also helps with broken data. When a search-and-replace on a database dump changes a string’s length (for example a domain migration in WordPress), PHP refuses the whole value. The error here shows the byte position where the declared length stops matching, which tells you which string to fix.',
      ],
    },
  ],
  'php-serialize': [
    {
      heading: 'How JSON maps to PHP',
      paragraphs: [
        'JSON arrays become PHP lists with integer keys 0, 1, 2… JSON objects become associative arrays; keys that look like integers are written as integer keys, as PHP itself would store them. Whole numbers become i:, other numbers d:, true and false become b:1; and b:0;, null becomes N;.',
        'To produce an object, add a "__class" key with the class name. Its other keys become public properties, written as O:4:"User":… in the output.',
      ],
    },
    {
      heading: 'Byte lengths',
      paragraphs: [
        'PHP stores string lengths in bytes, not characters. "Zoë" is 3 characters but 4 bytes in UTF-8, so it is written s:4:"Zoë";. Getting this wrong is the most common reason hand-written serialized data fails to load, and the encoder always counts bytes.',
        'Big integers beyond 64 bits are written as i: with every digit, which PHP turns into a float or rejects depending on the version. Keep IDs that large as strings.',
      ],
    },
  ],
  'java-serialized-object-viewer': [
    {
      heading: 'How the stream is structured',
      paragraphs: [
        'A Java serialization stream starts with AC ED 00 05 and contains a sequence of typed records: class descriptors (name, serialVersionUID, flags and field list), objects (a reference to their class descriptor followed by field values, superclass fields first), strings, arrays, enums and back-references to things already written. Back-references use handles starting at 0x7E0000.',
        'The viewer follows the same rules as ObjectInputStream but builds a JSON description instead of objects. Primitive fields are read according to their declared type; object fields recurse. Data written by a class’s own writeObject() method appears under $writeObject, because its meaning is only known to that class.',
      ],
    },
    {
      heading: 'Security reviews and gadget chains',
      paragraphs: [
        'Deserialization attacks hide in the class list. Payloads built with tools such as ysoserial contain classes from common libraries, such as org.apache.commons.collections.functors.InvokerTransformer, org.springframework.beans.factory.ObjectFactory, com.sun.org.apache.xalan.internal.xsltc.trax.TemplatesImpl or java.lang.reflect.Proxy, that chain together to run commands when the stream is read. The classes array at the top of the output lists every class in the stream for quick review.',
        'If you find serialized Java objects arriving from users in cookies, hidden fields or API parameters, treat it as a vulnerability even if no known gadget is present. Replace native serialization with a data format such as JSON, or use an ObjectInputFilter allow-list.',
      ],
    },
  ],
  'python-pickle-viewer': [
    {
      heading: 'How pickle works and why it is dangerous',
      paragraphs: [
        'A pickle is a small program for a stack machine. Opcodes push values (BININT1, SHORT_BINUNICODE, EMPTY_LIST), build containers (APPENDS, SETITEMS, TUPLE3), store values in a memo (MEMOIZE, BINPUT) and stop at STOP. To rebuild objects, GLOBAL or STACK_GLOBAL imports any module attribute by name and REDUCE calls it with arguments.',
        'That last pair is the problem: a pickle can import os.system and call it with any command, and pickle.loads() will run it. Python’s documentation warns never to unpickle data you do not trust. This viewer only lists the opcodes, the way pickletools.dis does, and never runs them.',
      ],
    },
    {
      heading: 'Reading the listing',
      paragraphs: [
        'Each line shows the byte offset, the opcode and its argument; indentation follows MARK opcodes so nested containers are easy to see. The header lists the protocol and every import the pickle would perform. Ordinary data pickles import nothing or only classes such as collections.OrderedDict, datetime.datetime or your own model classes. Imports from os, subprocess, builtins (eval, exec, getattr), sys, socket and similar modules are flagged as dangerous.',
        'Machine-learning model files often contain pickles: joblib files are pickles, and PyTorch .pt / .pth files are ZIP archives with a data.pkl inside. Extract the pickle, Base64-encode it and paste it here to see what loading the model would import.',
      ],
    },
  ],

  // ── Tokens ───────────────────────────────────────────────────────────────
  'google-authenticator-export-decoder': [
    {
      heading: 'What is inside the export QR code',
      paragraphs: [
        'Google Authenticator’s Transfer accounts feature shows QR codes containing links of the form otpauth-migration://offline?data=…. The data parameter is a Base64-encoded protobuf message (MigrationPayload) with one entry per account: the raw secret bytes, the account name, the issuer, the hash algorithm, the number of digits, the type (TOTP or HOTP) and, for HOTP, the counter.',
        'The decoder turns each entry into a standard otpauth://totp/… URI with the secret in Base32, which almost every authenticator app and password manager can import, either by pasting the URI or by turning it into a QR code with the QR Code generator.',
      ],
    },
    {
      heading: 'Getting the link out of the QR code',
      paragraphs: [
        'Scan the export QR code with any QR reader that shows the raw text instead of opening it, such as your phone’s camera text preview or a desktop QR decoder on a screenshot. Copy the whole otpauth-migration:// link and paste it here. Exports with many accounts are split across several QR codes; decode each one.',
        'The link gives full access to your second factors. Decode it offline if you like (the page works without a network connection), store the resulting secrets only in a password manager, and delete screenshots of the QR codes afterwards.',
      ],
    },
  ],
  'google-authenticator-import-generator': [
    {
      heading: 'How the import link is built',
      paragraphs: [
        'Each otpauth:// URI is converted into an entry of Google Authenticator’s migration protobuf: the Base32 secret is decoded to bytes, and the label, issuer, algorithm, digits, type and counter are copied over. All entries go into one otpauth-migration://offline?data=… link.',
        'Turn the link into a QR code with the QR Code generator and scan it from Google Authenticator’s Transfer accounts > Import accounts screen to add every account at once.',
      ],
    },
    {
      heading: 'Things to check',
      paragraphs: [
        'Each URI needs at least a secret parameter. The issuer comes from the issuer parameter or the part of the label before the colon. Some authenticator apps ignore non-default algorithm and digit settings, so test one account before deleting the originals.',
        'A large number of accounts makes a dense QR code that is hard to scan; split long lists into batches of about ten.',
      ],
    },
  ],
  'session-cookie-decoder': [
    {
      heading: 'Signed is not encrypted',
      paragraphs: [
        'Flask, Django’s signed-cookie session backend, older Rails versions and express cookie-session keep the whole session in the cookie and sign it so the user cannot change it. The signature prevents tampering but does nothing to hide the contents: the payload is just Base64. Anything the app puts in the session (user IDs, roles, flags, sometimes worse) is readable by the user.',
        'Use this decoder to check what an application exposes, or to debug why a session value is not what you expect. Verifying or forging a signature needs the server secret, which this tool never asks for.',
      ],
    },
    {
      heading: 'Formats recognised',
      paragraphs: [
        'Flask (itsdangerous) cookies have three dot-separated parts: the Base64url payload, a timestamp and the signature. A leading dot means the payload is zlib-compressed. Tagged values such as tuples ({" t": […]}) and bytes ({" b": …}) are converted back to plain JSON. Django signed cookies use the same idea with colons and a base62 timestamp.',
        'Signed Rails cookies look like data--digest. The data is JSON in Rails 4.1 and later, or Ruby Marshal in older apps, which is parsed without creating Ruby objects. Rails 5.2 and later encrypt cookies by default (data--iv--tag), and those cannot be read without secret_key_base. Plain Base64 JSON cookies from express cookie-session are decoded too; their signature lives in a separate .sig cookie.',
      ],
    },
  ],
  'viewstate-decoder': [
    {
      heading: 'What ViewState contains',
      paragraphs: [
        'ASP.NET Web Forms serialize control state into the hidden __VIEWSTATE field using ObjectStateFormatter. Values are written as compact tokens: pairs and triplets that mirror the control tree, strings, integers, booleans, arrays, hashtables and type references. A value starting with /wE is the Base64 form of the FF 01 header.',
        'The decoder rebuilds that tree as JSON. Large ViewState usually comes from data-bound grids and lists; seeing which strings repeat is often the fastest way to find which control to set EnableViewState="false" on.',
      ],
    },
    {
      heading: 'MAC, encryption and security',
      paragraphs: [
        'Bytes left after the serialized tree are the message authentication code that stops users from changing ViewState. The decoder shows them and guesses the algorithm from the length (20 bytes for HMAC-SHA1, 32 for HMAC-SHA256). If there are no trailing bytes, the page has EnableViewStateMac turned off, a serious vulnerability on older .NET versions.',
        'A $binaryFormatter entry means part of the state was serialized with BinaryFormatter. Combined with a leaked machine key, that is the basis of known remote-code-execution attacks, so flag it in reviews. Encrypted ViewState (ViewStateEncryptionMode) does not start with /wE and cannot be decoded without the machine key.',
      ],
    },
  ],

  // ── Binary serialization ─────────────────────────────────────────────────
  'messagepack-to-json': [
    {
      heading: 'How MessagePack encodes values',
      paragraphs: [
        'Each MessagePack value starts with a type byte. Small values fit in that byte: 00–7F are positive integers, E0–FF negative integers, A0–BF short strings, 90–9F short arrays and 80–8F small maps. Larger values use a type byte followed by a length or number: CC–CF unsigned integers, D0–D3 signed integers, CA and CB floats, D9–DB strings, C4–C6 binary, DC–DF arrays and maps.',
        'The decoder follows the full specification, including extension types. The timestamp extension (type -1) becomes an ISO date; other extensions appear as {"$ext": type, "data": …}.',
      ],
    },
    {
      heading: 'Reading the JSON output',
      paragraphs: [
        'MessagePack can say things JSON cannot, so a few conventions apply. 64-bit integers keep every digit instead of being rounded. Binary values appear as {"$binary": "<base64>"}. Maps with non-string keys, which are common in msgpack produced by Python or Go, keep their order and print keys as strings.',
        'If the input contains more than one value (a stream of messages), the decoder stops with an "extra bytes" error that gives the position where the first value ends. Split the input there and decode each part.',
      ],
    },
  ],
  'json-to-messagepack': [
    {
      heading: 'What the encoder chooses',
      paragraphs: [
        'Each value is written with the smallest MessagePack type that holds it: integers below 128 take one byte, short strings use the fixstr form, and small arrays and maps use fixarray and fixmap. Integers beyond JavaScript’s safe range are read from the JSON text exactly and written as uint64 or int64. Non-integer numbers are written as 64-bit floats.',
        'Object key order is preserved. Use {"$binary": "<base64>"} to produce a bin value and {"$date": "<ISO time>"} for a timestamp extension.',
      ],
    },
    {
      heading: 'Size comparison',
      paragraphs: [
        'The output shows the byte count, which makes it easy to compare with the JSON size. MessagePack typically saves 15–30% on typical API payloads, mostly by dropping quotes, colons and commas and by storing numbers in binary. Long text strings shrink very little.',
      ],
    },
  ],
  'cbor-to-json': [
    {
      heading: 'CBOR in a nutshell',
      paragraphs: [
        'CBOR (RFC 8949) starts every item with a byte whose top three bits are the major type: 0 unsigned integer, 1 negative integer, 2 byte string, 3 text string, 4 array, 5 map, 6 tag, 7 simple values and floats. The low five bits hold a small value or say how many length bytes follow. Strings, arrays and maps can also be indefinite-length, ending with an FF break byte.',
        'Tags give meaning to the next item. The decoder understands tags 0 and 1 (date-times), 2 and 3 (bignums, shown with full precision) and 55799 (self-described CBOR); other tags appear as {"$tag": n, "value": …}. Half-precision floats are converted correctly.',
      ],
    },
    {
      heading: 'WebAuthn, COSE and IoT',
      paragraphs: [
        'A WebAuthn attestationObject is a CBOR map with fmt, attStmt and authData. Decode it here to see the attestation format and certificate chain; authData is a byte string with its own binary layout, and the credential public key inside it is again CBOR (a COSE_Key map with integer keys such as 1 for key type and 3 for algorithm).',
        'Integer map keys are common in COSE, CWT and CoAP payloads. They are kept in their original order and printed as strings in the JSON output.',
      ],
    },
  ],
  'json-to-cbor': [
    {
      heading: 'Encoding rules',
      paragraphs: [
        'Integers use the shortest head that fits; integers beyond 64 bits become tag 2 or 3 bignums. Non-integer numbers are written as 64-bit floats. Strings are UTF-8 text strings, arrays and objects use definite lengths, and {"$binary": "<base64>"} produces a byte string.',
        'Keys are written in the order they appear in the JSON. RFC 8949’s core deterministic encoding sorts map keys and uses the shortest float form; if you need deterministic CBOR (for signing, for example), sort the keys in your input first.',
      ],
    },
    {
      heading: 'Checking the output',
      paragraphs: [
        "The output shows the CBOR as Base64 and hex with its byte count. Paste the hex into CBOR to JSON to confirm the round trip, or compare it with a reference implementation when writing tests for a CBOR library.",
        "Dates given as {\"$date\": \"\u2026\"} are written with tag 0 (an RFC 3339 string). Everything runs locally, so you can encode payloads that contain keys or personal data.",
      ],
    },
  ],
  'bson-to-json': [
    {
      heading: 'BSON document layout',
      paragraphs: [
        'A BSON document is a 32-bit little-endian length, a list of elements and a terminating zero byte. Each element is a type byte, a null-terminated field name and a value: 01 double, 02 string, 03 embedded document, 04 array, 05 binary, 07 ObjectId, 08 boolean, 09 UTC datetime, 0A null, 10 int32, 12 int64, 13 Decimal128 and a few deprecated types.',
        'The decoder checks every declared length, so truncated or misaligned input fails with an exact position instead of producing a half-decoded document.',
      ],
    },
    {
      heading: 'Extended JSON output',
      paragraphs: [
        'Types without a JSON equivalent use MongoDB Extended JSON: ObjectIds become {"$oid": …}, int64 values outside JavaScript’s safe range become {"$numberLong": …}, Decimal128 becomes {"$numberDecimal": …} with the exact decimal string, and timestamps, regular expressions, MinKey and MaxKey use their $-wrappers. UUID binaries (subtype 4) print as {"$uuid": …}.',
        'mongodump .bson files contain many documents back to back. The decoder reads one document; paste them one at a time, or convert the whole file with bsondump.',
      ],
    },
  ],
  'json-to-bson': [
    {
      heading: 'How types are chosen',
      paragraphs: [
        'BSON documents must be objects, so the input’s top level must be a JSON object. Integers that fit in 32 bits become int32, larger ones int64, and other numbers doubles. Extended JSON wrappers select specific types: {"$oid": "…24 hex digits…"} for ObjectId, {"$numberLong": "…"} for int64, {"$date": "…"} for a UTC datetime and {"$binary": "<base64>"} for generic binary.',
        'The output shows the BSON as Base64 and hex with its length, which is useful for checking MongoDB’s 16 MB document limit or for building test data for a driver. Encoding {"$numberDecimal": …} is not supported yet.',
      ],
    },
    {
      heading: 'Checking the output',
      paragraphs: [
        "Paste the hex into BSON to JSON to confirm the round trip. Numbers that came in as plain JSON integers come back as int32 or int64, depending on their size, which is how MongoDB drivers behave too.",
        "Field order is kept as written. MongoDB treats documents with the same fields in a different order as different values in equality matches on embedded documents, so order can matter for queries.",
      ],
    },
  ],
  'protobuf-decoder': [
    {
      heading: 'Reading protobuf without a schema',
      paragraphs: [
        'Every protobuf field is written as a tag, which combines the field number and a wire type, followed by the value. Wire type 0 is a varint (int32, int64, uint, bool, enum), 1 is 8 bytes (fixed64, sfixed64, double), 2 is length-delimited (string, bytes, nested message, packed repeated field) and 5 is 4 bytes (fixed32, float). The decoder walks the bytes and prints field numbers with values; a field that appears several times becomes an array.',
        'For length-delimited fields it tries a nested message and text, and picks text when the bytes read like words. Fixed-width values are shown both as integers and as floating-point numbers, because the wire format does not say which is meant.',
      ],
    },
    {
      heading: 'Interpreting the numbers',
      paragraphs: [
        'Negative int32 and int64 values are encoded as 10-byte varints, so they appear as large unsigned numbers; values with the top bit set also show their signed int64 reading. sint32 and sint64 use zigzag encoding (1 means -1, 2 means 1, 3 means -2…), which the decoder cannot detect. Packed repeated fields arrive as a single length-delimited value and may display as bytes or as a short string.',
        'gRPC and gRPC-web bodies start with a 5-byte prefix (a compression flag and a 4-byte length). The decoder removes it when the length matches. Compressed messages (flag 1) must be decompressed first, usually with Gzip Decompress.',
      ],
    },
  ],

  // ── Base-N ───────────────────────────────────────────────────────────────
  'base58-decode': [
    {
      heading: 'Why Base58 exists',
      paragraphs: [
        'Base58 was designed for Bitcoin addresses that people copy by hand. Its alphabet is the digits and letters minus 0 (zero), O (capital o), I (capital i) and l (lower-case L), which are easy to confuse, and minus + and /, so a double-click selects the whole string. IPFS CIDv0 hashes (Qm…), Solana addresses and many short-ID libraries use the same alphabet.',
        'Base58 treats the input as one big number and converts it to base 58, so there is no padding and the length depends on the value. Each leading zero byte is written as a leading 1.',
      ],
    },
    {
      heading: 'Base58Check and binary results',
      paragraphs: [
        'Bitcoin addresses and WIF private keys use Base58Check: a version byte, the payload and a 4-byte checksum. This tool decodes the bytes but does not verify the checksum, so the hex dump shows all three parts: the first byte is the version and the last four bytes are the checksum.',
        'If the decoded bytes are text you see the text; otherwise a hex dump with offsets and an ASCII column.',
      ],
    },
  ],
  'base58-encode': [
    {
      heading: 'How encoding works',
      paragraphs: [
        'The UTF-8 bytes of your text are read as a single big-endian number and repeatedly divided by 58; the remainders, mapped through the Bitcoin alphabet, form the output. Leading zero bytes become leading 1 characters so they survive the round trip.',
        'Because the whole input is one number, encoding time grows with the square of the length. Base58 is meant for short values such as keys, hashes and IDs; for large data, use Base64.',
      ],
    },
    {
      heading: 'Base58 versus Base58Check',
      paragraphs: [
        "This tool produces plain Base58. Bitcoin addresses and keys use Base58Check, which adds a version byte in front and the first four bytes of a double SHA-256 hash at the end before encoding. To build one, compute those bytes in your own code; plain Base58 is what IPFS, Solana and most short-ID schemes use.",
        "Decode the output with Base58 Decode to check the round trip. Encoding happens in your browser.",
      ],
    },
  ],
  'base45-decode': [
    {
      heading: 'Base45 and QR codes',
      paragraphs: [
        'QR codes have an alphanumeric mode that stores the digits, upper-case letters and nine symbols (space, $, %, *, +, -, ., / and :) in about 5.5 bits per character, much more efficiently than byte mode. Base45 (RFC 9285) encodes every 2 bytes as 3 characters from exactly that set, so binary data fits into smaller QR codes than with Base64.',
        'The decoder checks each group against the RFC rules and reports invalid characters or impossible values with their position.',
      ],
    },
    {
      heading: 'Decoding health certificates step by step',
      paragraphs: [
        'EU Digital COVID Certificates and similar health passes contain HC1: followed by Base45. The decoded bytes are zlib-compressed (they start with 78), and the decompressed data is a COSE_Sign1 structure in CBOR whose payload is another CBOR map with the holder’s data.',
        'To follow the chain here: decode with this tool, copy the hex into Gzip Decompress, then paste that hex output into CBOR to JSON. Every step runs in your browser, which matters because the certificate contains personal data.',
      ],
    },
  ],
  'base45-encode': [
    {
      heading: 'Encoding rules',
      paragraphs: [
        'Each pair of bytes is read as a number from 0 to 65535 and written as three Base45 digits, least significant first; a final single byte becomes two digits. The output uses only characters that QR alphanumeric mode supports, including space, so keep it unchanged when generating the QR code.',
      ],
    },
    {
      heading: 'Base45 versus Base64 in QR codes',
      paragraphs: [
        "Base64 output contains lower-case letters, so a QR code must use byte mode at 8 bits per character. Base45 output fits alphanumeric mode at about 5.5 bits per character. Even though Base45 makes the text about 50% longer than the binary data, the QR code ends up smaller than with Base64.",
        "Decode the output with Base45 Decode to check the round trip.",
      ],
    },
  ],
  'ascii85-decode': [
    {
      heading: 'How Ascii85 works',
      paragraphs: [
        'Ascii85 reads 4 bytes as a 32-bit number and writes it as 5 characters in base 85, using the characters ! through u. That is 25% overhead, compared with 33% for Base64. A group of four zero bytes may be written as a single z, and the last group is padded during encoding and trimmed again on decoding.',
        'The Adobe variant wraps the data in <~ and ~>. The decoder accepts input with or without the delimiters and ignores line breaks and spaces, which PDF and PostScript writers insert freely.',
      ],
    },
    {
      heading: 'Where you meet it',
      paragraphs: [
        'PDF streams with /Filter /ASCII85Decode store data this way, often combined with FlateDecode: decode here, then paste the hex into Gzip Decompress (raw zlib). PostScript files and Git binary patches use base-85 variants as well; Git’s uses a different alphabet and is not supported.',
      ],
    },
  ],
  'ascii85-encode': [
    {
      heading: 'Output format',
      paragraphs: [
        'Your text is encoded as UTF-8 and written in Adobe Ascii85 with <~ and ~> delimiters. All-zero 4-byte groups are shortened to z. Remove the delimiters if your target, such as Python’s base64.a85decode without adobe=True, does not expect them.',
      ],
    },
    {
      heading: 'Ascii85 versus Base64',
      paragraphs: [
        "Ascii85 turns 4 bytes into 5 characters, about 25% overhead, while Base64 turns 3 bytes into 4, about 33%. The trade-off is the alphabet: Ascii85 uses quotes, backslash and angle brackets, which need escaping in JSON, XML and source code. Use it where its users expect it, such as PDF and PostScript, and Base64 elsewhere.",
        "Decode the output with Ascii85 Decode to check the round trip.",
      ],
    },
  ],
  'z85-decode': [
    {
      heading: 'About Z85',
      paragraphs: [
        'Z85 is the Base85 variant specified by ZeroMQ (RFC 32/Z85). Its alphabet avoids quotes, backslash and other characters that cause trouble in source code, JSON and command lines, so keys can be pasted into config files without escaping. Every 5 characters decode to 4 bytes, and the input length must be a multiple of 5.',
        'ZeroMQ CURVE public and secret keys are 32 bytes, which encode to exactly 40 Z85 characters. Decoding a key gives you its raw bytes as a hex dump.',
      ],
    },
    {
      heading: 'Z85 versus Ascii85',
      paragraphs: [
        "Both encode 4 bytes as 5 characters, but with different alphabets, so their output is not interchangeable. Z85 avoids quotes and backslash and has no z shortcut or delimiters. If decoding fails with an invalid character, the data may be Ascii85: try Ascii85 Decode.",
        "Decoding runs in your browser, so you can inspect CURVE secret keys without sending them anywhere.",
      ],
    },
  ],
  'z85-encode': [
    {
      heading: 'Length requirement',
      paragraphs: [
        'Z85 has no padding: the input must be a multiple of 4 bytes, and the tool tells you the actual byte count if it is not. Remember that non-ASCII characters take several bytes in UTF-8, so "é" counts as 2.',
        'Unlike Ascii85 there is no z shortcut and no delimiter, so the output length is always exactly 5/4 of the input.',
      ],
    },
    {
      heading: 'Encoding ZeroMQ keys',
      paragraphs: [
        "CURVE keys are 32 random bytes and are usually generated by zmq_curve_keypair() already Z85-encoded. To convert a key from hex, decode the hex to bytes in your code first; this tool encodes the UTF-8 bytes of the text you type.",
        "Check the result with Z85 Decode. A 32-byte key always gives 40 characters.",
      ],
    },
  ],
  'base91-decode': [
    {
      heading: 'About basE91',
      paragraphs: [
        'basE91 uses 91 of the 94 printable ASCII characters (all except space, apostrophe, hyphen and backslash). It reads the input as a bit stream and emits two characters for every 13 or 14 bits, which gives about 23% overhead compared with 33% for Base64.',
        'basE91 is not standardised and implementations with other alphabets exist. This tool uses the original alphabet by Joachim Henke, which most libraries and CTF challenges follow.',
      ],
    },
    {
      heading: 'Troubleshooting',
      paragraphs: [
        "An \"invalid basE91 character\" error usually means the data uses another alphabet or is actually Base85 or Base64; try those decoders. Output that is not text is shown as a hex dump, which is common in CTF challenges where basE91 is one layer among several.",
        "Decoding runs entirely in your browser.",
      ],
    },
  ],
  'base91-encode': [
    {
      heading: 'When to use basE91',
      paragraphs: [
        'basE91 is useful where every byte counts and the channel accepts most printable characters: radio and satellite telemetry, embedded protocols and puzzles. It is a poor fit for URLs, JSON and shell commands because its alphabet includes quotes, braces and other characters that need escaping.',
      ],
    },
    {
      heading: 'How the encoder works',
      paragraphs: [
        "The encoder collects input bits and takes 13 bits at a time, or 14 bits when the 13-bit value would be small enough to waste space, then writes the value as two characters in base 91. That variable step is what makes basE91 more compact than fixed-width encodings.",
        "Decode the output with basE91 Decode to check the round trip.",
      ],
    },
  ],

  // ── Mail ─────────────────────────────────────────────────────────────────
  'quoted-printable-decode': [
    {
      heading: 'The quoted-printable rules',
      paragraphs: [
        'Quoted-printable (RFC 2045) keeps printable ASCII as it is and writes every other byte as = followed by two hex digits, so é in UTF-8 becomes =C3=A9 and the equals sign itself becomes =3D. Lines may be at most 76 characters; a line ending in = is a soft line break that the decoder removes to join the line with the next.',
        'Emails use it when the body is mostly ASCII with a few special characters. You can spot it in a raw message by the header Content-Transfer-Encoding: quoted-printable.',
      ],
    },
    {
      heading: 'Charsets',
      paragraphs: [
        'Quoted-printable encodes bytes, not characters: the charset parameter of the part’s Content-Type decides what the bytes mean. This tool decodes the bytes as UTF-8, which covers most modern email. If you see replacement characters, the part probably uses a legacy charset such as ISO-8859-1 or Windows-1252.',
        'HTML email bodies are often quoted-printable too. After decoding, paste the HTML into HTML Preview to see it rendered.',
      ],
    },
  ],
  'quoted-printable-encode': [
    {
      heading: 'What the encoder does',
      paragraphs: [
        'The text is encoded as UTF-8. Printable ASCII characters are kept, = and all non-ASCII bytes become =XX, spaces and tabs at the end of a line are encoded so mail servers cannot strip them, and long lines are wrapped with soft line breaks so no line exceeds 76 characters.',
        'Use the output as a MIME part body with Content-Type: text/plain; charset=UTF-8 and Content-Transfer-Encoding: quoted-printable.',
      ],
    },
    {
      heading: 'Quoted-printable versus Base64',
      paragraphs: [
        "For text that is mostly ASCII, quoted-printable keeps the body readable and only slightly larger. For text that is mostly non-ASCII, such as Chinese, Japanese or Russian, every byte becomes three characters and the result is larger than Base64; mail libraries usually pick Base64 in that case.",
        "Decode the output with Quoted-Printable Decode to check the round trip.",
      ],
    },
  ],
  'mime-encoded-word-decoder': [
    {
      heading: 'Encoded-word syntax',
      paragraphs: [
        'Email headers may only contain ASCII, so RFC 2047 defines encoded-words: =?charset?encoding?text?=. With encoding B the text is Base64; with Q it is quoted-printable where an underscore stands for a space. A long subject is split into several encoded-words separated by whitespace, and that whitespace is dropped when decoding, so the words join back into one string.',
        'Paste a single header or a whole block of headers. Plain text between encoded-words is kept, and each word is decoded with its own charset, including legacy ones such as ISO-8859-1, Windows-1252, GB2312 and Shift_JIS.',
      ],
    },
    {
      heading: 'Attachment file names',
      paragraphs: [
        'Mail clients encode non-ASCII attachment names in two ways: as encoded-words inside filename="…" (which this tool decodes), or with the RFC 2231 syntax filename*=UTF-8\'\'%E6%8A%A5%E5%91%8A.pdf. For the second form, URL Decode the part after the two apostrophes.',
      ],
    },
  ],
  'mime-encoded-word-encoder': [
    {
      heading: 'Encoding rules',
      paragraphs: [
        'Plain ASCII text is returned unchanged, because it needs no encoding. Anything else is encoded as UTF-8 Base64 encoded-words. Each word is kept under the 75-character limit, splitting only between characters, and the words are joined with a line break and a space so the header can be folded correctly.',
        'Use the result directly after Subject: or as the display-name part of a From or To header, for example From: =?UTF-8?B?…?= <user@example.com>.',
      ],
    },
    {
      heading: 'B or Q encoding?',
      paragraphs: [
        "Q encoding keeps ASCII letters readable and is shorter for mostly-English text with a few accents. B encoding is shorter for text that is mostly non-ASCII and is simpler to get right, which is why this tool uses it. Every standards-compliant mail client decodes both.",
        "Check the output with MIME Encoded-Word Decode.",
      ],
    },
  ],

  // ── Source maps ──────────────────────────────────────────────────────────
  'source-map-decoder': [
    {
      heading: 'How mappings are encoded',
      paragraphs: [
        'A version 3 source map has a sources array, a names array and a mappings string. In mappings, semicolons separate lines of the generated file and commas separate segments on a line. Each segment has 1, 4 or 5 numbers: the generated column, then the source index, original line and original column, and optionally a name index.',
        'To keep the string short, every number is relative to the previous segment’s value, and is written in Base64 VLQ. The generated column restarts at zero on each line; the other fields carry on across lines. The decoder adds the deltas back up and prints absolute positions with real file names and identifier names.',
      ],
    },
    {
      heading: 'Debugging with the output',
      paragraphs: [
        'When a stack trace points to the wrong original line, look up the generated line and column from the trace in the output and see which source position it maps to. Missing segments for a range of columns mean the bundler emitted no mapping there, and an error in that range falls back to the nearest earlier segment.',
        'You can also paste a single segment, such as AAgBC, to see its decoded numbers. Indexed source maps with a sections array are not supported; decode each section’s map separately.',
      ],
    },
  ],
  'base64-vlq-encoder': [
    {
      heading: 'How Base64 VLQ works',
      paragraphs: [
        'Each integer is converted to a sign-magnitude form: the absolute value is shifted left by one and the lowest bit holds the sign. The result is split into 5-bit groups, lowest first; every group except the last gets a continuation bit (32), and each 6-bit value is written as a Base64 character. So 0 is A, 1 is C, -1 is D and 16 is gB.',
        'Enter the numbers of one segment, comma- or space-separated, already as deltas from the previous segment. The output is the text that would appear between commas in a mappings string.',
      ],
    },
    {
      heading: 'Worked example',
      paragraphs: [
        "The numbers 0, 0, 16, 1 encode to AAgBC. 0 becomes A twice. 16 is shifted to 32, which needs two 5-bit groups: 0 with the continuation bit (g) and 1 (B). 1 is shifted to 2, which is C. Paste AAgBC into the Source Map Decoder to see the numbers again.",
        "Remember that source maps store deltas: the original line field holds the change from the previous segment, not the line number itself.",
      ],
    },
  ],
};
