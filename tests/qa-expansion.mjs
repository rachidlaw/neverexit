export default async function run(page, ui) {
  await page.locator('[data-start]').first().click(); // Mining slot 1
  await page.waitForTimeout(500);
  await page.fill('#presetName', 'QA Camp');
  await page.locator('#btnSavePreset').click();
  await page.waitForTimeout(300);
  await page.selectOption('#queueSkillSel', 'fishing');
  await page.locator('#btnAddQueue').click();
  await page.waitForTimeout(300);
  await page.locator('[data-tab="shop"]').click();
  await page.waitForTimeout(600);
  const info = await page.evaluate(() => ({
    slotCards: document.querySelectorAll('.slot-card').length,
    presetChips: document.getElementById('presetChips').innerText,
    compass: document.getElementById('compassLine').innerText.slice(0, 220),
    mutHint: document.getElementById('skillDetail').innerText.includes('Next mutation'),
    shopCards: document.querySelectorAll('.shop-card').length,
    shopHasAges: document.getElementById('shopList').innerText.includes('World Ages'),
    shopHasAuto: document.getElementById('shopList').innerText.includes('Auto-Harvest'),
    soundBtn: document.getElementById('btnSound').textContent,
    logHead: document.querySelector('.log .le').textContent
  }));
  await page.screenshot({ path: "/private/var/folders/9d/4sz63q4d34vbfc4mtmkgvrxh0000gn/T/opencode/neverexit-expansion.png" });
  return info;
}