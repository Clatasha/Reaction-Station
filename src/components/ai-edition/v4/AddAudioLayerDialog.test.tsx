// @vitest-environment jsdom
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddAudioLayerDialog } from "./AddAudioLayerDialog";

const translate = vi.hoisted(() => (key: string) => key);
vi.mock("@/contexts/I18nContext", () => ({
	useScopedT: () => translate,
	useI18n: () => ({ locale: "en", setLocale: () => undefined }),
}));

const addAudioAsset = vi.fn();
vi.mock("@/lib/ai-edition/store/projectStore", () => ({
	useProjectStore: {
		getState: () => ({ document: { assets: [] }, addAudioAsset }),
	},
}));

vi.mock("@/lib/ai-edition/timeline/duration", () => ({
	probeAudioDuration: vi.fn(async () => 3),
}));

/** A MediaRecorder stand-in that records whether it was ever stopped. */
class FakeRecorder {
	static instances: FakeRecorder[] = [];
	state: "inactive" | "recording" | "paused" = "inactive";
	stopped = false;
	empty = false;
	ondataavailable: ((e: { data: Blob }) => void) | null = null;
	onstop: (() => void) | null = null;
	mimeType = "audio/webm";
	constructor() {
		FakeRecorder.instances.push(this);
	}
	static isTypeSupported() {
		return true;
	}
	start() {
		this.state = "recording";
	}
	pause() {
		this.state = "paused";
	}
	resume() {
		this.state = "recording";
	}
	stop() {
		if (!this.empty) this.ondataavailable?.({ data: new Blob(["recorded audio"]) });
		this.stopped = true;
		this.state = "inactive";
		this.onstop?.();
	}
}

const stopTrack = vi.fn();

beforeEach(() => {
	FakeRecorder.instances = [];
	stopTrack.mockClear();
	addAudioAsset.mockReset();
	vi.stubGlobal("MediaRecorder", FakeRecorder);
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })) },
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

function renderDialog(over: Partial<Parameters<typeof AddAudioLayerDialog>[0]> = {}) {
	const props = {
		open: true,
		maxDurationSec: 60,
		onClose: vi.fn(),
		onComplete: vi.fn(),
		onRecordingStart: vi.fn(),
		onRecordingStop: vi.fn(),
		onMuteProjectChange: vi.fn(),
		...over,
	};
	const view = render(<AddAudioLayerDialog {...props} />);
	return { ...view, props };
}

describe("AddAudioLayerDialog", () => {
	it("tells the shell when a take starts, so it can capture the playhead", async () => {
		// The shell reads the playhead HERE, not when the take ends: recording
		// plays the video, so by the end the live playhead has advanced by the
		// take's own length. Every voiceover used to land that far to the right.
		const { props } = renderDialog();
		fireEvent.click(screen.getByText("audio.record"));
		await vi.waitFor(() => expect(props.onRecordingStart).toHaveBeenCalledTimes(1));
	});

	it("does not cover the video it is recording against", () => {
		// It used to be a modal over a dimmed backdrop, which hid the one thing a
		// voiceover needs you to watch. It is a docked bar now: no backdrop, and
		// nothing claiming to be a modal dialog.
		const { container } = renderDialog();
		expect(container.querySelector('[aria-modal="true"]')).toBeNull();
		expect(container.querySelector('[class*="Backdrop"]')).toBeNull();
		expect(screen.getByText("audio.record")).toBeTruthy();
	});

	it("reports the end of a take, which is what un-mutes the timeline", async () => {
		// The shell silences the existing audio tracks between these two callbacks,
		// so a stop that never reported would leave the timeline mute for good.
		const { props } = renderDialog();
		fireEvent.click(screen.getByText("audio.record"));
		await vi.waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
		fireEvent.click(screen.getByText("audio.stop"));
		expect(props.onRecordingStop).toHaveBeenCalledTimes(1);
	});

	it("stops the recorder when the dialog is torn down mid-take", async () => {
		const { unmount, props } = renderDialog();
		fireEvent.click(screen.getByText("audio.record"));
		await vi.waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));

		unmount();

		// Without this the take was never flushed, `onRecordingStop` never fired,
		// and the video element was left playing after the shell went away.
		expect(FakeRecorder.instances[0].stopped).toBe(true);
		expect(props.onRecordingStop).toHaveBeenCalled();
		// The microphone is released too.
		expect(stopTrack).toHaveBeenCalled();
	});

	it("does not import a take that was discarded by the teardown", async () => {
		const { unmount } = renderDialog();
		fireEvent.click(screen.getByText("audio.record"));
		await vi.waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
		unmount();
		expect(addAudioAsset).not.toHaveBeenCalled();
	});
});

