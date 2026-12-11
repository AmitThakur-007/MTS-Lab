import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const MIN_COMPRESS_BYTES = 1024;
const MAX_BUFFER_BYTES = 5 * 1024 * 1024;

function isCompressibleContentType(rawType: string | number | string[] | undefined): boolean {
  if (!rawType) return true; // Default when JSON/text is about to be sent without explicit header yet
  const ct = String(rawType).toLowerCase().split(';')[0].trim();
  if (!ct) return true;
  if (
    ct === 'text/event-stream' ||
    ct.startsWith('application/vnd.openxmlformats-') ||
    ct.startsWith('image/') ||
    ct.startsWith('video/') ||
    ct.startsWith('audio/') ||
    ct.startsWith('font/') ||
    ct === 'application/pdf' ||
    ct === 'application/zip' ||
    ct === 'application/gzip' ||
    ct === 'application/octet-stream'
  ) {
    return false;
  }
  if (
    ct.startsWith('text/') ||
    ct === 'application/json' ||
    ct.endsWith('+json') ||
    ct === 'application/javascript' ||
    ct === 'application/xml' ||
    ct.endsWith('+xml') ||
    ct === 'image/svg+xml' ||
    ct === 'application/x-www-form-urlencoded'
  ) {
    return true;
  }
  return false;
}

function chooseEncoding(acceptEncodingHeader: string | string[] | undefined): 'br' | 'gzip' | null {
  const header = Array.isArray(acceptEncodingHeader)
    ? acceptEncodingHeader.join(',').toLowerCase()
    : String(acceptEncodingHeader || '').toLowerCase();
  if (!header) return null;
  if (/\bbr\b/.test(header)) return 'br';
  if (/\bgzip\b/.test(header)) return 'gzip';
  return null;
}

export interface CompressionOptions {
  /** Skip checking process.env.VERCEL — intended only for unit tests. */
  allowUnderVercelEnv?: boolean;
  thresholdBytes?: number;
}

/**
 * Node zlib compression middleware (Brotli & Gzip).
 * Automatically no-ops on Vercel Serverless (`process.env.VERCEL`) so Vercel Edge
 * handles compression without double-compressing payloads.
 */
export function createCompressionMiddleware(options: CompressionOptions = {}) {
  const threshold = options.thresholdBytes ?? MIN_COMPRESS_BYTES;

  return function compressionMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (!options.allowUnderVercelEnv && process.env.VERCEL) {
      return next();
    }

    if (req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }

    const reqPath = req.path || req.url || '';
    if (reqPath.startsWith('/api/events')) {
      return next();
    }

    const encoding = chooseEncoding(req.headers['accept-encoding']);
    if (!encoding) {
      return next();
    }

    res.vary('Accept-Encoding');

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const origWriteHead = res.writeHead.bind(res);

    let passthrough = false;
    let totalBytes = 0;
    const chunks: Buffer[] = [];
    let pendingStatusCode: number | undefined;
    let pendingStatusMessage: string | undefined;

    function shouldSkipCompression(): boolean {
      const status = pendingStatusCode ?? res.statusCode;
      if (status < 200 || status === 204 || status === 304) return true;
      if (res.getHeader('content-encoding')) return true;
      if (!isCompressibleContentType(res.getHeader('content-type'))) return true;
      return false;
    }

    function flushPassthrough() {
      if (passthrough) return;
      passthrough = true;
      if (pendingStatusCode !== undefined) {
        if (pendingStatusMessage !== undefined) {
          (origWriteHead as any)(pendingStatusCode, pendingStatusMessage);
        } else {
          (origWriteHead as any)(pendingStatusCode);
        }
        pendingStatusCode = undefined;
      }
      for (const c of chunks) {
        (origWrite as any)(c);
      }
      chunks.length = 0;
    }

    (res as any).writeHead = function (statusCode: number, reasonOrHeaders?: any, maybeHeaders?: any) {
      if (passthrough) {
        return (origWriteHead as any)(statusCode, reasonOrHeaders, maybeHeaders);
      }
      pendingStatusCode = statusCode;
      let headersObj: Record<string, any> | undefined;
      if (typeof reasonOrHeaders === 'string') {
        pendingStatusMessage = reasonOrHeaders;
        if (maybeHeaders && typeof maybeHeaders === 'object') headersObj = maybeHeaders;
      } else if (reasonOrHeaders && typeof reasonOrHeaders === 'object') {
        headersObj = reasonOrHeaders;
      }
      if (headersObj) {
        for (const [k, v] of Object.entries(headersObj)) {
          if (v !== undefined) res.setHeader(k, v as any);
        }
      }
      if (shouldSkipCompression()) {
        flushPassthrough();
      }
      return res;
    };

    (res as any).write = function (chunk: any, encOrCb?: any, cb?: any): boolean {
      const callback = typeof encOrCb === 'function' ? encOrCb : typeof cb === 'function' ? cb : undefined;
      if (passthrough) {
        return (origWrite as any)(chunk, encOrCb, cb);
      }
      if (shouldSkipCompression()) {
        flushPassthrough();
        return (origWrite as any)(chunk, encOrCb, cb);
      }
      if (chunk !== undefined && chunk !== null) {
        const buf = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(String(chunk), typeof encOrCb === 'string' ? (encOrCb as BufferEncoding) : 'utf8');
        totalBytes += buf.length;
        if (totalBytes > MAX_BUFFER_BYTES) {
          flushPassthrough();
          return (origWrite as any)(buf, callback);
        }
        chunks.push(buf);
      }
      if (callback) callback();
      return true;
    };

    (res as any).end = function (chunk?: any, encOrCb?: any, cb?: any): Response {
      const callback = typeof encOrCb === 'function' ? encOrCb : typeof cb === 'function' ? cb : undefined;
      if (passthrough) {
        return (origEnd as any)(chunk, encOrCb, cb);
      }

      if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
        const buf = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(String(chunk), typeof encOrCb === 'string' ? (encOrCb as BufferEncoding) : 'utf8');
        totalBytes += buf.length;
        chunks.push(buf);
      }

      if (shouldSkipCompression() || totalBytes < threshold || totalBytes > MAX_BUFFER_BYTES) {
        flushPassthrough();
        return (origEnd as any)(undefined, callback);
      }

      const rawBuffer = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, totalBytes);
      chunks.length = 0;

      try {
        const compressed =
          encoding === 'br'
            ? zlib.brotliCompressSync(rawBuffer, {
                params: {
                  [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
                  [zlib.constants.BROTLI_PARAM_SIZE_HINT]: rawBuffer.length,
                },
              })
            : zlib.gzipSync(rawBuffer, { level: 6 });

        if (compressed.length >= rawBuffer.length) {
          if (pendingStatusCode !== undefined) {
            (origWriteHead as any)(pendingStatusCode, pendingStatusMessage);
            pendingStatusCode = undefined;
          }
          return (origEnd as any)(rawBuffer, callback);
        }

        res.removeHeader('Content-Length');
        res.setHeader('Content-Encoding', encoding);
        res.setHeader('Content-Length', String(compressed.length));
        if (pendingStatusCode !== undefined) {
          (origWriteHead as any)(pendingStatusCode, pendingStatusMessage);
          pendingStatusCode = undefined;
        }
        return (origEnd as any)(compressed, callback);
      } catch {
        if (pendingStatusCode !== undefined) {
          (origWriteHead as any)(pendingStatusCode, pendingStatusMessage);
          pendingStatusCode = undefined;
        }
        return (origEnd as any)(rawBuffer, callback);
      }
    };

    return next();
  };
}
