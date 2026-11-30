import {useEffect,useRef,useState} from 'react';
import {Download,Film,LoaderCircle,MapPin,Palette,Pencil,Sparkles,UserRound} from 'lucide-react';
import {brainApi,brainError,shotDurations,type Language,type Plan,type ScenePreparation,type Shot,type ShotDynamics} from '../../brain/api';
import Dialog from '../Dialog';
import {WorkflowProjectBar} from '../WorkflowHeader';
import type {Project} from '../projects';
import {videoCopy} from './copy';
import {styles,timecode} from './model';
import VideoVisual from './Visual';
import {decodeSceneImage,encodeSceneImage,resizeSceneImage,sceneImages} from './sceneImages';
import './video.css';

type Props={
 language:Language;
 project:Project;
 projects:Project[];
 onSelect:(id:string)=>void;
 onChange:(value:ScenePreparation)=>void;
};

const dynamicsCopy={
 calm:{uk:'Спокійна',en:'Calm'},
 balanced:{uk:'Збалансована',en:'Balanced'},
 energetic:{uk:'Енергійна',en:'Energetic'},
} satisfies Record<ShotDynamics,Record<Language,string>>;

function referenceCards(plan:Plan){
 return [
  ...plan.characters.map((entry,index)=>({...entry,key:-1-index,kind:'character' as const})),
  ...plan.locations.map((entry,index)=>({...entry,key:-101-index,kind:'location' as const})),
 ];
}

function usesReference(shot:Shot,reference:ReturnType<typeof referenceCards>[number]){
 const names=reference.kind==='character'?shot.characterNames:
  shot.locationName===undefined?undefined:[shot.locationName];
 return names?names.includes(reference.name):
  `${shot.title??''} ${shot.description}`.toLowerCase().includes(reference.name.toLowerCase());
}

