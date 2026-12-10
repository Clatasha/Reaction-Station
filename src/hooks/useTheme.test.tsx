// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { useTheme } from "./useTheme";

beforeEach(() => {
	localStorage.clear();
	document.documentElement.removeAttribute("data-theme");
	document.documentElement.classList.remove("dark");
});
afterEach(cleanup);
it("starts new installations in the approved dark workspace", () => {
	const { result } = renderHook(() => useTheme());
	expect(result.current.theme).toBe("dark");
	expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
});
it("preserves an explicit light preference and allows switching back", () => {
	localStorage.setItem("openscreen-theme", "light");
	const { result } = renderHook(() => useTheme());
	expect(result.current.theme).toBe("light");
	act(() => result.current.toggle());
	expect(result.current.theme).toBe("dark");
	expect(localStorage.getItem("openscreen-theme")).toBe("dark");
});
