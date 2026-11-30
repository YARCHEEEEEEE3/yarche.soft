import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Film,LoaderCircle,Palette,Sparkles,Upload} from 'lucide-react';
import {brainApi,brainError,shotDurations,type Language,type ScenePreparation} from '../../brain/api';
import Dialog from '../Dialog';
import type {Project} from '../projects';
import {videoCopy} from './copy';
import {styles,timecode} from './model';
import VideoVisual from './Visual';
import {decodeSceneImage,sceneImages} from './sceneImages';
import './video.css';

type Props={
 language:Language;
 project:Project;
 projects:Project[];
 onSelect:(id:string)=>void;
 onChange:(value:ScenePreparation)=>void;
};

export default function SceneWorkspace({language,project,projects,onSelect,onChange}:Props){
 const uk=language==='uk',t=videoCopy[language];
 const saved=project.scenePreparation;
 const scenes=saved?.source===project.script&&saved.format===project.format?saved.plan.shots:[];
 const [styleId,setStyleId]=useState(saved?.style??'');
 const [shotDurationSeconds,setShotDurationSeconds]=useState(saved?.shotDurationSeconds??5);
 const [showStyles,setShowStyles]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const imageSetId=saved?.imageSetId??'initial';
 const [images,setImages]=useState<Record<number,Blob>>({});
 const [previews,setPreviews]=useState<Record<number,string>>({});
 const [imageNotice,setImageNotice]=useState<{text:string;error:boolean}|null>(null);
 const [importing,setImporting]=useState(false);
 const picker=useRef<HTMLInputElement>(null);
 const activeImport=useRef(false);
 useEffect(()=>{
  let current=true;
  setImages({});
  setImageNotice(null);
  if(scenes.length)void sceneImages(project.id,imageSetId).then(value=>{
   if(current)setImages(value);
  }).catch(()=>{if(current)setImageNotice({text:uk?'Не вдалося відкрити збережені картинки.':'Could not load saved images.',error:true});});
  return()=>{current=false;};
 },[project.id,imageSetId,scenes.length,uk]);
 useEffect(()=>{
  const urls=Object.fromEntries(Object.entries(images).map(([number,blob])=>[number,URL.createObjectURL(blob)]));
  setPreviews(urls);
  return()=>Object.values(urls).forEach(url=>URL.revokeObjectURL(url));
 },[images]);
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const style=styles.find(item=>item.id===styleId);
 const prepared=scenes.length>0&&saved?.style===styleId&&saved.shotDurationSeconds===shotDurationSeconds;

 async function importImages(files:File[]){
  if(!files.length||activeImport.current||!prepared)return;
  activeImport.current=true;
  setImporting(true);
  setImageNotice(null);
  const updates:Record<number,Blob>={};
  let skipped=0;
  try{
   for(const file of files){
    const match=/^scene-(\d+)\.(png|jpe?g|webp)$/i.exec(file.name);
    const number=Number(match?.[1]);
    if(!match||number<1||number>scenes.length||updates[number]||!await decodeSceneImage(file)){
     skipped++;
     continue;
    }
    updates[number]=file;
   }
   const count=Object.keys(updates).length;
   if(count)setImages(await sceneImages(project.id,imageSetId,updates));
   setImageNotice({
    text:uk?`Додано: ${count}. Пропущено: ${skipped}.`:`Added: ${count}. Skipped: ${skipped}.`,
    error:count===0,
   });
  }catch{
   setImageNotice({text:uk?'Не вдалося зберегти картинки в браузері.':'Could not save images in this browser.',error:true});
  }finally{activeImport.current=false;setImporting(false);}
 }

 async function prepare(){
  if(!style||controller.current||prepared||activeImport.current)return;
  const request=new AbortController();
  controller.current=request;
  setBusy(true);
  setError(null);
  const settings={style:style.id,format:project.format,shotDurationSeconds};
  try{
   const plan=await brainApi.analyze(project.script,language,settings,request.signal);
   if(!request.signal.aborted)onChange({...settings,plan,source:project.script,imageSetId:crypto.randomUUID()});
  }catch(err){if(!request.signal.aborted)setError(err);}
  finally{if(!request.signal.aborted){controller.current=null;setBusy(false);}}
 }

 function cancel(){
  controller.current?.abort();
  controller.current=null;
  setBusy(false);
 }

 return <section className="video-workspace" aria-label={t.title}>
  <div className="video-topline">
   <a href="#voice"><ArrowLeft size={14}/>{t.back}</a>
   <span>{t.step}</span>
   <select aria-label={t.project} disabled={busy||importing} value={project.id} onChange={event=>onSelect(event.target.value)}>
    {projects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
   </select>
  </div>
  <div className="video-introduction"><h2>{uk?'Сцени':'Scenes'}</h2></div>
  <div className="video-config video-production-config">
   <button className="video-style-picker" disabled={busy||importing} onClick={()=>setShowStyles(true)}>
    {style&&<VideoVisual kind="styles" index={style.image}/>}
    <span><small>{t.style}</small><strong>{style?.[language]??t.styles}</strong></span><Palette size={20}/>
   </button>
   <label><Film size={15}/>{uk?'Секунд на кадр':'Seconds per shot'}
    <select disabled={busy||importing} value={shotDurationSeconds} onChange={event=>setShotDurationSeconds(Number(event.target.value))}>
     {shotDurations.map(seconds=><option key={seconds} value={seconds}>{seconds} {t.seconds}</option>)}
    </select>
   </label>
  </div>
  <div className="video-start-panel video-production-actions">
   <button className="video-action" disabled={busy||importing||!style||prepared} onClick={()=>void prepare()}>
    {busy?<LoaderCircle className="video-spinner" size={18}/>:<Sparkles size={18}/>}
    {uk?'Підготувати сцени':'Prepare scenes'}
   </button>
   {busy&&<><span role="status">{uk?'Готуємо сцени…':'Preparing scenes…'}</span><button className="studio-secondary" onClick={cancel}>{t.cancel}</button></>}
   {prepared&&<span role="status">{uk?'Сцени готові':'Scenes ready'}</span>}
  </div>
  {error!=null&&<div className="script-file-error" role="alert"><p>{brainError(error,language)}</p><a href="#settings">{uk?'Налаштування OpenAI':'OpenAI settings'}</a></div>}
  {!!scenes.length&&<section aria-label={t.sceneGallery}>
   <h3>{t.sceneGallery} · {scenes.length}</h3>
   {!prepared&&<p>{uk?'Показано сцени з попередніми налаштуваннями.':'Showing scenes from the previous settings.'}</p>}
   <div className="video-import-actions">
    <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={event=>{
     const files=Array.from(event.target.files??[]);
     event.target.value='';
     void importImages(files);
    }}/>
    <button type="button" className="studio-secondary" disabled={!prepared||busy||importing} onClick={()=>picker.current?.click()}>
     <Upload size={16}/>{uk?'Імпортувати картинки':'Import images'}
    </button>
    <p>{uk?'Назви файли scene-01.png, scene-02.jpg тощо. PNG, JPG або WebP до 15 МБ.':'Name files scene-01.png, scene-02.jpg and so on. PNG, JPG or WebP up to 15 MB.'}</p>
    {imageNotice&&<p role={imageNotice.error?'alert':'status'}>{imageNotice.text}</p>}
   </div>
   <ol className="video-production-scenes">
    {scenes.map((scene,index)=><li key={index}><strong>{scene.title||`${t.scene} ${index+1}`}</strong><span>{timecode(scene.durationSeconds)}</span>
     {previews[index+1]&&<img className="video-scene-import-preview" src={previews[index+1]} loading="lazy" alt={scene.title||`${t.scene} ${index+1}`}/>}
    </li>)}
   </ol>
  </section>}
  {showStyles&&<Dialog title={t.stylesTitle} closeLabel={t.close} onClose={()=>setShowStyles(false)} className="video-style-dialog">
   <div className="video-style-gallery">{styles.map(item=><button key={item.id} aria-pressed={styleId===item.id} onClick={()=>{setStyleId(item.id);setShowStyles(false);}}>
    <VideoVisual kind="styles" index={item.image}/><span><strong>{item[language]}</strong><small>{uk?item.hintUk:item.hintEn}</small></span>
   </button>)}</div>
  </Dialog>}
 </section>;
}
