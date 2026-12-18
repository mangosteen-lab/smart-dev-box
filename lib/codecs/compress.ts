/**
 * Compression codecs. gzip / zlib / raw deflate (and brotli where the browser
 * supports it) use the built-in Compression Streams API, so there is no
 * dependency. LZ4 and Snappy decoders are small and hand-written.
 */
import { ByteReader, ByteWriter } from './bytes';

export type StreamFormat = 'gzip' | 'deflate' | 'deflate-raw' | 'brotli';

/** Human names: the Compression Streams "deflate" format is zlib. */
export const FORMAT_LABELS: Record<StreamFormat, string> = {
  gzip: 'gzip',
  deflate: 'zlib',
  'deflate-raw': 'raw deflate',
  brotli: 'Brotli',
};

export function streamSupported(format: StreamFormat, compress = false): boolean {
  try {
    if (compress) new CompressionStream(format as CompressionFormat);
    else new DecompressionStream(format as CompressionFormat);
    return true;
  } catch {
    return false;
  }
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const done = writer.write(bytes as BufferSource).then(() => writer.close());
  // A corrupt stream rejects both sides; the reader's error is the one reported.
  done.catch(() => {});
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  let total = 0;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    chunks.push(value);
    total += value.length;
  }
  await done;
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

export async function decompress(bytes: Uint8Array, format: StreamFormat): Promise<Uint8Array> {
  if (!streamSupported(format)) {
    throw new Error(`This browser cannot decompress ${FORMAT_LABELS[format]} yet`);
  }
  try {
    return await pipe(bytes, new DecompressionStream(format as CompressionFormat));
  } catch (err) {
    throw new Error(`Not valid ${FORMAT_LABELS[format]} data${err instanceof Error && err.message ? `: ${err.message}` : ''}`);
  }
}

export async function compress(bytes: Uint8Array, format: StreamFormat): Promise<Uint8Array> {
  if (!streamSupported(format, true)) {
    throw new Error(`This browser cannot compress ${FORMAT_LABELS[format]}`);
  }
  return pipe(bytes, new CompressionStream(format as CompressionFormat));
}

/** Container format from magic bytes, or null for raw deflate / unknown. */
export function sniffStreamFormat(bytes: Uint8Array): StreamFormat | null {
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) return 'gzip';
  if (bytes.length >= 2 && (bytes[0] & 0x0f) === 8 && (bytes[0] >> 4) <= 7 && ((bytes[0] << 8) | bytes[1]) % 31 === 0) {
    return 'deflate';
  }
  return null;
}

/**
 * Tries gzip / zlib by magic bytes, then raw deflate, then brotli.
 * Returns the bytes and the format that worked.
 */
export async function decompressAuto(bytes: Uint8Array): Promise<{ bytes: Uint8Array; format: StreamFormat }> {
  const sniffed = sniffStreamFormat(bytes);
  const order: StreamFormat[] = sniffed ? [sniffed] : ['deflate-raw', 'brotli'];
  let firstError: unknown;
  for (const format of order) {
    if (!streamSupported(format)) continue;
    try {
      return { bytes: await decompress(bytes, format), format };
    } catch (err) {
      firstError ??= err;
    }
  }
  throw firstError instanceof Error ? firstError : new Error('Not gzip, zlib, deflate or Brotli data');
}

// ── LZ4 ─────────────────────────────────────────────────────────────────────

const LZ4_FRAME_MAGIC = 0x184d2204;
const MAX_OUTPUT = 256 * 1024 * 1024;

/** One LZ4 block. `out` collects output so frames can reference earlier blocks. */
function lz4Block(input: Uint8Array, out: ByteWriterLike, limit = MAX_OUTPUT) {
  let i = 0;
  while (i < input.length) {
    const token = input[i++];
    let literals = token >> 4;
    if (literals === 15) {
      let b: number;
      do {
        if (i >= input.length) throw new Error('LZ4: truncated literal length');
        b = input[i++];
        literals += b;
      } while (b === 255);
    }
    if (i + literals > input.length) throw new Error('LZ4: literals run past the end of the block');
    out.push(input.subarray(i, i + literals));
    i += literals;
    if (i >= input.length) break; // last sequence has no match
    if (i + 2 > input.length) throw new Error('LZ4: truncated match offset');
    const offset = input[i] | (input[i + 1] << 8);
    i += 2;
    if (offset === 0) throw new Error('LZ4: zero match offset');
    let matchLen = (token & 15) + 4;
    if ((token & 15) === 15) {
      let b: number;
      do {
        if (i >= input.length) throw new Error('LZ4: truncated match length');
        b = input[i++];
        matchLen += b;
      } while (b === 255);
    }
    out.copyBack(offset, matchLen);
    if (out.length > limit) throw new Error('LZ4: output larger than the declared size');
  }
}

