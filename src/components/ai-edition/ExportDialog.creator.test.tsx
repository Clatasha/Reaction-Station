// @vitest-environment jsdom
import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/contexts/I18nContext";
import { type AxcutDocument, axcutSchemaVersion } from "@/lib/ai-edition/schema";
import { exportAudioNative, exportMultiNative } from "@/native";
import { ExportDialog } from "./ExportDialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/native", () => ({
	exportAudioNative: vi.fn(async () => ({ frames: 600, videoDurationS: 10, wallS: 2, fps: 60 })),
	exportMultiNative: vi.fn(),
	exportGifNative: vi.fn(),
	cancelExportNative: vi.fn(async () => ({ accepted: true })),
	useIsCpuCompositor: () => false,
}));
vi.mock("@/native/sceneDescription", () => ({
	buildSceneDescription: () => ({ speedRegions: [], audioTracks: [] }),
	resolveVisibleClips: (doc: AxcutDocument) => doc.timeline.clips,
}));

const DOC: AxcutDocument = {
	schemaVersion: axcutSchemaVersion,
	project: {
		id: "proj_1",
		title: "Params",
		createdAt: "2026-09-25T10:00:00Z",
		updatedAt: "2026-09-25T10:00:00Z",
		primaryAssetId: "a1",
	},
	assets: [
		{
			id: "a1",
			kind: "video",
			label: "asset",
			originalPath: "/tmp/a.mp4",
			cameraTrack: null,
			video: { codec: "h264", width: 1920, height: 1080, fps: 60 },
		},
	],
	transcript: null,
	transcripts: [],
	timeline: {
		clips: [
			{
				id: "c1",
				assetId: "a1",
				sourceStartSec: 0,
				sourceEndSec: 10,
				timelineStartSec: 0,
				timelineEndSec: 10,
				wordRefs: [],
				origin: "user",
				reason: "",
			},
		],
		gaps: [],
		trimRanges: [],
		muteRanges: [],
		speedRanges: [],
		captionRanges: [],
	},
	annotations: [],
	zoomRanges: [],
	audioTracks: [],
	// A fixed format, so the 1080p tier is exactly 1920x1080 (Auto adds its padding border).
	legacyEditor: { aspectRatio: "16:9" },
};

const noop = () => undefined;
beforeEach(() => {
	window.electronAPI = {
		pickExportSavePath: vi.fn(async (name: string) => ({
			success: true,
			path: `/exports/${name}`,
		})),
		writeExportToPath: vi.fn(async () => ({ success: true })),
		onNativeExportProgress: vi.fn(() => noop),
	} as unknown as Window["electronAPI"];
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});
function show(document = DOC) {
	render(
		<I18nProvider>
			<ExportDialog open onClose={noop} document={document} />
		</I18nProvider>,
	);
}

it("exports M4A through the same native mix without starting a normal video export", async () => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Audio only" }));
	fireEvent.change(screen.getByRole("combobox", { name: "Audio quality" }), {
		target: { value: "320000" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Export audio" }));
	await waitFor(() => expect(exportAudioNative).toHaveBeenCalledOnce());
	expect(vi.mocked(exportAudioNative).mock.calls[0]).toEqual([
		expect.any(Array),
		"/exports/Params.m4a",
		expect.any(String),
		"m4a",
		{ fps: 60, audioBitrate: 320000 },
		expect.any(String),
	]);
	await screen.findByTestId("export-show-in-folder");
	expect(exportMultiNative).not.toHaveBeenCalled();
});

it("refuses an empty subtitle export without starting a render or writing a file", async () => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Subtitles" }));
	fireEvent.click(screen.getByRole("button", { name: "Export subtitles" }));
	await screen.findByText(/No captions to export/);
	expect(window.electronAPI.writeExportToPath).not.toHaveBeenCalled();
	expect(exportAudioNative).not.toHaveBeenCalled();
	expect(exportMultiNative).not.toHaveBeenCalled();
});

it("writes transcript captions as an SRT even when burnt-in captions are disabled", async () => {
	const document = {
		...DOC,
		transcripts: [
			{
				assetId: "a1",
				language: "en",
				segments: [
					{
						id: "s1",
						kind: "speech",
						startSec: 0,
						endSec: 2,
						text: "Hello world",
						wordIds: ["w1", "w2"],
					},
				],
				words: [
					{ id: "w1", segmentId: "s1", startSec: 0, endSec: 1, text: "Hello" },
					{ id: "w2", segmentId: "s1", startSec: 1, endSec: 2, text: "world" },
				],
			},
		],
	} as AxcutDocument;
	show(document);
	fireEvent.click(screen.getByRole("button", { name: "Subtitles" }));
	fireEvent.click(screen.getByRole("button", { name: "Export subtitles" }));
	await waitFor(() => expect(window.electronAPI.writeExportToPath).toHaveBeenCalledOnce());
	const [data, target] = vi.mocked(window.electronAPI.writeExportToPath).mock.calls[0];
	expect(new TextDecoder().decode(data)).toContain("00:00:00,000 --> 00:00:02,000");
	expect(new TextDecoder().decode(data)).toContain("Hello world");
	expect(target).toBe("/exports/Params.srt");
	expect(exportMultiNative).not.toHaveBeenCalled();
});
