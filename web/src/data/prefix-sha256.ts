const WORD_BYTES = 4;
const BLOCK_BYTES = 64;

function wordView(words: readonly number[]): DataView {
  const view = new DataView(new ArrayBuffer(words.length * WORD_BYTES));
  words.forEach((word, index) => view.setUint32(index * WORD_BYTES, word));
  return view;
}

const ROUND_CONSTANTS = wordView([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const INITIAL_STATE = wordView([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function compress(state: DataView, block: DataView, offset: number, schedule: DataView): void {
  const word = (index: number) => schedule.getInt32(index * WORD_BYTES);
  for (let i = 0; i < 16; i += 1) {
    schedule.setInt32(i * WORD_BYTES, block.getInt32(offset + i * WORD_BYTES));
  }
  for (let i = 16; i < 64; i += 1) {
    const x = word(i - 15);
    const y = word(i - 2);
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    schedule.setInt32(i * WORD_BYTES, word(i - 16) + s0 + word(i - 7) + s1);
  }
  let a = state.getInt32(0);
  let b = state.getInt32(4);
  let c = state.getInt32(8);
  let d = state.getInt32(12);
  let e = state.getInt32(16);
  let f = state.getInt32(20);
  let g = state.getInt32(24);
  let h = state.getInt32(28);
  for (let i = 0; i < 64; i += 1) {
    const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + s1 + ((e & f) ^ (~e & g)) + ROUND_CONSTANTS.getInt32(i * WORD_BYTES) + word(i)) | 0;
    const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  state.setInt32(0, state.getInt32(0) + a);
  state.setInt32(4, state.getInt32(4) + b);
  state.setInt32(8, state.getInt32(8) + c);
  state.setInt32(12, state.getInt32(12) + d);
  state.setInt32(16, state.getInt32(16) + e);
  state.setInt32(20, state.getInt32(20) + f);
  state.setInt32(24, state.getInt32(24) + g);
  state.setInt32(28, state.getInt32(28) + h);
}

/** The parts are UTF-8 encoded separately, so split only between complete Unicode code points. */
export function prefixSha256(prefix: string): (suffix: string) => DataView {
  const encoder = new TextEncoder();
  const schedule = new DataView(new ArrayBuffer(64 * WORD_BYTES));
  const head = encoder.encode(prefix);
  const headView = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const hashedBytes = head.length - (head.length % BLOCK_BYTES);
  const prefixState = new DataView(INITIAL_STATE.buffer.slice(0));
  for (let offset = 0; offset < hashedBytes; offset += BLOCK_BYTES) {
    compress(prefixState, headView, offset, schedule);
  }
  const rest = head.subarray(hashedBytes);
  let padded = new Uint8Array(0);
  let view = new DataView(padded.buffer);

  return (suffix) => {
    const tail = encoder.encode(suffix);
    const used = rest.length + tail.length;
    const size = Math.ceil((used + 9) / BLOCK_BYTES) * BLOCK_BYTES;
    if (padded.length !== size) {
      padded = new Uint8Array(size);
      view = new DataView(padded.buffer);
      padded.set(rest);
    }
    padded.set(tail, rest.length);
    padded.fill(0, used);
    padded[used] = 0x80;
    const bitLength = (head.length + tail.length) * 8;
    view.setUint32(size - 8, Math.floor(bitLength / 0x100000000));
    view.setUint32(size - 4, bitLength);
    const state = new DataView(prefixState.buffer.slice(0));
    for (let offset = 0; offset < size; offset += BLOCK_BYTES) {
      compress(state, view, offset, schedule);
    }
    return state;
  };
}

export function compareDigests(a: DataView, b: DataView): number {
  for (let offset = 0; offset < a.byteLength; offset += WORD_BYTES) {
    const difference = a.getUint32(offset) - b.getUint32(offset);
    if (difference !== 0) return difference;
  }
  return 0;
}
