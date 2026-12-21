import { MAX_DOCX_UNCOMPRESSED_BYTES } from './limits.ts';

export interface ZipCheckResult {
  hasWordDocumentXml: boolean;
  totalUncompressedBytes: number;
}

/**
 * Parses the ZIP central directory directly to verify word/document.xml exists
 * and reject zip bombs whose declared uncompressed size exceeds 50 MB.
 * Throws 'UNSUPPORTED' or 'DAMAGED' coded errors.
 */
export function inspectDocxZip(bytes: Uint8Array): ZipCheckResult {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.byteLength;
  if (len < 22) {
    throw new Error('DAMAGED');
  }

  const maxSearch = Math.min(len, 65557);
  let eocdOffset = -1;
  for (let i = len - 22; i >= len - maxSearch; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('DAMAGED');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  // Refuse Zip64 archives with sentinel values if they exceed safe browser limits.
  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('DAMAGED');
  }

  if (cdOffset + cdSize > len || cdOffset > eocdOffset) {
    throw new Error('DAMAGED');
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  let pos = cdOffset;
  let hasWordDocumentXml = false;
  let totalUncompressedBytes = 0;

  for (let entry = 0; entry < totalEntries; entry++) {
    if (pos + 46 > len) {
      throw new Error('DAMAGED');
    }
    const sig = view.getUint32(pos, true);
    if (sig !== 0x02014b50) {
      throw new Error('DAMAGED');
    }

    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);

    const nextPos = pos + 46 + nameLen + extraLen + commentLen;
    if (nextPos > len) {
      throw new Error('DAMAGED');
    }

    // Check Zip64 extended info extra field (0x0001) when size field is 0xFFFFFFFF.
    if (uncompressedSize === 0xffffffff) {
      let extraPos = pos + 46 + nameLen;
      const extraEnd = extraPos + extraLen;
      let parsedBigSize = false;
      while (extraPos + 4 <= extraEnd) {
        const headerId = view.getUint16(extraPos, true);
        const dataSize = view.getUint16(extraPos + 2, true);
        if (headerId === 0x0001 && dataSize >= 8 && extraPos + 4 + 8 <= extraEnd) {
          const big = view.getBigUint64(extraPos + 4, true);
          if (big > BigInt(MAX_DOCX_UNCOMPRESSED_BYTES)) {
            throw new Error('DAMAGED');
          }
          totalUncompressedBytes += Number(big);
          parsedBigSize = true;
          break;
        }
        extraPos += 4 + dataSize;
      }
      if (!parsedBigSize) {
        throw new Error('DAMAGED');
      }
    } else {
      totalUncompressedBytes += uncompressedSize;
    }

    if (totalUncompressedBytes > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw new Error('DAMAGED');
    }

    const nameBytes = bytes.subarray(pos + 46, pos + 46 + nameLen);
    const entryName = decoder.decode(nameBytes);
    if (entryName === 'word/document.xml') {
      hasWordDocumentXml = true;
    }

    pos = nextPos;
  }

  return { hasWordDocumentXml, totalUncompressedBytes };
}
