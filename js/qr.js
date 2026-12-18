const PAD_BYTES = [0xEC, 0x11];

// Galois field 2^8 with primitive polynomial 0x11D.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11D;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
}

function glog(value) {
  if (value === 0) throw new Error("glog of zero");
  return LOG[value];
}

function gexp(value) {
  return EXP[value % 255];
}

function gmul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[(LOG[a] + LOG[b]) % 255];
}

function gpow(base, power) {
  if (power === 0) return 1;
  if (base === 0) return 0;
  return EXP[(LOG[base] * power) % 255];
}

function ginverse(value) {
  if (value === 0) throw new Error("inverse of zero");
  return EXP[(255 - LOG[value]) % 255];
}

// Reed-Solomon generator polynomial for a given number of EC bytes.
function rsGeneratorPoly(ecCount) {
  let g = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Uint8Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j += 1) {
      next[j] = gmul(next[j], g[j]);
      next[j + 1] ^= gmul(g[j], gpow(2, i));
    }
    g = next;
  }
  return g;
}

function rsRemainder(data, generator) {
  const result = new Uint8Array([...data]);
  for (let i = 0; i < data.length; i += 1) {
    const coef = result[i];
    if (coef === 0) continue;
    for (let j = 1; j < generator.length; j += 1) {
      result[i + j] ^= gmul(generator[j], coef);
    }
  }
  return result.slice(data.length);
}

// QR Code version metadata (version => [total codewords, EC bytes per block, blocks group 1, group 2, data bytes group1, data bytes group2]).
// EC level L.
const VERSION_TABLE = {
  1: [26, 7, 1, 0, 19, 0],
  2: [44, 10, 1, 0, 34, 0],
  3: [70, 15, 1, 0, 55, 0],
  4: [100, 20, 1, 0, 80, 0],
  5: [134, 26, 1, 0, 108, 0],
  6: [172, 36, 1, 0, 136, 0],
  7: [196, 40, 2, 0, 120, 0],
  8: [242, 48, 2, 0, 164, 0],
  9: [292, 56, 2, 0, 196, 0],
  10: [346, 68, 2, 0, 236, 0]
};

function neededVersion(byteLength) {
  // Mode indicator (4) + character count (8 for byte mode versions 1-9) + terminator/padding overhead.
  for (const [version] of Object.entries(VERSION_TABLE)) {
    const dataBytes = VERSION_TABLE[version][4];
    if (byteLength + 3 <= dataBytes) return Number(version);
  }
  return 10;
}

function stringToBytes(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
    } else if (code < 0xD800 || code >= 0xE000) {
      bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
    } else {
      i += 1;
      const cp = 0x10000 + (((code & 0x3FF) << 10) | (text.charCodeAt(i) & 0x3FF));
      bytes.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
    }
  }
  return new Uint8Array(bytes);
}

function appendDataBits(bits, data) {
  for (const byte of data) {
    for (let b = 7; b >= 0; b -= 1) bits.push((byte >> b) & 1);
  }
  return bits;
}

function appendBits(bits, value, length) {
  for (let i = length - 1; i >= 0; i -= 1) bits.push((value >> i) & 1);
  return bits;
}

function encodeBitStream(text, version) {
  const bytes = stringToBytes(text);
  const bits = [];
  appendBits(bits, 0x4, 4); // byte mode
  appendBits(bits, bytes.length, 8); // char count (valid for versions 1-9)
  appendDataBits(bits, bytes);
  // Terminator: up to four zero bits.
  const capacityBits = VERSION_TABLE[version][4] * 8;
  while (bits.length % 8 !== 0 && bits.length < capacityBits) bits.push(0);
  while (bits.length < capacityBits && bits.length % 8 !== 0) bits.push(0);
  // Pad bytes.
  let padIndex = 0;
  while (bits.length + 8 <= capacityBits) {
    appendBits(bits, PAD_BYTES[padIndex % 2], 8);
    padIndex += 1;
  }
  return bits;
}

function interleaveDataAndEc(codewords, version) {
  const [total, ecCount, blocks1, blocks2, data1, data2] = VERSION_TABLE[version];
  const blocks = [];
  let offset = 0;
  for (let g = 0; g < blocks1 + blocks2; g += 1) {
    const dataLen = g < blocks1 ? data1 : data2;
    const block = codewords.slice(offset, offset + dataLen);
    offset += dataLen;
    const gen = rsGeneratorPoly(ecCount);
    const ec = rsRemainder(block, gen);
    blocks.push({ data: block, ec });
  }
  const result = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i += 1) {
    for (const block of blocks) {
      if (i < block.data.length) result.push(block.data[i]);
    }
  }
  for (const block of blocks) result.push(...block.ec);
  return new Uint8Array(result);
}

function alignmentPositions(version) {
  const table = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]
  };
  return table[version] || [];
}

