import {expect,type Locator} from '@playwright/test'

/** Open the same per-record menu used by touch and desktop layouts. */
export async function selectAction(trigger:Locator,label:string){
  await trigger.click()
  const menu=trigger.page().locator('.action-popup:visible').last()
  await expect(menu).toBeVisible()
  await menu.getByRole('menuitem',{name:label,exact:true}).click()
}