it("uses the chosen microphone and processing, with optional project monitoring", async () => {
	const enumerate = vi.fn(async () => [
		{ kind: "audioinput", deviceId: "studio", label: "Studio mic" },
	]);
	Object.assign(navigator.mediaDevices, { enumerateDevices: enumerate });
	const { props } = renderDialog();
	await vi.waitFor(() => expect(screen.getByText("Studio mic")).toBeTruthy());
	fireEvent.change(screen.getByLabelText("audio.device"), { target: { value: "studio" } });
	fireEvent.change(screen.getByLabelText("audio.input"), { target: { value: "raw" } });
	fireEvent.click(screen.getByText("audio.record"));
	await vi.waitFor(() => expect(props.onRecordingStart).toHaveBeenCalledOnce());
	expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
		audio: {
			deviceId: { exact: "studio" },
			echoCancellation: false,
			noiseSuppression: false,
			autoGainControl: false,
		},
	});
	expect(props.onMuteProjectChange).toHaveBeenLastCalledWith(true);
	fireEvent.click(screen.getByLabelText("audio.muteProject"));
	expect(props.onMuteProjectChange).toHaveBeenLastCalledWith(false);
	fireEvent.click(screen.getByText("audio.stop"));
	expect(props.onComplete).not.toHaveBeenCalled();
	expect(screen.getByText("audio.addTake")).not.toBeDisabled();
});
it("requires confirmation before saving and placing a finished take", async () => {
	vi.stubGlobal(
		"Blob",
		class extends Blob {
			async arrayBuffer() {
				return new ArrayBuffer(8);
			}
		},
	);
	const save = vi.fn(async () => ({ success: true, path: "/recordings/take.webm" }));
	window.electronAPI = { saveRecordedVoiceover: save } as unknown as typeof window.electronAPI;
	addAudioAsset.mockResolvedValue({ id: "take" });
	const { props } = renderDialog();
	fireEvent.click(screen.getByText("audio.record"));
	await vi.waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
	fireEvent.click(screen.getByText("audio.stop"));
	expect(save).not.toHaveBeenCalled();
	expect(props.onComplete).not.toHaveBeenCalled();
	fireEvent.click(screen.getByText("audio.addTake"));
	await vi.waitFor(() => expect(props.onComplete).toHaveBeenCalledWith("take", expect.any(Number)));
	expect(save).toHaveBeenCalledOnce();
});
it("releases a microphone granted after the popup has closed", async () => {
	let grant: ((stream: MediaStream) => void) | undefined;
	vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementation(
		() =>
			new Promise((resolve) => {
				grant = resolve;
			}),
	);
	const { unmount, props } = renderDialog();
	fireEvent.click(screen.getByText("audio.record"));
	unmount();
	grant?.({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream);
	await vi.waitFor(() => expect(stopTrack).toHaveBeenCalled());
	expect(props.onRecordingStart).not.toHaveBeenCalled();
});

it("pauses and resumes one take without moving its anchor or counting paused time", async () => {
	let now = 100;
	const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
	const save = vi.fn(async () => ({ success: true, path: "/recordings/take.webm" }));
	const pause = vi.fn(),
		resume = vi.fn();
	vi.stubGlobal(
		"Blob",
		class extends Blob {
			async arrayBuffer() {
				return new ArrayBuffer(8);
			}
		},
	);
	window.electronAPI = { saveRecordedVoiceover: save } as unknown as typeof window.electronAPI;
	addAudioAsset.mockResolvedValue({ id: "take" });
	const { props } = renderDialog({ onRecordingPause: pause, onRecordingResume: resume });
	try {
		fireEvent.click(screen.getByText("audio.record"));
		await vi.waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
		const recorder = FakeRecorder.instances[0];
		now = 2100;
		fireEvent.click(screen.getByText("audio.pause"));
		expect(recorder.state).toBe("paused");
		now = 12100;
		fireEvent.click(screen.getByText("audio.resume"));
		expect(recorder.state).toBe("recording");
		now = 15100;
		fireEvent.click(screen.getByText("audio.stop"));
		fireEvent.click(screen.getByText("audio.addTake"));
		await vi.waitFor(() => expect(props.onComplete).toHaveBeenCalledWith("take", 5));
		expect(props.onRecordingStart).toHaveBeenCalledOnce();
		expect(pause).toHaveBeenCalledOnce();
		expect(resume).toHaveBeenCalledOnce();
		expect(props.onRecordingStop).toHaveBeenCalledOnce();
	} finally {
		clock.mockRestore();
	}
});

it("rejects an empty take instead of enabling Add take", async () => {
	renderDialog();
	fireEvent.click(screen.getByText("audio.record"));
	await vi.waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
	FakeRecorder.instances[0].empty = true;
	fireEvent.click(screen.getByText("audio.stop"));
	expect(screen.getByText("audio.addTake")).toBeDisabled();
});

it("stops a paused take and releases the microphone when closed", async () => {
	const { unmount, props } = renderDialog();
	fireEvent.click(screen.getByText("audio.record"));
	await vi.waitFor(() => expect(FakeRecorder.instances).toHaveLength(1));
	fireEvent.click(screen.getByText("audio.pause"));
	unmount();
	expect(FakeRecorder.instances[0].stopped).toBe(true);
	expect(stopTrack).toHaveBeenCalled();
	expect(props.onRecordingStop).toHaveBeenCalled();
	expect(addAudioAsset).not.toHaveBeenCalled();
});
