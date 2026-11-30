import type {ReactNode} from 'react';
import {Download,FileText,Film,Folder,Mic} from 'lucide-react';
import type {StudioCopy} from './copy';
import type {Project} from './projects';
import './workflow.css';

const stages=[
 {id:'scripts',icon:FileText},
 {id:'voice',icon:Mic},
 {id:'video',icon:Film},
 {id:'export',icon:Download},
] as const;

export type WorkflowStage=typeof stages[number]['id'];

export function WorkflowNavigation({stage,t}:{stage:WorkflowStage;t:StudioCopy}){
 return <nav className="workflow-nav" aria-label={t.process}>
  {stages.map(({id,icon:Icon})=><a key={id} href={'#'+id} aria-current={stage===id?'step':undefined}>
   <Icon size={20} aria-hidden="true"/><span>{t[id]}</span>
  </a>)}
 </nav>;
}

export function WorkflowProjectBar({language,projects,selected,onSelect,disabled,children}:{
 language:'uk'|'en';
 projects:Project[];
 selected?:Project;
 onSelect:(id:string)=>void;
 disabled?:boolean;
 children?:ReactNode;
}){
 const uk=language==='uk';
 return <>
  <div className="workflow-project-bar"><label>
   <Folder size={17} aria-hidden="true"/>
   {projects.length?<select aria-label={uk?'Вибери проєкт':'Choose a project'} value={selected?.id??''} disabled={disabled} onChange={event=>onSelect(event.target.value)}>
    {projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}
   </select>:<span>{uk?'Немає проєкту':'No project'}</span>}
  </label></div>
  {children&&<div className="workflow-actions">{children}</div>}
 </>;
}
