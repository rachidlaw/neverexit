export default async function run(page, ui) {
  const before = await ui.snapshot();
  await page.locator('[data-start]').first().click(); // Mining tier 1 -> Slot 1
  await page.waitForTimeout(3800);
  const mid = await page.evaluate(() => ({
    slotText: (document.querySelector('[data-slotcard="0"]') || {}).innerText || "",
    rows: document.querySelectorAll(".skill-row").length,
    cards: document.querySelectorAll(".action-card").length,
    plots: document.querySelectorAll(".plot").length,
    logHead: (document.querySelector(".log .le") || {}).textContent || "",
    invText: document.getElementById("invSummary").textContent,
    hdrGold: document.getElementById("hdrGold").textContent
  }));
  await page.locator('[data-plot="0"]').click(); // plant selected crop
  await page.waitForTimeout(500);
  const planted = await page.evaluate(() => document.querySelector('[data-plot="0"]').innerText);
  await page.screenshot({ path: "/private/var/folders/9d/4sz63q4d34vbfc4mtmkgvrxh0000gn/T/opencode/neverexit.png", fullPage: true });
  return { mid, planted };
}