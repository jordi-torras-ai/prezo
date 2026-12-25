async (page) => {
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await page.goto('http://127.0.0.1:4175');
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  const assets=await page.evaluate(()=>({images:[...document.images].map(i=>({alt:i.alt,loaded:i.complete&&i.naturalWidth>0})),font:document.fonts.check('40px Inter'),overflow:document.body.dataset.overflow}));
  if(assets.images.some(i=>!i.loaded)||!assets.font)throw new Error(JSON.stringify(assets));
  await page.screenshot({path:'output/playwright/tedx/home.png'});
  await page.emulateMedia({reducedMotion:'reduce'});
  const stops=await page.locator('.slide').count()+await page.locator('[data-attention]').count();
  const overview=[],failures=[];
  for(let i=1;i<=stops;i++){
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(()=>document.body.dataset.animating==='false');
    const state=await page.evaluate(()=>{
      const target=document.querySelector('.is-focused');
      const rect=target?.getBoundingClientRect(),view=document.getElementById('viewport').getBoundingClientRect();
      return {stop:Number(document.body.dataset.stop),view:document.body.dataset.view,slide:document.body.dataset.slide,focus:target?.dataset.attention,inside:!rect||(rect.left>=-1&&rect.top>=-1&&rect.right<=view.right+1&&rect.bottom<=view.bottom+1)};
    });
    if(state.stop!==i||!state.inside)failures.push(state);
    if(state.view==='slide'){
      overview.push(state.slide);
      await page.screenshot({path:`output/playwright/tedx/${String(overview.length).padStart(2,'0')}-${state.slide}.png`});
    }
  }
  await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>document.body.dataset.stop==='0');
  const layouts=await page.locator('.slide').evaluateAll(slides=>slides.map(slide=>({id:slide.id,regions:[...slide.querySelectorAll('.slot')].map(r=>({overflow:r.scrollWidth>r.clientWidth+3||r.scrollHeight>r.clientHeight+3,width:r.clientWidth,height:r.clientHeight,scrollHeight:r.scrollHeight}))})));
  await page.emulateMedia({reducedMotion:'no-preference'});
  return {stops,overview,failures,assets,layouts,errors};
}
