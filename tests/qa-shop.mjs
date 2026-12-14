export default async function run(page, ui) {
  await page.locator('[data-tab="shop"]').click();
  await page.waitForTimeout(600);
  const info = await page.evaluate(() => ({
    shopText: document.getElementById("shopList").innerText.slice(0, 600),
    cards: document.querySelectorAll(".shop-card").length,
    buyBtns: [...document.querySelectorAll("[data-buyspeed]")].map(b => b.textContent)
  }));
  await page.screenshot({ path: "/private/var/folders/9d/4sz63q4d34vbfc4mtmkgvrxh0000gn/T/opencode/neverexit-shop.png" });
  return info;
}