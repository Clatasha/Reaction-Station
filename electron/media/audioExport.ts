import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type {
	CompositorClipInput,
	CompositorExportParams,
	CompositorExportResult,
} from "../../src/native/contracts";
import type { ExportJob } from "../ipc/exportJobs";
import type { CompositorViewService } from "../native-bridge/services/compositorViewService";
import { resolveFfmpeg } from "./audioPeaks";

export type AudioFileFormat = "wav" | "m4a";
export function audioExtractionArgs(
	source: string,
	target: string,
	format: AudioFileFormat,
): string[] {
	return [
		"-v",
		"error",
		"-y",
		"-i",
		source,
		"-map",
		"0:a:0",
		"-vn",
		"-c:a",
		format === "wav" ? "pcm_s24le" : "copy",
		...(format === "m4a" ? ["-movflags", "+faststart"] : []),
		target,
	];
}

/** Use the video export's mixer, then extract its audio. Do not introduce a
 * second mixer with different ducking, source clocks, fades or speed handling. */
export function startAudioExport(
	service: Pick<CompositorViewService, "startExportMulti">,
	clips: CompositorClipInput[],
	target: string,
	sceneJson: string,
	params: CompositorExportParams | undefined,
	format: AudioFileFormat,
	progress: (frames: number) => void,
): ExportJob<CompositorExportResult> {
	let cancelled = false;
	let publishing = false;
	let nativeJob: ExportJob<CompositorExportResult | null> | null = null;
	let child: ChildProcess | null = null;
	const checkCancelled = () => {
		if (cancelled) throw new Error("AUDIO_EXPORT_CANCELLED");
	};
	const result = (async () => {
		if (
			!path.isAbsolute(target) ||
			path.extname(target).toLowerCase() !== `.${format}` ||
			!["wav", "m4a"].includes(format)
		) {
			throw new Error("Choose a matching WAV or M4A output file.");
		}
		const ffmpeg = resolveFfmpeg();
		if (!ffmpeg) throw new Error("Audio export requires the packaged media conversion tool.");
		const dir = await fs.mkdtemp(path.join(os.tmpdir(), "reaction-audio-"));
		const staged = path.join(path.dirname(target), `.reaction-audio-${randomUUID()}.${format}`);
		try {
			checkCancelled();
			await fs.mkdir(path.dirname(target), { recursive: true });
			checkCancelled();
			const intermediate = path.join(dir, "mix.mp4");
			nativeJob = service.startExportMulti(
				clips,
				intermediate,
				sceneJson,
				{ ...params, width: 320, height: 180, bitrate: 250_000 },
				progress,
			);
			const stats = await nativeJob.result;
			nativeJob = null;
			checkCancelled();
			if (!stats) throw new Error("Native compositor addon not present.");
			await new Promise<void>((resolve, reject) => {
				let stderr = "";
				child = spawn(ffmpeg, audioExtractionArgs(intermediate, staged, format), {
					windowsHide: true,
					stdio: ["ignore", "ignore", "pipe"],
				});
				child.stderr?.on("data", (data: Buffer) => {
					stderr = (stderr + data.toString()).slice(-2048);
				});
				child.once("error", reject);
				child.once("close", (code) =>
					code === 0
						? resolve()
						: reject(
								new Error(
									cancelled ? "AUDIO_EXPORT_CANCELLED" : `Audio conversion failed: ${stderr}`,
								),
							),
				);
			});
			child = null;
			checkCancelled();
			if ((await fs.stat(staged)).size === 0)
				throw new Error("Audio conversion produced an empty file.");
			checkCancelled();
			publishing = true;
			// Stage beside the destination, preserving any existing output on failure/cancel.
			await fs.rename(staged, target);
			return stats;
		} finally {
			child = null;
			await Promise.all([
				fs.rm(dir, { recursive: true, force: true }),
				fs.rm(staged, { force: true }),
			]);
		}
	})();
	return {
		result,
		cancel: () => {
			if (publishing) return false;
			// If the older addon cannot cancel, keep the export running normally.
			if (nativeJob && !nativeJob.cancel()) return false;
			cancelled = true;
			child?.kill();
			return true;
		},
	};
}
