type Images=Record<number,Blob>;
type ImageSet={revision:string;images:Images};

async function openImages():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('sakyra.scene-images',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('projects');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}

export async function sceneImages(projectId:string,revision:string,updates?:Record<number,Blob|null>):Promise<Images>{
 const db=await openImages();
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('projects',updates?'readwrite':'readonly');
   const store=tx.objectStore('projects'),request=store.get(projectId);
   let images:Images={};
   request.onsuccess=()=>{
    const saved:ImageSet|undefined=request.result;
    if(saved?.revision===revision)images=saved.images;
    if(updates){
     for(const [index,image] of Object.entries(updates)){
      if(image)images[Number(index)]=image;
      else delete images[Number(index)];
     }
     store.put({revision,images},projectId);
    }
   };
   tx.oncomplete=()=>resolve(images);
   tx.onabort=()=>reject(tx.error);
  });
 }finally{db.close();}
}

export async function decodeSceneImage(file:File){
 if(file.size>15*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))return false;
 try{
  const image=await createImageBitmap(file);
  image.close();
  return true;
 }catch{return false;}
}

export async function resizeSceneImage(file:Blob,width:number,height:number){
 const bitmap=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Canvas unavailable');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,width,height);
  const scale=Math.min(width/bitmap.width,height/bitmap.height);
  const w=bitmap.width*scale,h=bitmap.height*scale;
  ctx.drawImage(bitmap,(width-w)/2,(height-h)/2,w,h);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
   blob=>blob?resolve(blob):reject(Error('Image encoding failed')),'image/jpeg',0.88,
  ));
 }finally{bitmap.close();}
}

export function encodeSceneImage(blob:Blob){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result).split(',')[1]);
  reader.onerror=()=>reject(reader.error);
  reader.readAsDataURL(blob);
 });
}
