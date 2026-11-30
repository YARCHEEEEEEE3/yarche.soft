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

export async function sceneImages(projectId:string,revision:string,updates?:Images):Promise<Images>{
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
     images={...images,...updates};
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
