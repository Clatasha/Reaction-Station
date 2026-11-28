import { describe, expect, it } from "vitest";
import type { CompositorClipInput } from "@/native/contracts";
import type { SceneDescription } from "@/native/sceneDescription";
import { selectAudioExport } from "./audioExportSelection";

describe("audio export selection", () => {
	const clips = [{ screenPath: "/screen.mp4", hasAudio: true }] as CompositorClipInput[];
	const mic = {
		groupId: "mic",
		recordingSource: "microphone",
		startSec: 4,
		trimStartSec: 2,
		gainDb: -3,
	};
	const desktop = { groupId: "desktop", recordingSource: "desktop" };
	const music = { groupId: "music", fadeInSec: 2 };
	const scene = { audioTracks: [mic, desktop, music] } as SceneDescription;
	it("keeps the complete mix unchanged", () => {
		expect(selectAudioExport(clips, scene, "mix")).toEqual({ clips, scene });
	});
	it("isolates recorded channels without embedded audio or changing their timing/levels", () => {
		const result = selectAudioExport(clips, scene, "microphone");
		expect(result.scene.audioTracks).toEqual([mic]);
		expect(result.clips[0].hasAudio).toBe(false);
		expect(scene.audioTracks).toHaveLength(3);
		expect(clips[0].hasAudio).toBe(true);
	});
	it("isolates an imported track by group, including split fragments", () => {
		const result = selectAudioExport(
			clips,
			{
				...scene,
				audioTracks: [...scene.audioTracks, music as SceneDescription["audioTracks"][number]],
			},
			"track:music",
		);
		expect(result.scene.audioTracks).toHaveLength(2);
		expect(result.scene.audioTracks.every((track) => track.groupId === "music")).toBe(true);
	});
	it("exports embedded audio without timeline layers", () => {
		const result = selectAudioExport(clips, scene, "embedded");
		expect(result.scene.audioTracks).toEqual([]);
		expect(result.clips[0].hasAudio).toBe(true);
	});
	it("rejects an absent, muted or nonplaying selection", () => {
		expect(() => selectAudioExport(clips, scene, "track:missing")).toThrow(/muted/);
	});
});
