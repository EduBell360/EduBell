import { Injectable } from "@nestjs/common";
import { Socket } from "node:net";
import { AppConfigService } from "../config/app-config.service";

export interface ScanResult {
  clean: boolean;
  signature: string | null;
}

/// Node-side ClamAV INSTREAM client (brief D12: non-AI processing stays in
/// Node) — the Document Engine pipeline (apps/api/src/uploads) talks to the
/// same clamd instance (CLAMAV_HOST/CLAMAV_PORT, docker-compose.yml) the
/// legacy Python worker's malware_scan.py already uses, but directly over
/// TCP rather than round-tripping through a Python process. Hand-rolled
/// rather than an npm client (no `clamd`/`clamscan` dependency exists in
/// apps/api today) — the INSTREAM protocol is a handful of lines: a
/// "zINSTREAM\0" preamble, length-prefixed chunks, a zero-length
/// terminator, then a single text reply.
@Injectable()
export class ClamAvScannerService {
  constructor(private readonly config: AppConfigService) {}

  async scan(data: Buffer): Promise<ScanResult> {
    const host = this.config.get("CLAMAV_HOST");
    const port = this.config.get("CLAMAV_PORT");
    const response = await this.instream(host, port, data);
    // clamd's INSTREAM reply is a single line: "stream: OK" or
    // "stream: <signature> FOUND" (or "... ERROR" on a malformed stream),
    // terminated by a NUL byte that `.trim()` alone doesn't strip (it only
    // strips whitespace, not \0) — left in place, `text.endsWith("OK")`
    // never matches and every clean scan falls through to the thrown error.
    const text = response
      .toString("utf8")
      .replace(/\0+$/, "")
      .trim();
    if (text.endsWith("OK")) return { clean: true, signature: null };
    const foundMatch = /^stream:\s*(.+)\s+FOUND$/.exec(text);
    if (foundMatch) return { clean: false, signature: foundMatch[1] };
    throw new Error(`ClamAV scan returned an unexpected response: ${text}`);
  }

  private instream(host: string, port: number, data: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const socket = new Socket();
      const chunks: Buffer[] = [];

      socket.once("error", (error) => reject(error));
      socket.connect(port, host, () => {
        socket.write("zINSTREAM\0");
        // ClamAV caps a single INSTREAM chunk size (default 25MB, well above
        // this app's own 20MB upload ceiling) — one chunk per file is fine.
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length, 0);
        socket.write(length);
        socket.write(data);
        socket.write(Buffer.alloc(4)); // zero-length chunk terminates the stream
      });
      socket.on("data", (chunk) => chunks.push(chunk));
      socket.on("close", () => resolve(Buffer.concat(chunks)));
    });
  }
}
