import type { Locator, Page } from "@playwright/test";

/**
 * Draws a numbered marker, 1 first, at the left of each target, so a figure
 * can explain the numbers in a list below it. Drawn in the page, so the
 * labels come back on every rerun. Styled like The Stacks' own chrome.
 */
export async function addMarkers(page: Page, targets: Locator[]) {
  for (const [index, target] of targets.entries()) {
    const box = await target.boundingBox();
    if (!box) throw new Error(`Marker ${index + 1}'s target is not visible`);
    await page.evaluate(
      ({ number, x, y, height }) => {
        const size = 28;
        const marker = document.createElement("div");
        marker.dataset.docsMarker = String(number);
        marker.textContent = String(number);
        Object.assign(marker.style, {
          position: "absolute",
          left: `${Math.max(4, x - size - 8) + window.scrollX}px`,
          top: `${y + Math.min(height, size) / 2 - size / 2 + window.scrollY}px`,
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: "100px",
          border: "2px solid #FFFFFF",
          background: "#212630",
          color: "#FFFFFF",
          font: "500 14px/24px 'DM Mono', monospace",
          textAlign: "center",
          zIndex: "3000",
          boxSizing: "border-box",
        });
        document.body.append(marker);
      },
      { number: index + 1, ...box }
    );
  }
}
