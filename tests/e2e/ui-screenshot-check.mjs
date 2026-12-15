/**
 * Independent screenshot completeness check.
 *
 * The checker is deliberately strict: it knows the 19 console pages and the three viewports,
 * requires the report to contain exactly those 57 page×viewport groups, validates every PNG by
 * verifying CRCs, inflating IDAT, checking every scanline filter byte and comparing the decoded
 * dimensions with the page metrics, and rejects cross-page duplicate images. Missing pages,
 * truncated or corrupt images, duplicate files and a report that claims an incomplete run are
 * all failures with a non-zero exit code.
 *
 * Usage:
 *   node tests/e2e/ui-screenshot-check.mjs --out docs/ui/evidence/final [--require-57]
 *
 * `--require-57` is retained as an accepted compatibility flag; the expected page list is
 * always enforced now.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { inflateSync } from 'node:zlib';

const EXPECTED_PAGES = [
  'Overview',
  'Network',
  'Agents',
  'Deliverables',
  'Planning',
  'PlanCanvas',
  'Tasks',
  'Workflows',
  'Canvas',
  'Approvals',
  'DeliveryApproval',
  'Promotion',
  'Publication',
  'Communications',
  'Theater',
  'Runtime',
  'Events',
  'Results',
  'Foundry',
];
const EXPECTED_VIEWPORTS = ['desktop', 'tablet', 'phone'];
const EXPECTED_KEYS = EXPECTED_VIEWPORTS.flatMap((viewport) =>
  EXPECTED_PAGES.map((page) => `${viewport}/${page}`),
);
const EXPECTED_GROUP_COUNT = EXPECTED_KEYS.length;

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
if (outIndex === -1 || args[outIndex + 1] === undefined) {
  console.error('Usage: node tests/e2e/ui-screenshot-check.mjs --out <dir> [--require-57]');
  process.exit(2);
}
const outDir = path.resolve(process.cwd(), args[outIndex + 1]);

const errors = [];
let report;
try {
  report = JSON.parse(readFileSync(path.join(outDir, 'report.json'), 'utf8'));
} catch (error) {
  console.log(
    JSON.stringify(
      {
        outDir,
        expectedGroups: EXPECTED_GROUP_COUNT,
        groups: 0,
        imagesChecked: 0,
        imagesDecoded: 0,
        errors: [`report.json could not be read: ${error instanceof Error ? error.message : String(error)}`],
        ok: false,
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

const pages = report.pages !== null && typeof report.pages === 'object' ? report.pages : {};
const capturedKeys = Object.keys(pages);
const capturedSet = new Set(capturedKeys);
const expectedSet = new Set(EXPECTED_KEYS);
const missingKeys = EXPECTED_KEYS.filter((key) => !capturedSet.has(key));
const extraKeys = capturedKeys.filter((key) => !expectedSet.has(key));
if (capturedKeys.length !== EXPECTED_GROUP_COUNT) {
  errors.push(`expected ${EXPECTED_GROUP_COUNT} page×viewport groups, found ${capturedKeys.length}`);
}
for (const key of missingKeys) errors.push(`missing page×viewport group: ${key}`);
for (const key of extraKeys) errors.push(`unexpected page×viewport group: ${key}`);

if (Array.isArray(report.expectedPages)) {
  const declared = [...report.expectedPages].sort();
  if (JSON.stringify(declared) !== JSON.stringify([...EXPECTED_PAGES].sort())) {
    errors.push(`report.expectedPages does not list the 19 expected pages: ${declared.join(', ')}`);
  }
} else {
  errors.push('report.expectedPages is missing; cannot confirm the expected page list');
}
if (Array.isArray(report.unknownPages) && report.unknownPages.length > 0) {
  errors.push(`report has unknown pages: ${report.unknownPages.join(', ')}`);
}

const summary = report.screenshotSummary !== null && typeof report.screenshotSummary === 'object' ? report.screenshotSummary : {};
if (summary.complete !== true) errors.push('report.screenshotSummary.complete is not true');
if (summary.expectedGroups !== EXPECTED_GROUP_COUNT) {
  errors.push(`report expects ${String(summary.expectedGroups)} groups instead of ${EXPECTED_GROUP_COUNT}`);
}
if (summary.capturedGroups !== EXPECTED_GROUP_COUNT) {
  errors.push(`report captured ${String(summary.capturedGroups)} groups instead of ${EXPECTED_GROUP_COUNT}`);
}
if (summary.checkedGroups !== undefined && summary.checkedGroups !== EXPECTED_GROUP_COUNT) {
  errors.push(`report checked ${String(summary.checkedGroups)} groups instead of ${EXPECTED_GROUP_COUNT}`);
}
if (summary.verifiedGroups !== undefined && summary.verifiedGroups !== EXPECTED_GROUP_COUNT) {
  errors.push(`report verified ${String(summary.verifiedGroups)} groups instead of ${EXPECTED_GROUP_COUNT}`);
}
if (Array.isArray(summary.missing) && summary.missing.length > 0) {
  errors.push(`report lists missing screenshots: ${summary.missing.join(', ')}`);
}
if (Array.isArray(summary.mismatches) && summary.mismatches.length > 0) {
  errors.push(`report lists screenshot mismatches: ${summary.mismatches.join(', ')}`);
}
if (Array.isArray(report.failures) && report.failures.length > 0) {
  errors.push(`report contains ${report.failures.length} assertion failure(s)`);
}
if (report.failure) errors.push(`report.failure is set: ${String(report.failure)}`);

// --- Real PNG decoding -----------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) !== 0 ? (0xedb88320 ^ (value >>> 1)) : value >>> 1;
  }
  CRC_TABLE[index] = value >>> 0;
}
const crc32 = (buffer) => {
  let value = 0xffffffff;
  for (const byte of buffer) {
    value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
};

function decodePng(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buffer.length < signature.length || !buffer.subarray(0, 8).equals(signature)) {
    throw new Error('invalid PNG signature');
  }
  let offset = 8;
  let header = null;
  let sawIend = false;
  let chunkIndex = 0;
  const idat = [];
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) throw new Error('truncated chunk header');
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const crcEnd = dataEnd + 4;
    if (crcEnd > buffer.length) throw new Error(`truncated ${type} chunk`);
    const storedCrc = buffer.readUInt32BE(dataEnd);
    const computedCrc = crc32(buffer.subarray(offset + 4, dataEnd));
    if (storedCrc !== computedCrc) throw new Error(`CRC mismatch in ${type} chunk`);
    if (chunkIndex === 0 && type !== 'IHDR') throw new Error('IHDR is not the first chunk');
    if (type === 'IHDR') {
      if (header !== null) throw new Error('duplicate IHDR');
      if (length !== 13) throw new Error('IHDR has an invalid length');
      header = {
        width: buffer.readUInt32BE(dataStart),
        height: buffer.readUInt32BE(dataStart + 4),
        bitDepth: buffer[dataStart + 8],
        colorType: buffer[dataStart + 9],
        compression: buffer[dataStart + 10],
        filter: buffer[dataStart + 11],
        interlace: buffer[dataStart + 12],
      };
    } else if (type === 'IDAT') {
      idat.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      if (length !== 0) throw new Error('IEND is not empty');
      sawIend = true;
      offset = crcEnd;
      break;
    }
    offset = crcEnd;
    chunkIndex += 1;
  }
  if (header === null) throw new Error('IHDR is missing');
  if (!sawIend) throw new Error('IEND is missing (truncated image)');
  if (offset !== buffer.length) throw new Error('trailing bytes after IEND');
  if (header.width === 0 || header.height === 0) throw new Error('IHDR has a zero dimension');
  if (header.compression !== 0 || header.filter !== 0) throw new Error('unsupported PNG compression/filter method');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header.colorType];
  if (channels === undefined) throw new Error(`unsupported PNG colour type ${String(header.colorType)}`);
  if (![1, 2, 4, 8, 16].includes(header.bitDepth)) {
    throw new Error(`unsupported PNG bit depth ${String(header.bitDepth)}`);
  }
  if (header.interlace !== 0) throw new Error('interlaced PNGs are not supported by this checker');
  if (idat.length === 0) throw new Error('IDAT is missing');
  const rowLength = Math.ceil((header.width * channels * header.bitDepth) / 8);
  const expectedLength = (rowLength + 1) * header.height;
  let inflated;
  try {
    inflated = inflateSync(Buffer.concat(idat), { maxOutputLength: expectedLength + 64 });
  } catch (error) {
    throw new Error(`IDAT cannot be inflated: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
  if (inflated.length !== expectedLength) {
    throw new Error(`decoded pixel data length ${inflated.length} != expected ${expectedLength}`);
  }
  for (let row = 0; row < header.height; row += 1) {
    const filterType = inflated[row * (rowLength + 1)];
    if (filterType > 4) throw new Error(`invalid scanline filter byte ${String(filterType)} at row ${row}`);
  }
  return { width: header.width, height: header.height, bytesDecoded: inflated.length };
}

// --- Per-group image and identity checks -----------------------------------
const fileHashes = new Map();
const imageHashes = new Set();
const seenPaths = new Set();
let imagesDecoded = 0;
const imagesChecked = EXPECTED_GROUP_COUNT * 2;
const decodedDims = new Map();

for (const key of EXPECTED_KEYS) {
  const [viewport, pageName] = key.split('/');
  const entry = pages[key];
  if (entry === undefined || entry === null || typeof entry !== 'object') continue;
  if (entry.page !== pageName || entry.viewportName !== viewport) {
    errors.push(
      `${key}: page identity mismatch (report says page=${String(entry.page)}, viewport=${String(entry.viewportName)})`,
    );
  }
  const expectedDimensions = {
    viewport: { width: entry.viewport?.width, height: entry.viewport?.height },
    full: { width: entry.scrollWidth, height: entry.scrollHeight },
  };
  for (const [kind, suffix] of [['viewport', ''], ['full', '.full']]) {
    const file = path.join(outDir, viewport, `${pageName}${suffix}.png`);
    if (seenPaths.has(file)) errors.push(`${key}: duplicate file reference ${file}`);
    seenPaths.add(file);
    if (!existsSync(file)) {
      errors.push(`${key} ${kind}: missing ${file}`);
      continue;
    }
    let buffer;
    try {
      buffer = readFileSync(file);
      const decoded = decodePng(buffer);
      imagesDecoded += 1;
      decodedDims.set(`${key}${suffix}`, { width: decoded.width, height: decoded.height });
      const expected = expectedDimensions[kind];
      if (decoded.width !== expected.width || decoded.height !== expected.height) {
        errors.push(
          `${key} ${kind}: decoded image is ${decoded.width}x${decoded.height}, page metrics are ${String(expected.width)}x${String(expected.height)}`,
        );
      }
      if (entry.screenshots?.[kind]?.ok !== true) {
        errors.push(`${key} ${kind}: report screenshot record is not marked ok`);
      }
    } catch (error) {
      errors.push(`${key} ${kind}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const hash = createHash('sha256').update(buffer).digest('hex');
    imageHashes.add(hash);
    fileHashes.set(`${viewport}:${kind}:${hash}`, [...(fileHashes.get(`${viewport}:${kind}:${hash}`) ?? []), pageName]);
  }
}

const duplicates = [];
for (const [identity, pageNames] of fileHashes.entries()) {
  if (pageNames.length > 1) {
    const [viewport, kind] = identity.split(':');
    duplicates.push({ viewport, kind, pages: [...new Set(pageNames)].sort() });
    errors.push(`${viewport} ${kind}: identical image content used for different pages: ${pageNames.join(', ')}`);
  }
}

const tallPages = [];
for (const [key, dims] of decodedDims.entries()) {
  if (!key.endsWith('.full')) continue;
  const entry = pages[key.slice(0, -'.full'.length)];
  if (entry !== undefined && entry.scrollHeight > 12000) {
    tallPages.push({
      key: key.slice(0, -'.full'.length),
      pageHeight: entry.scrollHeight,
      fullImageHeight: dims.height,
      fullImageWidth: dims.width,
    });
  }
}

const result = {
  outDir,
  expectedGroups: EXPECTED_GROUP_COUNT,
  expectedPages: EXPECTED_PAGES,
  groups: capturedKeys.length,
  imagesChecked,
  imagesDecoded,
  uniqueImageHashes: imageHashes.size,
  duplicates,
  tallPagesOver12000: tallPages,
  failures: Array.isArray(report.failures) ? report.failures.length : null,
  errors,
  ok: errors.length === 0,
};
console.log(JSON.stringify(result, null, 2));
if (errors.length > 0) process.exitCode = 1;