function matrixSize(version) {
  return 17 + 4 * version;
}

function placeFinder(matrix, size, row, col) {
  for (let i = -1; i <= 7; i += 1) {
    for (let j = -1; j <= 7; j += 1) {
      if (i < 0 || i > 6 || j < 0 || j > 6 ||
          (i === 0 || i === 6 || j === 0 || j === 6) ||
          (i >= 2 && i <= 4 && j >= 2 && j <= 4)) {
        const r = row + i, c = col + j;
        if (r >= 0 && r < size && c >= 0 && c < size) matrix[r][c] = 1;
      } else {
        const r = row + i, c = col + j;
        if (r >= 0 && r < size && c >= 0 && c < size) matrix[r][c] = 0;
      }
    }
  }
  // Separator around finder.
  for (let k = -1; k <= 7; k += 1) {
    const r1 = row + k, c1 = col - 1;
    const r2 = row - 1, c2 = col + k;
    if (r1 >= 0 && r1 < size && c1 >= 0 && c1 < size) matrix[r1][c1] = 0;
    if (r2 >= 0 && r2 < size && c2 >= 0 && c2 < size) matrix[r2][c2] = 0;
  }
}

function placeAlignment(matrix, size, row, col) {
  for (let i = -2; i <= 2; i += 1) {
    for (let j = -2; j <= 2; j += 1) {
      if (i === 0 && j === 0) continue;
      const r = row + i, c = col + j;
      if (r >= 0 && r < size && c >= 0 && c < size) matrix[r][c] = Math.abs(i) === 2 || Math.abs(j) === 2 ? 1 : 0;
    }
  }
  matrix[row][col] = 1;
}

function placeTiming(matrix, size) {
  for (let i = 8; i < size - 8; i += 1) {
    if (matrix[6][i] === undefined) matrix[6][i] = i % 2 === 0 ? 1 : 0;
    if (matrix[i][6] === undefined) matrix[i][6] = i % 2 === 0 ? 1 : 0;
  }
}

function placeReserved(matrix, size) {
  // Version info area for versions >= 7 (not used here), dark module at (4*version+9, 8).
  const darkRow = 4 * 1 + 9; // placeholder, set below per version
  return darkRow;
}

function buildMatrix(version, codewords) {
  const size = matrixSize(version);
  const matrix = Array.from({ length: size }, () => new Uint8Array(size).fill(undefined));

  // Finder patterns + separators.
  placeFinder(matrix, size, 0, 0);
  placeFinder(matrix, size, 0, size - 7);
  placeFinder(matrix, size, size - 7, 0);

  // Alignment patterns.
  for (const row of alignmentPositions(version)) {
    for (const col of alignmentPositions(version)) {
      if (row < 7 || row > size - 8 || col < 7 || col > size - 8) continue;
      if ((row === 6 && col === 6) || (row === 6 && col === size - 7) ||
          (row === size - 7 && col === 6)) continue;
      placeAlignment(matrix, size, row, col);
    }
  }

  // Timing patterns.
  placeTiming(matrix, size);

  // Dark module.
  matrix[4 * version + 9][8] = 1;

  // Fill data in zigzag from bottom-right.
  let bitIndex = 0;
  const total = codewords.length * 8;
  let direction = -1; // up
  let col = size - 1;
  while (col > 0) {
    if (col === 6) col -= 1; // skip timing column
    for (let pass = 0; pass < 2; pass += 1) {
      const rowStart = direction === -1 ? 0 : size - 1;
      const rowEnd = direction === -1 ? size : -1;
      const step = direction === -1 ? 1 : -1;
      let row = rowStart;
      while (row !== rowEnd) {
        if (matrix[row][col] === undefined && matrix[row][col - 1] === undefined) {
          if (bitIndex < total) {
            matrix[row][col] = (codewords[Math.floor(bitIndex / 8)] >> (7 - (bitIndex % 8))) & 1;
            bitIndex += 1;
          } else {
            matrix[row][col] = 0;
          }
          const c2 = col - 1;
          if (bitIndex < total) {
            matrix[row][c2] = (codewords[Math.floor(bitIndex / 8)] >> (7 - (bitIndex % 8))) & 1;
            bitIndex += 1;
          } else {
            matrix[row][c2] = 0;
          }
        }
        row += step;
      }
    }
    col -= 2;
    direction *= -1;
  }

  return matrix;
}

