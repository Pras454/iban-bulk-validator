import { readFileSync, writeSync } from 'node:fs';

// Bulk IBAN mod-97 validator: one candidate per line in, "<CC> VALID|INVALID" out.
// Single byte-level pass over stdin; no string splitting, no regex, no BigInt.
const buf = readFileSync(0);
const n = buf.length;

// Count lines (LF-terminated; a trailing LF starts no further line).
let lines = 0;
for (let i = buf.indexOf(10); i !== -1; i = buf.indexOf(10, i + 1)) lines++;
if (n > 0 && buf[n - 1] !== 10) lines++;

const out = Buffer.alloc(lines * 11);
let o = 0;

// Per-byte tables: class (0 other, 1 letter, 2 digit), mod-97 multiplier and addend
// for the rearranged sequence (digit d -> *10+d, letter value v=10..35 -> *100+v).
const cls = new Uint8Array(256);
const mul = new Uint8Array(256);
const add = new Uint8Array(256);
for (let c = 48; c <= 57; c++) { cls[c] = 2; mul[c] = 10; add[c] = c - 48; }
for (let c = 65; c <= 90; c++) { cls[c] = 1; mul[c] = 100; add[c] = c - 55; }
for (let c = 97; c <= 122; c++) { cls[c] = 1; mul[c] = 100; add[c] = c - 87; }

const head = new Uint8Array(4); // first 4 stripped bytes, uppercased

let i = 0;
while (i < n) {
  let len = 0;        // stripped length
  let ok = true;      // pattern [A-Z]{2}[0-9]{2}[A-Z0-9]+ so far
  let rem = 0;        // mod-97 over stripped chars from position 4 onward
  let c0 = 0, c1 = 0; // first two stripped bytes, uppercased (0 = absent)

  while (i < n) {
    let b = buf[i++];
    if (b === 10) break;
    if (b === 32) continue;
    if (b >= 97 && b <= 122) b -= 32;
    const k = cls[b];
    if (len < 4) head[len] = b;
    if (len === 0) c0 = b;
    else if (len === 1) c1 = b;
    if (ok) {
      if (len < 2) { if (k !== 1) ok = false; }
      else if (len < 4) { if (k !== 2) ok = false; }
      else if (k === 0 || len > 34) ok = false; // >34 chars can never be valid: stop mod work
      else rem = (rem * mul[b] + add[b]) % 97;
    }
    len++;
  }

  const ccOk = cls[c0] === 1 && cls[c1] === 1;
  let valid = false;
  if (ok && len >= 15 && len <= 34) {
    // Append the first 4 chars to the rearranged sequence.
    for (let j = 0; j < 4; j++) {
      const b = head[j];
      rem = (rem * mul[b] + add[b]) % 97;
    }
    valid = rem === 1;
  }

  out[o++] = ccOk ? c0 : 88; // 'X'
  out[o++] = ccOk ? c1 : 88;
  out[o++] = 32;
  if (valid) {
    out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
  } else {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68;
  }
  out[o++] = 10;
}

writeSync(1, out.subarray(0, o));
