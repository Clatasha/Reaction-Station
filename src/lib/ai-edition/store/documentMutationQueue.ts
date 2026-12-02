/** Serialize document read/modify/write work across timeline imports and
 * background hydration. Read the current document inside the task, after earlier
 * mutations have committed, rather than keeping a snapshot captured on enqueue. */
let tail: Promise<unknown> = Promise.resolve();
export function enqueueDocumentMutation<T>(task: () => Promise<T> | T): Promise<T> {
	const queued = tail.then(task);
	tail = queued.then(
		() => undefined,
		() => undefined,
	);
	return queued;
}