/** Output buffer supporting overlapping back-references. */
class ByteWriterLike {
  buf = new Uint8Array(1024);
  length = 0;

  private grow(n: number) {
    if (this.length + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.length + n) size *= 2;
    if (size > MAX_OUTPUT * 2) throw new Error('Decompressed output is too large');
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }

  push(b: Uint8Array) {
    this.grow(b.length);
    this.buf.set(b, this.length);
    this.length += b.length;
  }

  copyBack(offset: number, len: number) {
    if (offset > this.length) throw new Error(`Back-reference offset ${offset} points before the start of the output`);
    this.grow(len);
    let src = this.length - offset;
    for (let k = 0; k < len; k++) this.buf[this.length++] = this.buf[src++];
  }

  result() {
    return this.buf.slice(0, this.length);
  }
}

/** LZ4 frame format (lz4 CLI, `.lz4` files) or a raw LZ4 block. */
export function lz4Decompress(bytes: Uint8Array): { bytes: Uint8Array; container: 'frame' | 'block' } {
  const r = new ByteReader(bytes);
  if (bytes.length >= 4 && r.u32(true) === LZ4_FRAME_MAGIC) {
    const flg = r.u8();
    const bd = r.u8();
    if (flg >> 6 !== 1) throw new Error('LZ4: unsupported frame version');
    const blockChecksum = !!(flg & 0x10);
    const hasContentSize = !!(flg & 0x08);
    const contentChecksum = !!(flg & 0x04);
    if (flg & 0x01) r.u32(true); // dictionary id
    if (hasContentSize) r.take(8);
    r.u8(); // header checksum
    void bd;
    const out = new ByteWriterLike();
    for (;;) {
      const size = r.u32(true);
      if (size === 0) break; // end mark
      const uncompressed = !!(size & 0x80000000);
      const block = r.take(size & 0x7fffffff);
      if (uncompressed) out.push(block);
      else lz4Block(block, out);
      if (blockChecksum) r.take(4);
    }
    if (contentChecksum) r.take(4);
    return { bytes: out.result(), container: 'frame' };
  }
  const out = new ByteWriterLike();
  lz4Block(bytes, out);
  return { bytes: out.result(), container: 'block' };
}

// ── Snappy ──────────────────────────────────────────────────────────────────

/** Raw Snappy block: varint length, then literal / copy elements. */
function snappyBlock(bytes: Uint8Array): Uint8Array {
  const r = new ByteReader(bytes);
  const expected = r.varintNumber();
  if (expected > MAX_OUTPUT) throw new Error('Snappy: declared size is too large');
  const out = new ByteWriterLike();
  while (r.remaining > 0) {
    const tag = r.u8();
    const type = tag & 3;
    if (type === 0) {
      let len = tag >> 2;
      if (len >= 60) {
        const n = len - 59;
        len = 0;
        for (let k = 0; k < n; k++) len |= r.u8() << (8 * k);
        len >>>= 0;
      }
      out.push(r.take(len + 1));
    } else {
      let len: number;
      let offset: number;
      if (type === 1) {
        len = ((tag >> 2) & 7) + 4;
        offset = ((tag >> 5) << 8) | r.u8();
      } else if (type === 2) {
        len = (tag >> 2) + 1;
        offset = r.u16(true);
      } else {
        len = (tag >> 2) + 1;
        offset = r.u32(true);
      }
      if (offset === 0) throw new Error('Snappy: zero copy offset');
      out.copyBack(offset, len);
    }
    if (out.length > expected) throw new Error('Snappy: output longer than the declared size');
  }
  if (out.length !== expected) throw new Error(`Snappy: expected ${expected} bytes but got ${out.length}`);
  return out.result();
}

/** Snappy framing format (`sNaPpY` stream identifier) or a raw Snappy block. */
export function snappyDecompress(bytes: Uint8Array): { bytes: Uint8Array; container: 'framed' | 'raw' } {
  const isFramed = bytes.length >= 10 && bytes[0] === 0xff && String.fromCharCode(...bytes.subarray(4, 10)) === 'sNaPpY';
  if (!isFramed) return { bytes: snappyBlock(bytes), container: 'raw' };
  const r = new ByteReader(bytes);
  const out = new ByteWriter();
  while (r.remaining > 0) {
    const type = r.u8();
    const len = r.u8() | (r.u8() << 8) | (r.u8() << 16);
    const chunk = r.take(len);
    if (type === 0x00) out.bytes(snappyBlock(chunk.subarray(4))); // skip CRC
    else if (type === 0x01) out.bytes(chunk.subarray(4));
    else if (type === 0xff || (type >= 0x80 && type <= 0xfe)) continue; // stream id, padding, skippable
    else throw new Error(`Snappy: unknown chunk type 0x${type.toString(16)}`);
  }
  return { bytes: out.result(), container: 'framed' };
}