export default function SceneWorkspace({language,project,projects,onSelect,onChange}:Props){
 const uk=language==='uk',t=videoCopy[language];
 const saved=project.scenePreparation;
 const plan=saved?.source===project.script&&saved.format===project.format?saved.plan:undefined;
 const [styleId,setStyleId]=useState(saved?.style??'');
 const [shotDurationSeconds,setShotDurationSeconds]=useState(saved?.shotDurationSeconds??5);
 const [dynamics,setDynamics]=useState<ShotDynamics>(saved?.dynamics??'balanced');
 const [dialog,setDialog]=useState<'style'|'confirm'|null>(null);
 const [busy,setBusy]=useState<'references'|'frames'|null>(null);
 const [error,setError]=useState<unknown>(null);
 const framesHeading=uk?'Готові кадри':'Generated frames';
 const imageSetId=saved?.imageSetId??'initial';
 const [images,setImages]=useState<Record<number,Blob>>({});
 const [previews,setPreviews]=useState<Record<number,string>>({});
 const [reading,setReading]=useState(!!plan);
 const [uploading,setUploading]=useState(false);
 const [uploadError,setUploadError]=useState('');
 const picker=useRef<HTMLInputElement>(null);
 const referenceToReplace=useRef<number|null>(null);
 const controller=useRef<AbortController|null>(null);
 const uploadLock=useRef(false);
 useEffect(()=>()=>controller.current?.abort(),[]);

 useEffect(()=>{
  let current=true;
  if(!plan){setReading(false);return;}
  setReading(true);
  void sceneImages(project.id,imageSetId).then(value=>{
   if(current)setImages(value);
  }).catch(()=>{
   if(current)setUploadError(uk?'Не вдалося відкрити збережені зображення.':'Could not load saved images.');
  }).finally(()=>{if(current)setReading(false);});
  return()=>{current=false;};
 },[project.id,imageSetId,plan,uk]);

 useEffect(()=>{
  const urls=Object.fromEntries(Object.entries(images).map(([id,blob])=>[id,URL.createObjectURL(blob)]));
  setPreviews(urls);
  return()=>Object.values(urls).forEach(url=>URL.revokeObjectURL(url));
 },[images]);

 const style=styles.find(item=>item.id===styleId);
 const prepared=!!plan&&saved?.style===styleId&&saved.shotDurationSeconds===shotDurationSeconds&&(saved.dynamics??'balanced')===dynamics;
 const cards=plan?referenceCards(plan):[];
 const referencesReady=cards.every(card=>images[card.key]);
 const frameCount=plan?.shots.length??0;
 const generatedCount=plan?.shots.filter((_,index)=>images[index+1]).length??0;
 const locked=!!busy||uploading||reading;

 async function run(kind:'references'|'frames',work:(signal:AbortSignal)=>Promise<void>){
  if(controller.current||uploadLock.current)return;
  const request=new AbortController();
  controller.current=request;
  setBusy(kind);
  setError(null);
  setUploadError('');
  try{await work(request.signal);}
  catch(err){if(!request.signal.aborted)setError(err);}
  finally{
   if(controller.current===request){
    controller.current=null;
    setBusy(null);
   }
  }
 }

 async function prepare(){
  if(!style||locked)return;
  await run('references',async signal=>{
   const settings={style:style.id,format:project.format,shotDurationSeconds,dynamics};
   let next=prepared?saved:undefined;
   if(!next){
    const nextPlan=await brainApi.analyze(project.script,language,settings,signal);
    signal.throwIfAborted();
    next={...settings,plan:nextPlan,source:project.script,imageSetId:crypto.randomUUID()};
    onChange(next);
   }
   const revision=next.imageSetId??'initial';
   const existing=await sceneImages(project.id,revision);
   for(const card of referenceCards(next.plan)){
    signal.throwIfAborted();
    if(existing[card.key])continue;
    const subject=card.kind==='character'?'Single character reference portrait, neutral background.':'Wide location establishing reference, no people.';
    const image=await brainApi.image({prompt:`${subject} ${card.name}: ${card.description}`,style:style.id,format:'square'},signal);
    signal.throwIfAborted();
    const stored=await sceneImages(project.id,revision,{[card.key]:image});
    if(!signal.aborted)setImages(stored);
   }
  });
 }

 async function replaceReference(file:File|undefined){
  const key=referenceToReplace.current;
  referenceToReplace.current=null;
  const card=cards.find(item=>item.key===key);
  if(!file||!prepared||!card||!plan||locked||uploadLock.current)return;
  uploadLock.current=true;
  setUploading(true);
  setUploadError('');
  try{
   if(!await decodeSceneImage(file)){
    setUploadError(uk?'Обери PNG, JPG або WebP до 15 МБ.':'Choose a PNG, JPG or WebP file up to 15 MB.');
    return;
   }
   const updates:Record<number,Blob|null>={[card.key]:await resizeSceneImage(file,1024,1024)};
   plan.shots.forEach((shot,index)=>{if(usesReference(shot,card))updates[index+1]=null;});
   setImages(await sceneImages(project.id,imageSetId,updates));
  }catch{
   setUploadError(uk?'Не вдалося зберегти референс.':'Could not save the reference.');
  }finally{uploadLock.current=false;setUploading(false);}
 }

 async function generate(){
  if(!plan||!prepared||!referencesReady||!style||locked)return;
  setDialog(null);
  await run('frames',async signal=>{
   const existing=await sceneImages(project.id,imageSetId);
   const encoded=new Map<number,string>();
   for(const [index,shot] of plan.shots.entries()){
    signal.throwIfAborted();
    if(existing[index+1])continue;
    const matching=cards.filter(card=>usesReference(shot,card)&&existing[card.key]).slice(0,16);
    const references:string[]=[];
    for(const card of matching){
     if(!encoded.has(card.key)){
      const image=await resizeSceneImage(existing[card.key],768,768);
      encoded.set(card.key,await encodeSceneImage(image));
     }
     references.push(encoded.get(card.key)!);
    }
    const prompt=[
     'Create one full-bleed cinematic still. Do not add text or panels.',
     shot.description,
     dynamics==='calm'?'Use a calm, stable composition.':dynamics==='energetic'?'Use a vivid sense of action in the composition.':'Keep the composition appropriate to the action.',
     matching.length?`Match these input images in order: ${matching.map(card=>`${card.kind} ${card.name}`).join(', ')}.`:'',
    ].join(' ');
    const image=await brainApi.image({prompt,style:style.id,format:project.format,references},signal);
    signal.throwIfAborted();
    const landscape=project.format==='16:9';
    const frame=await resizeSceneImage(image,landscape?1920:1080,landscape?1080:1920);
    signal.throwIfAborted();
    const stored=await sceneImages(project.id,imageSetId,{[index+1]:frame});
    if(!signal.aborted)setImages(stored);
   }
  });
 }

 const characterHeading=uk?'Персонажі':'Characters',locationHeading=uk?'Локації':'Locations';
 function renderReferences(kind:'character'|'location',heading:string){
  const visible=cards.filter(card=>card.kind===kind);
  const Icon=kind==='character'?UserRound:MapPin;
  return <section aria-label={heading}>
   <h3>{heading}</h3>
   {visible.length===0&&<p>{uk?'У сценарії не знайдено.':'None found in the script.'}</p>}
   <div className="video-review-grid">{visible.map(card=><article key={card.key}>
    <div className="video-review-preview">
     {previews[card.key]?<img src={previews[card.key]} alt={card.name}/>:<Icon size={34} aria-hidden="true"/>}
     {kind==='character'&&<button type="button" className="icon-button video-reference-edit" disabled={locked}
      aria-label={uk?`Завантажити референс: ${card.name}`:`Upload reference: ${card.name}`}
      onClick={()=>{referenceToReplace.current=card.key;picker.current?.click();}}><Pencil size={16}/></button>}
    </div>
    <strong>{card.name}</strong>
   </article>)}</div>
  </section>;
 }

 return <section className="video-workspace" aria-label={t.title}>
  <WorkflowProjectBar language={language} projects={projects} selected={project} onSelect={onSelect} disabled={locked}/>
  <div className="video-introduction"><h2>{uk?'Персонажі й локації':'Characters and locations'}</h2></div>
  <div className="video-config video-production-config">
   <button className="video-style-picker" disabled={locked} onClick={()=>setDialog('style')}>
    {style&&<VideoVisual kind="styles" index={style.image}/>}
    <span><small>{t.style}</small><strong>{style?.[language]??t.styles}</strong></span><Palette size={20}/>
   </button>
   <label><Film size={15}/>{uk?'Секунд на кадр':'Seconds per shot'}
    <select disabled={locked} value={shotDurationSeconds} onChange={event=>setShotDurationSeconds(Number(event.target.value))}>
     {shotDurations.map(seconds=><option key={seconds} value={seconds}>{seconds} {t.seconds}</option>)}
    </select>
   </label>
   <label>{uk?'Динаміка кадрів':'Shot dynamics'}
    <select disabled={locked} value={dynamics} onChange={event=>setDynamics(event.target.value as ShotDynamics)}>
     {(Object.keys(dynamicsCopy) as ShotDynamics[]).map(value=><option key={value} value={value}>{dynamicsCopy[value][language]}</option>)}
    </select>
   </label>
  </div>
  {(!prepared||!referencesReady)&&<div className="video-start-panel video-production-actions">
   <button className="video-action" disabled={locked||!style} onClick={()=>void prepare()}>
    <Sparkles size={18}/>{uk?'Підготувати персонажів і локації':'Prepare characters and locations'}
   </button>
   <p>{uk?'Підготовка референсів використовує API OpenAI.':'Preparing references uses the OpenAI API.'}</p>
  </div>}
  {busy&&<div className="video-production-actions">
   <span role="status"><LoaderCircle className="video-spinner" size={16}/> {busy==='references'?
    (uk?'Готуємо референси…':'Preparing references…'):`${uk?'Генеруємо кадри':'Generating frames'}: ${generatedCount} / ${frameCount}`}</span>
   <button className="studio-secondary" onClick={()=>controller.current?.abort()}>{t.cancel}</button>
  </div>}
  {error!=null&&<div className="script-file-error" role="alert"><p>{brainError(error,language)}</p><a href="#settings">{uk?'Налаштування OpenAI':'OpenAI settings'}</a></div>}
  {uploadError&&<p className="script-file-error" role="alert">{uploadError}</p>}
  {prepared&&<>
   <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event=>{
    const file=event.target.files?.[0];event.target.value='';void replaceReference(file);
   }}/>
   {renderReferences('character',characterHeading)}
   {renderReferences('location',locationHeading)}
   <div className="video-production-actions">
    {generatedCount===frameCount&&frameCount>0?
     <p role="status">{uk?'Кадри згенеровано.':'Frames generated.'}</p>:
     <button className="video-action" disabled={locked||!referencesReady} onClick={()=>setDialog('confirm')}>
      <Sparkles size={18}/>{uk?'Підтвердити й згенерувати кадри':'Confirm and generate frames'}
     </button>}
   </div>
   {generatedCount>0&&<section className="video-generated-frames" aria-label={framesHeading}>
    <h3>{framesHeading}</h3>
    <div className="video-generated-grid">{plan.shots.map((shot,index)=>{
     const number=index+1,src=previews[number],file=images[number];
     if(!src||!file)return null;
     const title=shot.title||`${uk?'Кадр':'Frame'} ${number}`;
     const extension=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
     const filename=`scene-${String(number).padStart(2,'0')}.${extension}`;
     return <article key={number}>
      <img src={src} alt={title} loading="lazy"/>
      <div className="video-generated-caption">
       <div><strong>{title}</strong><span>{timecode(shot.durationSeconds)}</span></div>
       <a className="studio-secondary" href={src} download={filename} aria-label={uk?`Завантажити кадр ${number}`:`Download frame ${number}`}>
        <Download size={16} aria-hidden="true"/>{uk?'Завантажити':'Download'}
       </a>
      </div>
     </article>;
    })}</div>
   </section>}
  </>}
  {dialog==='confirm'&&<Dialog title={uk?'Запустити генерацію кадрів?':'Generate frames?'} closeLabel={t.close} onClose={()=>setDialog(null)}>
   <p>{uk?`Кадрів до генерації: ${frameCount-generatedCount}. Запити OpenAI оплачуються з твого API-балансу.`:
    `OpenAI will generate images for ${frameCount-generatedCount} frames using your API balance.`}</p>
   <div className="dialog-actions"><button className="studio-secondary" onClick={()=>setDialog(null)}>{t.cancel}</button><button className="studio-primary" onClick={()=>void generate()}>{uk?'Запустити генерацію':'Start generation'}</button></div>
  </Dialog>}
  {dialog==='style'&&<Dialog title={t.stylesTitle} closeLabel={t.close} onClose={()=>setDialog(null)} className="video-style-dialog">
   <div className="video-style-gallery">{styles.map(item=><button key={item.id} aria-pressed={styleId===item.id} onClick={()=>{setStyleId(item.id);setDialog(null);}}>
    <VideoVisual kind="styles" index={item.image}/><span><strong>{item[language]}</strong><small>{uk?item.hintUk:item.hintEn}</small></span>
   </button>)}</div>
  </Dialog>}
 </section>;
}