function penalty(matrix, size) {
  let p = 0;
  // Adjacent repeats in rows/cols.
  for (let i = 0; i < size; i += 1) {
    for (const line of [[...matrix[i]], matrix.map((r) => r[i])]) {
      let run = 1;
      for (let j = 1; j < size; j += 1) {
        if (line[j] === line[j - 1]) run += 1;
        else { run = 1; }
        if (run >= 5) p += run === 5 ? 3 : run - 2;
      }
    }
  }
  // 2x2 blocks.
  for (let i = 0; i < size - 1; i += 1) {
    for (let j = 0; j < size - 1; j += 1) {
      const v = matrix[i][j];
      if (v === matrix[i][j + 1] && v === matrix[i + 1][j] && v === matrix[i + 1][j + 1]) p += 3;
    }
  }
  // 1:1:3:1:1 pattern.
  const patterns = [[1, 0, 1, 1, 0, 1], [1, 0, 1, 1, 1, 0], [0, 1, 1, 1, 0, 1], [0, 1, 1, 1, 1, 0]];
  for (let i = 0; i < size; i += 1) {
    for (const line of [[...matrix[i]], matrix.map((r) => r[i])]) {
      for (let j = 0; j <= size - 6; j += 1) {
        const seg = line.slice(j, j + 6);
        for (const pat of patterns) {
          if (seg.every((v, k) => v === pat[k])) p += 40;
        }
      }
    }
  }
  // Dark module proportion.
  let dark = 0;
  for (const row of matrix) for (const v of row) if (v === 1) dark += 1;
  const ratio = dark / (size * size);
  p += Math.abs(Math.floor(ratio * 100 - 50) / 5) * 10;
  return p;
}

function applyMask(matrix, size, pattern) {
  for (let i = 0; i < size; i += 1) {
    for (let j = 0; j < size; j += 1) {
      const cell = matrix[i][j];
      if (cell === undefined || cell === 1) continue;
      let condition = false;
      switch (pattern) {
        case 0: condition = (i + j) % 2 === 0; break;
        case 1: condition = i % 2 === 0; break;
        case 2: condition = j % 3 === 0; break;
        case 3: condition = (i + j) % 3 === 0; break;
        case 4: condition = (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0; break;
        case 5: condition = ((i * j) % 2) + ((i * j) % 3) === 0; break;
        case 6: condition = (((i * j) % 2) + ((i * j) % 3)) % 2 === 0; break;
        case 7: condition = (((i + j) % 2) + ((i * j) % 3)) % 2 === 0; break;
      }
      matrix[i][j] = condition ? 1 : 0;
    }
  }
}

// Format info: 5 data bits + EC, then mask (3 bits) + EC level (2 bits).
const EC_LEVEL_BITS = 1; // Level L = 01
function formatInfoBits(mask) {
  const data = (EC_LEVEL_BITS << 3) | mask;
  let gen = 0x537; // generator for 10-bit format
  let value = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((value >> i) & 1) value ^= gen << (i - 10);
  }
  const ec = value & 0x3FF;
  const combined = (data << 10) | ec;
  const bits = [];
  for (let i = 14; i >= 0; i -= 1) bits.push((combined >> i) & 1);
  return bits;
}

function placeFormatInfo(matrix, size, bits) {
  // Around top-left finder.
  const positions = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8],
    [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]
  ];
  for (let k = 0; k < 15; k += 1) {
    const [r, c] = positions[k];
    matrix[r][c] = bits[k];
  }
  // Bottom-right and top-right.
  for (let k = 0; k < 7; k += 1) matrix[size - 1 - k][8] = bits[k];
  for (let k = 0; k < 7; k += 1) matrix[8][size - 1 - k] = bits[14 - k];
}

function qrMatrix(text) {
  const version = neededVersion(text.length);
  const bits = encodeBitStream(text, version);
  const codewords = interleaveDataAndEc(bitsToBytes(bits), version);
  let best = null;
  for (let mask = 0; mask < 8; mask += 1) {
    const matrix = buildMatrix(version, codewords);
    applyMask(matrix, matrixSize(version), mask);
    const fmt = formatInfoBits(mask);
    placeFormatInfo(matrix, matrixSize(version), fmt);
    const score = penalty(matrix, matrixSize(version));
    if (best === null || score < best.score) best = { score, matrix, version, mask };
  }
  return best.matrix;
}

function bitsToBytes(bits) {
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | (bits[i + j] || 0);
    out.push(byte);
  }
  return new Uint8Array(out);
}

export function qrSvg(text, size = 200) {
  if (!text) text = "";
  const matrix = qrMatrix(text);
  const n = matrix.length;
  const pad = Math.floor(size * 0.05);
  const module = (size - 2 * pad) / n;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`];
  parts.push(`<rect width="100%" height="100%" fill="#ffffff"/>`);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (matrix[i][j] === 1) {
        const x = pad + j * module;
        const y = pad + i * module;
        parts.push(`<rect x="${x.toFixed(3)}" y="${y.toFixed(3)}" width="${module.toFixed(3)}" height="${module.toFixed(3)}" fill="#0b0812"/>`);
      }
    }
  }
  parts.push("</svg>");
  return parts.join("");
}

export function qrDataUrl(text, size = 200) {
  const svg = qrSvg(text, size);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
