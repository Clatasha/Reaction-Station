// Browser layout checks only. Native capture, audio and export remain separate desktop checks.
import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://localhost:5173";
for (const width of [1024, 1672]) {
	test(`workspace keeps the six icon tools, centered transport and media access at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.goto(`${base}/?windowType=editor`);
		const properties = page.getByRole("toolbar", { name: "Properties", exact: true });
		await expect(properties).toBeVisible({ timeout: 30_000 });
		await expect(properties.getByRole("button")).toHaveCount(6);
		const propertiesBox = await properties.boundingBox();
		expect(propertiesBox!.width).toBeGreaterThan(260);
		const tops = await properties
			.getByRole("button")
			.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
		expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
		for (const button of await properties.getByRole("button").all()) {
			expect(await button.textContent()).toBe("");
			const rect = await button.boundingBox();
			expect(rect!.x).toBeGreaterThanOrEqual(0);
			expect(rect!.x + rect!.width).toBeLessThanOrEqual(width);
		}
		const playback = page.getByRole("toolbar", { name: "Playback controls" });
		const rect = await playback.boundingBox();
		expect(rect).not.toBeNull();
		expect(Math.abs(rect!.x + rect!.width / 2 - width / 2)).toBeLessThan(2);
		expect(await page.locator("body").evaluate((e) => e.scrollWidth)).toBe(width);
		await expect(
			page.getByRole("combobox", { name: "Preview quality", exact: true }),
		).toBeVisible();
		for (const label of ["Audio", "Stickers", "Media", "Captions", "Effects", "Text"]) {
			await page.getByRole("tab", { name: label, exact: true }).click();
			await expect(page.getByRole("tab", { name: label, exact: true })).toHaveAttribute(
				"aria-selected",
				"true",
			);
		}
		await expect(page.getByRole("button", { name: "Add text", exact: true })).toBeVisible();
		await page.getByRole("tab", { name: "Media", exact: true }).click();
		await page.getByRole("button", { name: "AI chat", exact: true }).click();
		await expect(page.getByRole("button", { name: "AI chat", exact: true })).toHaveAttribute(
			"aria-expanded",
			"true",
		);
		await page.getByRole("tab", { name: "Audio", exact: true }).click();
		await expect(page.getByRole("button", { name: "AI chat", exact: true })).toHaveAttribute(
			"aria-expanded",
			"false",
		);
		await expect(page.getByRole("heading", { name: "Audio", exact: true })).toBeVisible();
		await properties.getByRole("button", { name: "Camera layout", exact: true }).click();
		await expect(page.getByRole("heading", { name: "Camera layout", exact: true })).toBeVisible();
		await properties.getByRole("button", { name: "Transcript", exact: true }).click();
		await expect(page.getByRole("heading", { name: "Transcript", exact: true })).toBeVisible();
		await page.screenshot({ path: `test-results/workspace-${width}.png` });
		expect(errors).toEqual([]);
	});
}
