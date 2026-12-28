import crypto from 'node:crypto';
import JSZip from 'jszip';
import type { AttachmentItem } from '../src/types/novair.js';

const MAX_EXTRACTED_CHARS = 24000;

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Invalid DOCX archive: word/document.xml missing.');
  }
  const xml = await docFile.async('string');
  const paragraphs = xml.split(/<\/w:p>/g);
  const lines: string[] = [];

  for (const p of paragraphs) {
    const texts = Array.from(p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map((m) => decodeXmlEntities(m[1]));
    const joined = texts.join('').trim();
    if (joined) lines.push(joined);
  }
  return lines.join('\n');
}

async function extractPdfText(buffer: Buffer): Promise<{ text: string; pageCount: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(buffer);
  const doc = await pdfjs.getDocument({ data, useWorkerFetch: false }).promise;
  const pageTexts: string[] = [];
  const maxPages = Math.min(doc.numPages, 40);

  for (let i = 1; i <= maxPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? String(item.str) : ''))
      .filter(Boolean);
    if (strings.length > 0) {
      pageTexts.push(`[Page ${i}]\n${strings.join(' ')}`);
    }
  }

  return {
    text: pageTexts.join('\n\n'),
    pageCount: doc.numPages,
  };
}

export async function parseUploadedAttachment(input: {
  name: string;
  mimeType: string;
  base64Content: string;
}): Promise<AttachmentItem> {
  const cleanName = input.name.replace(/[^\w.\- ()]/g, '_').slice(0, 140) || 'attachment';
  const ext = cleanName.includes('.') ? cleanName.split('.').pop()!.toLowerCase() : 'txt';
  const buffer = Buffer.from(input.base64Content, 'base64');
  const sizeBytes = buffer.byteLength;

  let extractedText = '';
  let pageCount: number | undefined;

  if (ext === 'pdf' || input.mimeType === 'application/pdf') {
    const parsed = await extractPdfText(buffer);
    extractedText = parsed.text;
    pageCount = parsed.pageCount;
  } else if (
    ext === 'docx' ||
    input.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    extractedText = await extractDocxText(buffer);
  } else if (input.mimeType.startsWith('image/')) {
    extractedText = `[Image attached: ${cleanName}, ${Math.round(sizeBytes / 1024)} KB]`;
  } else {
    extractedText = buffer.toString('utf8');
  }

  const trimmed = extractedText.trim();
  const truncated = trimmed.length > MAX_EXTRACTED_CHARS;

  return {
    id: crypto.randomUUID(),
    name: cleanName,
    mimeType: input.mimeType || 'text/plain',
    extension: ext,
    sizeBytes,
    extractedText: truncated ? `${trimmed.slice(0, MAX_EXTRACTED_CHARS)}\n\n[Truncated at ${MAX_EXTRACTED_CHARS} chars]` : trimmed,
    truncated,
    pageCount,
  };
}
