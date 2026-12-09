/**
 * Royal Wood Chess - Zero-Dependency ISO/IEC 18004 QR Code Generator
 * Supports Byte mode (UTF-8), Versions 1-10, Error Correction Level M (up to 213 bytes).
 * Universal module: works in Browser (window.QRCodeGen) and Node.js (module.exports).
 */
(function (root) {
  'use strict';

  // GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  // ISO/IEC 18004 Version 1..10 table for Error Correction Level M
  // [version, ecPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW, alignmentCoords]
  const VERSION_M = [
    null,
    [1,  10, 1, 16, 0,  0, []],
    [2,  16, 1, 28, 0,  0, [6, 18]],
    [3,  26, 1, 44, 0,  0, [6, 22]],
    [4,  18, 2, 32, 0,  0, [6, 26]],
    [5,  24, 2, 43, 0,  0, [6, 30]],
    [6,  16, 4, 27, 0,  0, [6, 34]],
    [7,  18, 4, 31, 0,  0, [6, 22, 38]],
    [8,  22, 2, 38, 2, 39, [6, 24, 42]],
    [9,  22, 3, 36, 2, 37, [6, 26, 46]],
    [10, 26, 4, 43, 1, 44, [6, 28, 50]]
  ];

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return bytes;
  }

  function chooseVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const [, , g1B, g1D, g2B, g2D] = VERSION_M[v];
      const totalDataCW = g1B * g1D + g2B * g2D;
      const countBits = v >= 10 ? 16 : 8;
      const neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= totalDataCW * 8) return v;
    }
    throw new Error('Text too long for QR Version 1-10 (M)');
  }

  function buildDataCodewords(bytes, version) {
    const [, , g1B, g1D, g2B, g2D] = VERSION_M[version];
    const totalDataCW = g1B * g1D + g2B * g2D;
    const totalBits = totalDataCW * 8;
    const bits = [];

    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    };

    // Byte mode indicator (0100)
    pushBits(0b0100, 4);
    // Character count indicator
    pushBits(bytes.length, version >= 10 ? 16 : 8);
    // Data bytes
    for (const b of bytes) pushBits(b, 8);

    // Terminator (up to 4 zero bits)
    const term = Math.min(4, totalBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);

    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let val = 0;
      for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
      codewords.push(val);
    }

    // Pad codewords alternating 0xEC, 0x11
    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (codewords.length < totalDataCW) {
      codewords.push(pads[padIdx]);
      padIdx ^= 1;
    }

    return codewords;
  }

  function interleaveBlocks(dataCW, version) {
    const [, ecPerBlock, g1B, g1D, g2B, g2D] = VERSION_M[version];
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;

    for (let i = 0; i < g1B; i++) {
      const blk = dataCW.slice(offset, offset + g1D);
      offset += g1D;
      dataBlocks.push(blk);
      ecBlocks.push(Array.from(rsComputeRemainder(blk, ecPerBlock)));
    }
    for (let i = 0; i < g2B; i++) {
      const blk = dataCW.slice(offset, offset + g2D);
      offset += g2D;
      dataBlocks.push(blk);
      ecBlocks.push(Array.from(rsComputeRemainder(blk, ecPerBlock)));
    }

    const result = [];
    const maxDataLen = Math.max(g1D, g2D);
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) {
        if (i < blk.length) result.push(blk[i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const ec of ecBlocks) {
        result.push(ec[i]);
      }
    }
    return result;
  }

  function computeFormatBits(mask) {
    // EC Level M = 00
    const data = (0b00 << 3) | mask;
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function computeVersionBits(version) {
    let rem = version << 12;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (version << 12) | rem;
  }

  function createFunctionMatrix(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    };

    const drawFinder = (tr, tc) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = tr + dr;
          const c = tc + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
          const dark = dist !== 2 && dist !== 4;
          setFunc(r, c, dark);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const alignCoords = VERSION_M[version][6];
    for (const r of alignCoords) {
      for (const c of alignCoords) {
        if (isFunc[r][c]) continue; // Skip corners overlapping finder patterns
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(r + dr, c + dc, dist !== 1);
          }
        }
      }
    }

    // Reserve format info strips
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (let i = size - 8; i < size; i++) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }

    // Fixed dark module
    setFunc(size - 8, 8, true);

    // Version info (V7+)
    if (version >= 7) {
      const vBits = computeVersionBits(version);
      for (let i = 0; i < 18; i++) {
        const dark = Boolean((vBits >>> i) & 1);
        const a = Math.floor(i / 3);
        const b = size - 11 + (i % 3);
        setFunc(a, b, dark);
        setFunc(b, a, dark);
      }
    }

    return { size, modules, isFunc };
  }

  function applyFormatInfo(modules, size, mask) {
    const bits = computeFormatBits(mask);
    const bit = (pos) => (bits >>> pos) & 1;

    // First copy around top-left finder (ISO/IEC 18004 Figure 25: MSB b14 -> LSB b0)
    modules[8][0] = bit(14);
    modules[8][1] = bit(13);
    modules[8][2] = bit(12);
    modules[8][3] = bit(11);
    modules[8][4] = bit(10);
    modules[8][5] = bit(9);
    modules[8][7] = bit(8);
    modules[8][8] = bit(7);
    modules[7][8] = bit(6);
    modules[5][8] = bit(5);
    modules[4][8] = bit(4);
    modules[3][8] = bit(3);
    modules[2][8] = bit(2);
    modules[1][8] = bit(1);
    modules[0][8] = bit(0);

    // Second copy along bottom-left (b14..b8) and top-right (b7..b0)
    for (let i = 0; i < 7; i++) {
      modules[size - 1 - i][8] = bit(14 - i);
    }
    modules[size - 8][8] = 1; // Fixed dark module
    for (let i = 0; i < 8; i++) {
      modules[8][size - 8 + i] = bit(7 - i);
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function computePenalty(modules, size) {
    let penalty = 0;
    // Rule 1: runs of 5+ same-color modules in rows & cols
    for (let r = 0; r < size; r++) {
      let runColor = modules[r][0];
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        if (modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c++) {
      let runColor = modules[0][c];
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }

    // Rule 4: dark/light balance
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r][c]) dark++;
      }
    }
    const pct = (dark * 100) / (size * size);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    penalty += k * 10;

    return penalty;
  }

  function encode(text) {
    const bytes = toUtf8Bytes(String(text));
    const version = chooseVersion(bytes.length);
    const dataCW = buildDataCodewords(bytes, version);
    const fullCW = interleaveBlocks(dataCW, version);

    const { size, modules: baseModules, isFunc } = createFunctionMatrix(version);

    // Place codewords in zigzag order from bottom-right upward/downward
    let bitIdx = 0;
    const totalBits = fullCW.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // Skip vertical timing column
      const upward = ((right + 1) & 2) === 0;
      for (let vert = 0; vert < size; vert++) {
        const r = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (!isFunc[r][c]) {
            let dark = 0;
            if (bitIdx < totalBits) {
              dark = (fullCW[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            baseModules[r][c] = dark;
          }
        }
      }
    }

    // Evaluate all 8 masks and pick the lowest penalty
    let bestMask = 0;
    let bestPenalty = Infinity;
    let bestMatrix = null;

    for (let mask = 0; mask < 8; mask++) {
      const candidate = baseModules.map((row) => new Uint8Array(row));
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && maskBit(mask, r, c)) {
            candidate[r][c] ^= 1;
          }
        }
      }
      applyFormatInfo(candidate, size, mask);
      const pen = computePenalty(candidate, size);
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestMask = mask;
        bestMatrix = candidate;
      }
    }

    return { version, size, mask: bestMask, modules: bestMatrix };
  }

  function toSVG(text, options = {}) {
    const {
      quietZone = 4,
      darkColor = '#1b120b',
      lightColor = '#ffffff',
      className = 'qr-svg'
    } = options;

    const { size, modules } = encode(text);
    const fullSize = size + quietZone * 2;
    let paths = '';

    for (let r = 0; r < size; r++) {
      let c = 0;
      while (c < size) {
        if (modules[r][c]) {
          const start = c;
          while (c < size && modules[r][c]) c++;
          const width = c - start;
          paths += `M${start + quietZone},${r + quietZone}h${width}v1h-${width}z`;
        } else {
          c++;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fullSize} ${fullSize}" shape-rendering="crispEdges" class="${className}" role="img" aria-label="QR Code"><rect width="100%" height="100%" fill="${lightColor}"/><path d="${paths}" fill="${darkColor}"/></svg>`;
  }

  const QRCodeGen = { encode, toSVG, _rsComputeRemainder: rsComputeRemainder };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = QRCodeGen;
  }
  if (typeof root !== 'undefined') {
    root.QRCodeGen = QRCodeGen;
  }
})(typeof window !== 'undefined' ? window : globalThis);
