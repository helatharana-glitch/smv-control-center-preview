import React,{useEffect,useMemo,useState} from "react";
import {addDoc,collection,deleteDoc,doc,getDocs,serverTimestamp,writeBatch} from "firebase/firestore";

const clean=v=>String(v||"").trim();
const key=v=>clean(v).toLocaleLowerCase();

export default function CategoryFolderManager({db,user,subjectId,onError=()=>{},onNotice=()=>{}}){
 const [categories,setCategories]=useState([]);
 const [photoRows,setPhotoRows]=useState([]);
 const [videoRows,setVideoRows]=useState([]);
 const [loading,setLoading]=useState(false);
 const [name,setName]=useState("");
 const [editing,setEditing]=useState(null);
 const [busy,setBusy]=useState(false);

 async function refresh(){
  if(!subjectId){setCategories([]);setPhotoRows([]);setVideoRows([]);return;}
  setLoading(true);
  try{
   const [c,p,v]=await Promise.all([
    getDocs(collection(db,"subjects",subjectId,"official_categories")),
    getDocs(collection(db,"subjects",subjectId,"official_photo_mappings")),
    getDocs(collection(db,"subjects",subjectId,"official_video_mappings"))
   ]);
   setCategories(c.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>clean(a.name||a.categoryName).localeCompare(clean(b.name||b.categoryName))));
   setPhotoRows(p.docs.map(d=>({id:d.id,...d.data()})));
   setVideoRows(v.docs.map(d=>({id:d.id,...d.data()})));
  }catch(e){onError("Category දත්ත ලබාගැනීම අසාර්ථකයි: "+e.message);}
  finally{setLoading(false);}
 }
 useEffect(()=>{refresh();},[db,subjectId]);

 const usage=useMemo(()=>{
  const map={};
  [...photoRows,...videoRows].forEach(m=>{const n=clean(m.category);if(n)map[key(n)]=(map[key(n)]||0)+1;});
  return map;
 },[photoRows,videoRows]);

 async function audit(action,target,details={}){
  await addDoc(collection(db,"adminAuditLogs"),{adminUid:user.uid,adminEmail:user.email,action,target,details,createdAt:serverTimestamp()});
 }
 function beginEdit(c){setEditing(c);setName(clean(c.name||c.categoryName));}
 function cancel(){setEditing(null);setName("");}

 async function save(e){
  e.preventDefault();
  const value=clean(name);
  if(!subjectId){onError("පළමුව Subject එකක් තෝරන්න.");return;}
  if(!value){onError("Category නමක් ඇතුළත් කරන්න.");return;}
  if(value.length>60){onError("Category නම අක්ෂර 60කට වඩා දිගු විය නොහැක.");return;}
  if(categories.some(c=>key(c.name||c.categoryName)===key(value)&&c.id!==editing?.id)){onError("මෙම නමින් Category එකක් දැනටමත් තිබෙනවා.");return;}
  setBusy(true);
  try{
   if(editing){
    const oldName=clean(editing.name||editing.categoryName);
    const photoMatches=photoRows.filter(m=>key(m.category)===key(oldName));
    const videoMatches=videoRows.filter(m=>key(m.category)===key(oldName));
    const refs=[...photoMatches,...videoMatches];
    if(refs.length>450)throw new Error("එකවර ආරක්ෂිතව යාවත්කාලීන කළ හැකි සීමාව (450) ඉක්මවයි. Support review අවශ්‍යයි.");
    const batch=writeBatch(db);
    photoMatches.forEach(m=>batch.update(doc(db,"subjects",subjectId,"official_photo_mappings",m.id),{category:value,version:Number(m.version||1)+1,updatedAt:serverTimestamp(),updatedBy:user.uid}));
    videoMatches.forEach(m=>batch.update(doc(db,"subjects",subjectId,"official_video_mappings",m.id),{category:value,version:Number(m.version||1)+1,updatedAt:serverTimestamp(),updatedBy:user.uid}));
    batch.update(doc(db,"subjects",subjectId,"official_categories",editing.id),{name:value,categoryName:value,normalizedName:key(value),updatedAt:serverTimestamp(),updatedBy:user.uid});
    await batch.commit();
    await audit("category.rename",editing.id,{subjectId,from:oldName,to:value,updatedMappings:refs.length});
    onNotice("Category නම වෙනස් කළා. අදාළ Mappings "+refs.length+"ක් යාවත්කාලීන කළා.");
   }else{
    const id=key(value).normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu,"_").replace(/^_+|_+$/g,"").slice(0,80);
    if(!id)throw new Error("මෙම Category නමෙන් ID එකක් සෑදිය නොහැක.");
    await addDoc(collection(db,"subjects",subjectId,"official_categories"),{categoryId:id,name:value,categoryName:value,normalizedName:key(value),active:true,createdBy:user.uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),updatedBy:user.uid});
    await audit("category.create",id,{subjectId,name:value});
    onNotice("නව Category එක සෑදුවා.");
   }
   cancel();await refresh();
  }catch(e){onError("Category සුරැකීම අසාර්ථකයි: "+e.message);}
  finally{setBusy(false);}
 }

 async function remove(c){
  const value=clean(c.name||c.categoryName),count=usage[key(value)]||0;
  if(count){onError("මෙම Category එක Mappings "+count+"කට භාවිත වන නිසා මකා දැමිය නොහැක. පළමුව ඒවා වෙනත් Category එකකට මාරු කරන්න.");return;}
  if(!window.confirm('“'+value+'” Category එක මකා දැමීමට අවශ්‍යද?'))return;
  setBusy(true);
  try{
   await deleteDoc(doc(db,"subjects",subjectId,"official_categories",c.id));
   await audit("category.delete",c.id,{subjectId,name:value});
   await refresh();onNotice("Category එක මකා දැමුවා.");
  }catch(e){onError("Category මකා දැමීම අසාර්ථකයි: "+e.message);}
  finally{setBusy(false);}
 }

 if(!subjectId)return <div className="category-manager"><b>Category / Folder Management</b><p className="muted">Subject Folder එකක් තෝරන විට එහි Categories කළමනාකරණය කළ හැකියි.</p></div>;
 return <div className="category-manager">
  <div className="panel-head"><div><h3>📁 Category / Folder Management</h3><p>මෙම Subject එකේ නිල Photo සහ Video Mapping Categories කළමනාකරණය කරන්න.</p></div><span className="tag">{categories.length} Categories</span></div>
  <div className="category-manager-grid">
   <form className="category-create" onSubmit={save}>
    <label>{editing?"Category නම වෙනස් කරන්න":"නව Category එකක් සාදන්න"}<input value={name} maxLength={60} onChange={e=>setName(e.target.value)} placeholder="උදා: ජීව විද්‍යාව / Biology" disabled={busy}/></label>
    <div className="quick-actions"><button className="primary" disabled={busy||!name.trim()}>{busy?"සුරකිමින්...":editing?"නම යාවත්කාලීන කරන්න":"＋ Category එක එක් කරන්න"}</button>{editing&&<button type="button" className="outline" onClick={cancel}>අවලංගු කරන්න</button>}</div>
   </form>
   <div className="category-manager-list">
    {loading?<div className="empty">Categories ලබාගනිමින්...</div>:categories.length?categories.map(c=>{const n=clean(c.name||c.categoryName),count=usage[key(n)]||0;return <div className="category-manager-row" key={c.id}><div><b>{n}</b><small>{count} Mappings · {c.active===false?"Inactive":"Active"}</small></div><div><button className="text-btn" disabled={busy} onClick={()=>beginEdit(c)}>නම වෙනස් කරන්න</button><button className="danger-btn" disabled={busy||count>0} title={count?"Mappings භාවිත වන නිසා මකා දැමිය නොහැක":""} onClick={()=>remove(c)}>මකන්න</button></div></div>}):<div className="empty">මෙම Subject එකට තවම Category එකක් නැහැ.</div>}
   </div>
  </div>
  <p className="muted">ආරක්ෂාව: Mapping භාවිත කරන Category එකක් මකා දැමීම අවහිර කර ඇත. නම වෙනස් කළ විට අදාළ Photo සහ Video Mappings දෙකෙහිම Category අගය යාවත්කාලීන වේ.</p>
  <div className="category-common-note"><b>Common Categories:</b> දැනට Firestore Rules තුළ Common Category collection එකක් සඳහා වෙනම අවසරයක් නොමැති නිසා Common Category CRUD මෙහි සක්‍රීය කර නැත. Production Rules වෙනස් කිරීමෙන් තොරව එය සුරක්ෂිතව එක් කළ නොහැක.</div>
 </div>;
}
