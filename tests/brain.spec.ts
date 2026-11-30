import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('video reviews characters and locations, accepts a reference, and generates frames only after confirmation',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 const script='Акі йде в сад.';
 let planRequests=0,referenceRequests=0,frameRequests=0;
 await page.route('**/api/openai/plan',async route=>{
  planRequests++;
  expect(route.request().postDataJSON()).toEqual({script,language:'uk',shotDurationSeconds:6,style:'watercolor',format:'16:9',dynamics:'energetic'});
  await route.fulfill({json:{
   characters:[{name:'Акі',description:'Технічний опис героїні'}],
   locations:[{name:'Сад',description:'Технічний опис локації'}],
   shots:[{title:'Прогулянка в саду',description:'Технічний промпт кадру',characterNames:['Акі'],locationName:'Сад',motion:'Стрімкий проїзд камери за Акі.',durationSeconds:6}],
  }});
 });
 await page.goto('/#scripts');
 const jpeg=Buffer.from(await page.evaluate(()=>document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]),'base64');
 await page.route('**/api/openai/image',async route=>{
  const body=route.request().postDataJSON();
  if(body.format==='square')referenceRequests++;
  else{
   frameRequests++;
   expect(body.format).toBe('16:9');
   expect(body.references).toHaveLength(2);
   expect(body.references[0]).not.toBe(body.references[1]);
   expect(body.prompt).toContain('character Акі, location Сад');
   expect(body.prompt).toContain('vivid sense of action');
  }
  await route.fulfill({contentType:'image/jpeg',body:jpeg});
 });
 const editor=page.getByLabel('Текст сценарію');
 await editor.fill(script);
 await expect(page.getByRole('button',{name:'Розібрати сценарій'})).toHaveCount(0);
 await page.getByRole('button',{name:'Далі: Озвучка'}).click();
 await page.getByRole('link',{name:'Далі: Відео'}).click();
 const prepare=page.getByRole('button',{name:'Підготувати персонажів і локації'});
 await expect(prepare).toBeDisabled();
 await page.getByLabel('Секунд на кадр').selectOption('6');
 await page.getByLabel('Динаміка кадрів').selectOption('energetic');
 await page.getByRole('button',{name:/Візуальний стиль/}).click();
 await page.getByRole('button',{name:/Акварель/}).click();
 expect(planRequests).toBe(0);
 await prepare.click();
 const confirm=page.getByRole('button',{name:'Підтвердити й згенерувати кадри'});
 await expect(confirm).toBeEnabled();
 expect(referenceRequests).toBe(2);
 expect(frameRequests).toBe(0);
 await expect(page.getByRole('img',{name:'Акі'})).toBeVisible();
 await expect(page.getByRole('img',{name:'Сад'})).toBeVisible();
 await expect(page.getByText(/Технічний|Прогулянка в саду/)).toHaveCount(0);
 const frames=page.getByRole('region',{name:'Готові кадри'});
 await expect(frames).toHaveCount(0);
 const image=await readFile('public/scene/video-scenes.png');
 const chooser=page.waitForEvent('filechooser');
 const edit=page.getByRole('button',{name:'Завантажити референс: Акі'});
 await edit.click();
 await (await chooser).setFiles({name:'reference.png',mimeType:'image/png',buffer:image});
 await expect(confirm).toBeEnabled();
 await confirm.click();
 const dialog=page.getByRole('dialog');
 await expect(dialog).toContainText('Кадрів до генерації: 1');
 expect(frameRequests).toBe(0);
 await dialog.getByRole('button',{name:'Скасувати'}).click();
 await confirm.click();
 await dialog.getByRole('button',{name:'Запустити генерацію'}).click();
 await expect(page.getByText('Кадри згенеровано.')).toBeVisible();
 const rendered=frames.getByRole('img',{name:'Прогулянка в саду'});
 await expect(rendered).toBeVisible();
 await expect.poll(()=>rendered.evaluate((image:HTMLImageElement)=>[image.naturalWidth,image.naturalHeight])).toEqual([1920,1080]);
 await expect(frames.getByText('00:06')).toBeVisible();
 const download=page.waitForEvent('download');
 await frames.getByRole('link',{name:'Завантажити кадр 1'}).click();
 expect((await download).suggestedFilename()).toBe('scene-01.jpg');
 expect(frameRequests).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
 await page.reload();
 await expect(rendered).toBeVisible();
 await expect(page.getByLabel('Динаміка кадрів')).toHaveValue('energetic');
 await expect(page.getByRole('img',{name:'Акі'})).toBeVisible();
 await expect(page.getByText('Кадри згенеровано.')).toBeVisible();
 expect(planRequests).toBe(1);
 expect(frameRequests).toBe(1);
});

test('OpenAI settings send the key to the server and clear the password input',async({page})=>{
 const key='sk-test-key-only-for-playwright';
 await page.route('**/api/openai/key',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{configured:false}});
  expect(route.request().method()).toBe('PUT');
  expect(route.request().postDataJSON()).toEqual({key});
  await route.fulfill({json:{configured:true}});
 });
 await page.goto('/#settings');
 const settings=page.getByRole('region',{name:'OpenAI',exact:true});
 const input=settings.locator('input[type=password]');
 await input.fill(key);
 await settings.getByRole('button',{name:'Зберегти ключ'}).click();
 await expect(settings.getByText('Ключ збережено')).toBeVisible();
 await expect(input).toHaveValue('');
 expect(await page.evaluate(value=>JSON.stringify({...localStorage,...sessionStorage}).includes(value),key)).toBe(false);
});
