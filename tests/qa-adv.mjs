export default async function run(page, ui) {
  await page.locator('[data-start]').first().click(); // Mining -> Slot 1
  await page.waitForTimeout(400);
  await page.locator('#advStart').click(); // adventure: own slot
  await page.waitForTimeout(7000);
  const info = await page.evaluate(() => ({
    slot1: (document.querySelector('[data-slotcard="0"]') || {}).innerText || "",
    advBtns: document.getElementById("advButtons").innerText,
    advKills: document.getElementById("advKills").textContent,
    advHeading: document.querySelector(".adventure-panel h2").innerText
  }));
  return info;
}