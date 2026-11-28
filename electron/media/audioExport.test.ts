import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CompositorExportResult } from "../../src/native/contracts";
import { audioExtractionArgs, startAudioExport } from "./audioExport";

vi.mock("./audioPeaks", () => ({ resolveFfmpeg: () => "/usr/bin/ffmpeg" }));
const directories: string[] = [];
afterEach(async () => {
	await Promise.all(
		directories.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
	);
});
const stats = { frames: 120, wallS: 1, fps: 60, videoDurationS: 2 };
async function directory() {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "audio-export-test-"));
	directories.push(dir);
	return dir;
}

describe("audio exports", () => {
	it("copies AAC into M4A and decodes WAV to PCM without a second lossy encode", () => {
		expect(audioExtractionArgs("in.mp4", "out.m4a", "m4a")).toContain("copy");
		expect(audioExtractionArgs("in.mp4", "out.wav", "wav")).toContain("pcm_s24le");
	});
	it("cancels the native phase, cleans temporary files and preserves an existing destination", async () => {
		const dir = await directory(),
			target = path.join(dir, "mix.wav");
		await fs.writeFile(target, "existing good file");
		let settle: (value: CompositorExportResult) => void = () => {
			/* set by promise */
		};
		const cancel = vi.fn(() => true);
		const service = {
			startExportMulti: vi.fn((_clips: unknown, _target: string) => ({
				cancel,
				result: new Promise<CompositorExportResult>((resolve) => {
					settle = resolve;
				}),
			})),
		};
		const job = startAudioExport(service, [], target, "{}", {}, "wav", vi.fn());
		const rejected = expect(job.result).rejects.toThrow("AUDIO_EXPORT_CANCELLED");
		await vi.waitFor(() => expect(service.startExportMulti).toHaveBeenCalledOnce());
		const intermediate = service.startExportMulti.mock.calls[0]?.[1];
		expect(job.cancel()).toBe(true);
		settle(stats);
		await rejected;
		expect(cancel).toHaveBeenCalledOnce();
		expect(await fs.readFile(target, "utf8")).toBe("existing good file");
		expect(await fs.readdir(dir)).toEqual(["mix.wav"]);
		if (typeof intermediate === "string")
			expect(existsSync(path.dirname(intermediate))).toBe(false);
	});
	it.skipIf(!existsSync("/usr/bin/ffmpeg"))(
		"writes playable WAV and M4A with the rendered duration and no video",
		async () => {
			const dir = await directory();
			for (const format of ["wav", "m4a"] as const) {
				const target = path.join(dir, `mix.${format}`);
				const service = {
					startExportMulti: vi.fn((_clips, intermediate: string) => {
						execFileSync("/usr/bin/ffmpeg", [
							"-v",
							"error",
							"-y",
							"-f",
							"lavfi",
							"-i",
							"color=black:s=64x36:r=60:d=2",
							"-f",
							"lavfi",
							"-i",
							"sine=frequency=440:sample_rate=48000:duration=2",
							"-c:v",
							"mpeg4",
							"-c:a",
							"aac",
							intermediate,
						]);
						return { cancel: () => true, result: Promise.resolve(stats) };
					}),
				};
				await expect(
					startAudioExport(
						service,
						[],
						target,
						"{}",
						{ fps: 60, audioBitrate: 320000 },
						format,
						vi.fn(),
					).result,
				).resolves.toEqual(stats);
				const probe = JSON.parse(
					execFileSync(
						"/usr/bin/ffprobe",
						["-v", "error", "-show_streams", "-of", "json", target],
						{ encoding: "utf8" },
					),
				) as { streams: { codec_type: string; duration: string }[] };
				expect(probe.streams).toHaveLength(1);
				expect(probe.streams[0].codec_type).toBe("audio");
				expect(Number(probe.streams[0].duration)).toBeCloseTo(2, 1);
				expect(await fs.readdir(dir)).not.toContain("mix.mp4");
			}
		},
	);
});

it.skipIf(!existsSync("/usr/bin/ffmpeg"))(
	"leaves the destination intact if conversion fails",
	async () => {
		const dir = await directory(),
			target = path.join(dir, "mix.wav");
		await fs.writeFile(target, "previous export");
		const service = {
			startExportMulti: vi.fn((_clips: unknown, intermediate: string) => ({
				cancel: () => true,
				result: fs.writeFile(intermediate, "invalid media").then(() => stats),
			})),
		};
		await expect(
			startAudioExport(service, [], target, "{}", {}, "wav", vi.fn()).result,
		).rejects.toThrow(/Audio conversion failed/);
		expect(await fs.readFile(target, "utf8")).toBe("previous export");
		expect(await fs.readdir(dir)).toEqual(["mix.wav"]);
	},
);
