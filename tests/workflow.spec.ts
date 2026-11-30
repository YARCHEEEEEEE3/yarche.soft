import {expect,test} from '@playwright/test';

test('workflow stages share navigation and the same project on a narrow screen',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto('/#scripts');
 await page.getByLabel('Текст сценарію').fill('Короткий сценарій.');
 const heading=page.getByRole('heading',{level:1});
 const navigation=page.getByRole('navigation',{name:'Процес',exact:true});
 const project=page.getByLabel('Вибери проєкт');
 const id=await project.inputValue();
 const stages=['Сценарій','Озвучка','Відео','Експорт'];
 for(const stage of stages){
  const link=navigation.getByRole('link',{name:stage,exact:true});
  await link.click();
  await expect(link).toHaveAttribute('aria-current','step');
  await expect(heading).toContainText(stage);
  await expect(navigation.getByRole('link')).toHaveCount(4);
  await expect(project).toHaveValue(id);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
 }
});
