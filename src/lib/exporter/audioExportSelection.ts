import type { CompositorClipInput } from "@/native/contracts";
import type { SceneDescription } from "@/native/sceneDescription";

/** Isolation affects a temporary scene only, never the saved project. */
export function selectAudioExport(
	clips: CompositorClipInput[],
	scene: SceneDescription,
	selection: string,
): { clips: CompositorClipInput[]; scene: SceneDescription } {
	if (selection === "mix") return { clips, scene };
	const audioTracks = scene.audioTracks.filter((track) =>
		selection === "desktop" || selection === "microphone"
			? track.recordingSource === selection
			: selection.startsWith("track:") && track.groupId === selection.slice(6),
	);
	const selectedClips = clips.map((clip) => ({
		...clip,
		hasAudio: selection === "embedded" && clip.hasAudio,
	}));
	if (!audioTracks.length && !selectedClips.some((clip) => clip.hasAudio))
		throw new Error("The selected audio is muted or does not play in this timeline.");
	return { clips: selectedClips, scene: { ...scene, audioTracks } };
}
