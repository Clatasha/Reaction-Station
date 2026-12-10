import { open } from "node:fs/promises";

/** Read finalized PCM/float WAV timing without asking Chromium to decode it.
 * Recording sidecars and voice-overs use these formats. Unknown, unfinished or
 * compressed WAVs return null so the ordinary media probe remains the fallback.
 */
export async function readWavDuration(file: string): Promise<number | null> {
	const handle = await open(file, "r").catch(() => null);
	if (!handle) return null;
	try {
		const size = (await handle.stat()).size;
		const header = Buffer.alloc(40);
		if ((await handle.read(header, 0, 12, 0)).bytesRead !== 12) return null;
		const kind = header.toString("ascii", 0, 4);
		if (!["RIFF", "RF64"].includes(kind) || header.toString("ascii", 8, 12) !== "WAVE") return null;
		let byteRate = 0;
		let dataBytes = 0;
		let rf64DataBytes: number | null = null;
		for (let pos = 12, chunks = 0; pos + 8 <= size && chunks < 256; chunks++) {
			if ((await handle.read(header, 0, 8, pos)).bytesRead !== 8) return null;
			const id = header.toString("ascii", 0, 4);
			let length = header.readUInt32LE(4);
			const start = pos + 8;
			if (id === "ds64" && kind === "RF64" && length >= 28) {
				if ((await handle.read(header, 0, 16, start)).bytesRead !== 16) return null;
				const bytes = header.readBigUInt64LE(8);
				if (bytes > BigInt(Number.MAX_SAFE_INTEGER)) return null;
				rf64DataBytes = Number(bytes);
			}
			if (id === "data" && kind === "RF64" && length === 0xffffffff) {
				if (rf64DataBytes === null) return null;
				length = rf64DataBytes;
			}
			if (start + length > size) return null;
			if (id === "fmt ") {
				if (length < 16) return null;
				const read = Math.min(length, 40);
				if ((await handle.read(header, 0, read, start)).bytesRead !== read) return null;
				let format = header.readUInt16LE(0);
				if (format === 0xfffe && length >= 40) format = header.readUInt16LE(24);
				if (format !== 1 && format !== 3) return null;
				byteRate = header.readUInt32LE(8);
				if (byteRate !== header.readUInt32LE(4) * header.readUInt16LE(12)) return null;
			}
			if (id === "data") dataBytes += length;
			pos = start + length + (length % 2);
		}
		return byteRate > 0 && dataBytes > 0 ? dataBytes / byteRate : null;
	} catch {
		return null;
	} finally {
		await handle.close();
	}
}
