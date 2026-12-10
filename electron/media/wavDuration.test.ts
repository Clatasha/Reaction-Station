import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readWavDuration } from "./wavDuration";

let directory: string;
beforeEach(async () => {
	directory = await fs.mkdtemp(path.join(tmpdir(), "rs-wav-"));
});
afterEach(async () => {
	await fs.rm(directory, { recursive: true, force: true });
});
function chunk(id: string, data: Buffer) {
	const bytes = Buffer.alloc(8 + data.length + (data.length % 2));
	bytes.write(id);
	bytes.writeUInt32LE(data.length, 4);
	data.copy(bytes, 8);
	return bytes;
}
function wave({ rf64 = false, format = 1, truncate = false, extensible = false } = {}) {
	const fmt = Buffer.alloc(extensible ? 40 : 16);
	fmt.writeUInt16LE(extensible ? 0xfffe : format, 0);
	if (extensible) {
		fmt.writeUInt16LE(22, 16);
		fmt.writeUInt16LE(format, 24);
	}
	fmt.writeUInt16LE(2, 2);
	fmt.writeUInt32LE(48000, 4);
	fmt.writeUInt32LE(192000, 8);
	fmt.writeUInt16LE(4, 12);
	fmt.writeUInt16LE(16, 14);
	const data = chunk("data", Buffer.alloc(384000));
	const ds64 = Buffer.alloc(28);
	ds64.writeBigUInt64LE(384000n, 8);
	if (rf64) data.writeUInt32LE(0xffffffff, 4);
	const body = Buffer.concat([
		Buffer.from("WAVE"),
		...(rf64 ? [chunk("ds64", ds64)] : []),
		chunk("JUNK", Buffer.from([1, 2, 3])),
		chunk("fmt ", fmt),
		data,
	]);
	const header = Buffer.alloc(8);
	header.write(rf64 ? "RF64" : "RIFF");
	header.writeUInt32LE(rf64 ? 0xffffffff : body.length, 4);
	const file = Buffer.concat([header, body]);
	return truncate ? file.subarray(0, file.length - 100) : file;
}
async function measure(bytes: Buffer) {
	const file = path.join(directory, "recording.wav");
	await fs.writeFile(file, bytes);
	return readWavDuration(file);
}
describe("recording WAV duration", () => {
	it("measures PCM timing past odd-sized metadata chunks", async () => {
		expect(await measure(wave())).toBe(2);
	});
	it("accepts float and extensible recording headers", async () => {
		expect(await measure(wave({ format: 3 }))).toBe(2);
		expect(await measure(wave({ extensible: true }))).toBe(2);
	});
	it("supports the RF64 data size used for long recordings", async () => {
		expect(await measure(wave({ rf64: true }))).toBe(2);
	});
	it("leaves compressed or unfinished files to the media fallback", async () => {
		expect(await measure(wave({ format: 6 }))).toBeNull();
		expect(await measure(wave({ truncate: true }))).toBeNull();
		expect(await measure(Buffer.from("not a wav"))).toBeNull();
		expect(await readWavDuration(path.join(directory, "missing.wav"))).toBeNull();
	});
});
