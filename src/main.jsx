import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { getFirestore, collection, doc, getDoc, getDocs, query, where, orderBy, limit, setDoc, addDoc, updateDoc, deleteDoc, serverTimestamp, runTransaction, writeBatch } from "firebase/firestore";
import "./style.css";
import MappingManagement from "./MappingManagement.jsx";
import SubjectDatabase from "./SubjectDatabase.jsx";

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const configured = Object.values(cfg).every(Boolean);
const firebaseApp = configured ? initializeApp(cfg) : null;
const auth = firebaseApp ? getAuth(firebaseApp) : null;
const db = firebaseApp ? getFirestore(firebaseApp) : null;
const provider = new GoogleAuthProvider();
const subjectNames = { buddhism:"බුද්ධ ධර්මය", sinhala:"සිංහල", history:"ඉතිහාසය", science:"විද්‍යාව", mathematics:"ගණිතය", english:"ඉංග්‍රීසි" };

function App(){
  const [user,setUser]=useState(null), [admin,setAdmin]=useState(false), [authBusy,setAuthBusy]=useState(false);
  const [tab,setTab]=useState("overview"), [teachers,setTeachers]=useState([]), [teacherQuery,setTeacherQuery]=useState(""), [selectedTeacher,setSelectedTeacher]=useState(null);
  const [subjects,setSubjects]=useState([]), [categories,setCategories]=useState([]), [mappings,setMappings]=useState([]), [submissions,setSubmissions]=useState([]);
  const [subjectId,setSubjectId]=useState(""), [kind,setKind]=useState("photo"), [filter,setFilter]=useState("");
  const [modal,setModal]=useState(false), [editing,setEditing]=useState(null), [saving,setSaving]=useState(false), [notice,setNotice]=useState("");
  const emptyForm=(type,categoryId="")=>({title:"",searchName:"",categoryId,mediaUrl:"",url1:"",url2:"",url3:"",url4:"",type});
  const [form,setForm]=useState(emptyForm("photo"));
  const [error,setError]=useState("");
  const importInputRef=useRef(null);
  useEffect(()=>{ if(!auth)return; return onAuthStateChanged(auth,async u=>{setUser(u);setAdmin(false);if(!u)return;try{const a=await getDoc(doc(db,"admins",u.uid));setAdmin(a.exists() && a.data().active===true);}catch(e){setError(e.message);}});},[]);
  useEffect(()=>{if(admin) loadBase();},[admin]);
  useEffect(()=>{if(admin && subjectId) loadMappings();},[admin,subjectId,kind]);
  async function loadBase(){
    try{
      const [ss,ts,ps]=await Promise.all([getDocs(collection(db,"subjects")),getDocs(collection(db,"teachers")),getDocs(query(collection(db,"pendingSubmissions"),orderBy("createdAt","desc"),limit(100)))]);
      const sl=ss.docs.map(d=>({id:d.id,...d.data()})); setSubjects(sl); if(!subjectId&&sl.length)setSubjectId(sl[0].id);
      setTeachers(ts.docs.map(d=>({id:d.id,...d.data()}))); setSubmissions(ps.docs.map(d=>({id:d.id,...d.data()})));
    }catch(e){setError("දත්ත ලබාගැනීම අසාර්ථකයි: "+e.message);}
  }
  async function loadMappings(){
    try{
      const base=collection(db,"subjects",subjectId,"official_mappings");
      const [ms,cs]=await Promise.all([getDocs(query(base,where("type","==",kind))),getDocs(collection(db,"subjects",subjectId,"official_categories"))]);
      setMappings(ms.docs.map(d=>({id:d.id,...d.data()})));setCategories(cs.docs.map(d=>({id:d.id,...d.data()})));
    }catch(e){setError("Mappings ලබාගැනීම අසාර්ථකයි: "+e.message);}
  }
  async function login(){setAuthBusy(true);setError("");try{await signInWithPopup(auth,provider);}catch(e){setError(e.message);}finally{setAuthBusy(false);}}
  async function audit(action,target,details={}){await addDoc(collection(db,"adminAuditLogs"),{adminUid:user.uid,adminEmail:user.email,action,target,details,createdAt:serverTimestamp()});}
  function openNew(){setEditing(null);setForm(emptyForm(kind,categories[0]?.id||""));setModal(true);}
  function openEdit(m){setEditing(m);setForm({title:m.title||m.sinhalaPhrase||m.sinhalaTitle||"",searchName:m.searchName||m.englishQuery||"",categoryId:m.categoryId||m.category||"",mediaUrl:m.mediaUrl||m.targetPhotoUrl1||m.youtubeUrl||m.targetVideoUrl1||"",url1:m.targetPhotoUrl1||m.targetVideoUrl1||m.mediaUrl||"",url2:m.targetPhotoUrl2||m.targetVideoUrl2||"",url3:m.targetPhotoUrl3||m.targetVideoUrl3||"",url4:m.targetPhotoUrl4||m.targetVideoUrl4||"",type:m.type||kind});setModal(true);}
  async function saveMapping(e){e.preventDefault();setSaving(true);setError("");try{
    const ref=editing?doc(db,"subjects",subjectId,"official_mappings",editing.id):doc(collection(db,"subjects",subjectId,"official_mappings"));
    const categoryName=categories.find(c=>c.id===form.categoryId)?.name||form.categoryId;
    const urls=[form.url1,form.url2,form.url3,form.url4].map((v,i)=>v.trim()||(i===0?form.mediaUrl.trim():""));
    const payload={...form,subjectId,enabled:editing?.enabled??true,connected:editing?.connected??true,updatedAt:serverTimestamp(),updatedBy:user.uid,
      ...(kind==="photo"?{sinhalaPhrase:form.title,englishQuery:form.searchName,category:categoryName,targetPhotoUrl1:urls[0],targetPhotoUrl2:urls[1],targetPhotoUrl3:urls[2],targetPhotoUrl4:urls[3]}:{sinhalaTitle:form.title,searchName:form.searchName,category:categoryName,youtubeUrl:urls[0],targetVideoUrl1:urls[0],targetVideoUrl2:urls[1],targetVideoUrl3:urls[2],targetVideoUrl4:urls[3]})};
    if(editing)await setDoc(ref,payload,{merge:true});else await setDoc(ref,{...payload,createdAt:serverTimestamp(),createdBy:user.uid});
    await audit(editing?"mapping.update":"mapping.create",ref.id,{subjectId,type:kind});setModal(false);await loadMappings();setNotice("Mapping සුරැකුණා.");
  }catch(e){setError(e.message);}finally{setSaving(false);}}
  async function toggleMapping(m,field){try{await updateDoc(doc(db,"subjects",subjectId,"official_mappings",m.id),{[field]:!m[field],updatedAt:serverTimestamp(),updatedBy:user.uid});await audit("mapping."+field,m.id,{value:!m[field]});await loadMappings();}catch(e){setError(e.message);}}
  async function removeMapping(m){if(!confirm("මෙම නිල mapping එක මකා දමන්නද?"))return;try{await deleteDoc(doc(db,"subjects",subjectId,"official_mappings",m.id));await audit("mapping.delete",m.id);await loadMappings();}catch(e){setError(e.message);}}
  function exportAndroidBackup(){
    const entries=mappings.map(m=>kind==="photo"?({
      sinhalaPhrase:m.sinhalaPhrase||m.title||"",
      englishQuery:m.englishQuery||m.searchName||"",
      category:m.category||categories.find(c=>c.id===m.categoryId)?.name||m.categoryId||"",
      ...Object.fromEntries([1,2,3,4].map(n=>[`targetPhotoUrl${n}`,m[`targetPhotoUrl${n}`]||""]))
    }):({
      sinhalaTitle:m.sinhalaTitle||m.title||"",
      searchName:m.searchName||"",
      category:m.category||categories.find(c=>c.id===m.categoryId)?.name||m.categoryId||"",
      youtubeUrl:m.youtubeUrl||m.targetVideoUrl1||"",
      ...Object.fromEntries([1,2,3,4].map(n=>[`targetVideoUrl${n}`,m[`targetVideoUrl${n}`]||""]))
    }));
    const backup={formatVersion:1,appVersion:"SMV Control Center",exportedAt:new Date().toISOString(),manualSearch:{categories:kind==="photo"?categories.map(c=>c.name):[],entries:kind==="photo"?entries:[]},manualVideoSearch:{categories:kind==="video"?categories.map(c=>c.name):[],entries:kind==="video"?entries:[]}};
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`sermon-vision-${kind}-mappings.json`;a.click();URL.revokeObjectURL(url);
  }
  async function importAndroidBackup(event){
    const file=event.target.files?.[0];if(!file)return;setError("");setNotice("");
    try{
      const backup=JSON.parse(await file.text());
      const section=kind==="photo"?backup.manualSearch:backup.manualVideoSearch;
      const entries=section?.entries;
      if(!Array.isArray(entries))throw new Error("Backup ගොනුවේ Mapping ලැයිස්තුව නිවැරදි නැහැ.");
      const categoryNames=[...(Array.isArray(section.categories)?section.categories:[]),...entries.map(x=>x?.category||"")].map(x=>String(x||"").trim()).filter(Boolean);
      const categoryMap=new Map(categories.map(c=>[String(c.name||"").trim().toLowerCase(),c.id]));
      const categoryBatch=writeBatch(db);let categoryWrites=0;
      for(const name of new Set(categoryNames)){if(!categoryMap.has(name.toLowerCase())){const ref=doc(collection(db,"subjects",subjectId,"official_categories"));categoryBatch.set(ref,{name,createdAt:serverTimestamp(),createdBy:user.uid});categoryMap.set(name.toLowerCase(),ref.id);categoryWrites++;}}
      if(categoryWrites)await categoryBatch.commit();
      const existing=new Set(mappings.map(m=>String(m.title||m.sinhalaPhrase||m.sinhalaTitle||"").trim().toLowerCase()+"|"+String(m.searchName||m.englishQuery||"").trim().toLowerCase()));
      const pending=[];let skipped=0;
      for(const item of entries){
        const title=String(kind==="photo"?(item.sinhalaPhrase||item.sinhala||""):(item.sinhalaTitle||"")).trim();
        const searchName=String(kind==="photo"?(item.englishQuery||item.english||""):(item.searchName||"")).trim();
        const key=title.toLowerCase()+"|"+searchName.toLowerCase();
        if(!title||!searchName||existing.has(key)){skipped++;continue;}
        existing.add(key);
        const category=String(item.category||"").trim();const categoryId=categoryMap.get(category.toLowerCase())||"";
        const urls=kind==="photo"?[1,2,3,4].map(n=>String(item[`targetPhotoUrl${n}`]||"")):[1,2,3,4].map(n=>String(item[`targetVideoUrl${n}`]||""));
        const payload={type:kind,title,searchName,categoryId,category,subjectId,enabled:true,connected:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),createdBy:user.uid,updatedBy:user.uid};
        if(kind==="photo")Object.assign(payload,{sinhalaPhrase:title,englishQuery:searchName,targetPhotoUrl1:urls[0],targetPhotoUrl2:urls[1],targetPhotoUrl3:urls[2],targetPhotoUrl4:urls[3]});
        else Object.assign(payload,{sinhalaTitle:title,youtubeUrl:String(item.youtubeUrl||urls[0]||""),targetVideoUrl1:urls[0]||String(item.youtubeUrl||""),targetVideoUrl2:urls[1],targetVideoUrl3:urls[2],targetVideoUrl4:urls[3]});
        pending.push(payload);
      }
      for(let offset=0;offset<pending.length;offset+=400){const batch=writeBatch(db);for(const payload of pending.slice(offset,offset+400)){const ref=doc(collection(db,"subjects",subjectId,"official_mappings"));batch.set(ref,payload);}await batch.commit();}
      await audit("mapping.import",kind,{added:pending.length,skipped,categoriesAdded:categoryWrites});await loadMappings();setNotice(`Import අවසන්: ${pending.length}ක් එක් කළා, ${skipped}ක් මඟහැරියා.`);
    }catch(e){setError("Import අසාර්ථකයි: "+e.message);}finally{event.target.value="";}
  }
  async function saveCategory(){const name=prompt("නව Category නම ඇතුළත් කරන්න:");if(!name?.trim())return;try{const ref=doc(collection(db,"subjects",subjectId,"official_categories"));await setDoc(ref,{name:name.trim(),createdAt:serverTimestamp(),createdBy:user.uid});await audit("category.create",ref.id,{name});await loadMappings();}catch(e){setError(e.message);}}
  async function renameCategory(c){const name=prompt("නව Category නම ඇතුළත් කරන්න:",c.name||"");if(!name?.trim()||name.trim()===(c.name||""))return;try{const all=await getDocs(collection(db,"subjects",subjectId,"official_mappings"));const matches=all.docs.filter(d=>d.data().categoryId===c.id||d.data().category===c.name||d.data().category===c.id);await updateDoc(doc(db,"subjects",subjectId,"official_categories",c.id),{name:name.trim(),updatedAt:serverTimestamp(),updatedBy:user.uid});await Promise.all(matches.map(d=>updateDoc(d.ref,{category:name.trim(),categoryId:c.id,updatedAt:serverTimestamp(),updatedBy:user.uid})));await audit("category.rename",c.id,{from:c.name,to:name.trim(),migratedMappings:matches.length});await loadMappings();setNotice("Category නම වෙනස් කළා.");}catch(e){setError(e.message);}}
  async function deleteCategory(c){if(!confirm("මෙම Category එක මකා දමන්නද?"))return;try{const all=await getDocs(collection(db,"subjects",subjectId,"official_mappings"));const used=all.docs.some(d=>d.data().categoryId===c.id||d.data().category===c.name||d.data().category===c.id);if(used){setError("මෙම Category එක Mapping කිහිපයක භාවිත වන නිසා මුලින් ඒවා වෙනත් Category එකකට මාරු කරන්න.");return;}await deleteDoc(doc(db,"subjects",subjectId,"official_categories",c.id));await audit("category.delete",c.id,{name:c.name});await loadMappings();setNotice("Category එක මකා දැමුවා.");}catch(e){setError(e.message);}}
  async function reviewSubmission(s,approved){try{const pendingRef=doc(db,"pendingSubmissions",s.id);const targetRef=doc(collection(db,"subjects",s.subjectId,"official_mappings"));await runTransaction(db,async tx=>{const current=await tx.get(pendingRef);if(!current.exists()||current.data().status!=="pending")throw new Error("මෙම යෝජනාව දැනටමත් සමාලෝචනය කර ඇත.");tx.update(pendingRef,{status:approved?"approved":"rejected",reviewedAt:serverTimestamp(),reviewedBy:user.uid});if(approved)tx.set(targetRef,{...s.mapping,subjectId:s.subjectId,enabled:true,connected:true,createdAt:serverTimestamp(),createdBy:user.uid,sourceSubmissionId:s.id});});await audit(approved?"submission.approve":"submission.reject",s.id);await loadBase();setNotice(approved?"Submission අනුමත කර නිල Mapping එකට එක් කළා.":"Submission ප්‍රතික්ෂේප කළා.");}catch(e){setError(e.message);}}
  const visibleMappings=useMemo(()=>mappings.filter(m=>[m.title,m.sinhalaPhrase,m.sinhalaTitle,m.searchName,m.englishQuery,m.mediaUrl,m.categoryId,m.category].join(" ").toLowerCase().includes(filter.toLowerCase())),[mappings,filter]);
  const matchingTeachers=teachers.filter(t=>[t.teacherId,t.name,t.email,t.subjectId].join(" ").toLowerCase().includes(teacherQuery.toLowerCase()));
  if(!configured)return <SetupScreen/>;
  if(!user)return <div className="login-page"><div className="login-card"><div className="logo">S</div><p className="kicker">SERMON VISION PLATFORM</p><h1>SMV Control Center</h1><p>නිල Mapping පද්ධතිය පාලනය කිරීම සඳහා Admin ගිණුමෙන් පිවිසෙන්න.</p><button className="primary wide" onClick={login} disabled={authBusy}>{authBusy?"සම්බන්ධ වෙමින්...":"Google ගිණුමෙන් පිවිසෙන්න"}</button>{error&&<p className="error">{error}</p>}<small>අවසරලත් Admin ගිණුම් සඳහා පමණි.</small></div></div>;
  if(!admin)return <div className="login-page"><div className="login-card"><div className="logo">!</div><h1>Admin අවසර නැත</h1><p>{user.email} ගිණුමට SMV Control Center පාලන අවසර ලබාදී නැහැ.</p><button className="outline wide" onClick={()=>signOut(auth)}>වෙනත් ගිණුමකින් පිවිසෙන්න</button>{error&&<p className="error">{error}</p>}</div></div>;
  return <div className="layout"><aside className="sidebar"><div className="brand"><div className="brand-mark">S</div><div><b>SMV</b><small>CONTROL CENTER</small></div></div><div className="side-label">ප්‍රධාන පාලනය</div>{[["overview","▦","සාරාංශය"],["teachers","♙","ගුරුවරු"],["subjects","◫","Subject Database"],["mappingHub","⇄","නිල Mapping Management"],["activity","◷","ක්‍රියාකාරකම්"]].map(([id,ic,label])=><button key={id} className={"side-item "+(tab===id?"active":"")} onClick={()=>setTab(id)}><span>{ic}</span>{label}{id==="submissions"&&submissions.filter(s=>s.status==="pending").length>0&&<i className="count">{submissions.filter(s=>s.status==="pending").length}</i>}</button>)}<div className="side-bottom"><span className="online-dot"/> Firebase සම්බන්ධයි<br/><small>{user.email}</small><button className="logout" onClick={()=>signOut(auth)}>ඉවත් වන්න</button></div></aside>
  <main className="main"><header className="topbar"><div><div className="eyebrow">SERMON VISION / ADMINISTRATION</div><h1>{({overview:"පාලන සාරාංශය",teachers:"ගුරු කළමනාකරණය",subjects:"Subject Database",mappings:"නිල Mapping ගබඩාව",submissions:"ගුරු යෝජනා",activity:"පාලන ක්‍රියාකාරකම්",mappingHub:"Mapping Management"})[tab]}</h1></div><div className="admin-pill"><span className="online-dot"/> Admin</div></header>
  {error&&<div className="alert">{error}<button onClick={()=>setError("")}>×</button></div>}{notice&&<div className="success">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
  {tab==="overview"&&<><div className="welcome"><div><span className="kicker">CONTROL CENTER</span><h2>ආයුබෝවන්, Admin</h2><p>ගුරුවරුන්, විෂයයන් සහ නිල Mapping බෙදාහැරීම මෙතැනින් පාලනය කරන්න.</p></div><div className="welcome-icon">◈</div></div><div className="stats"><Stat label="ලියාපදිංචි ගුරුවරු" value={teachers.length} icon="♙"/><Stat label="විෂයයන්" value={subjects.length} icon="▦"/><Stat label="අනුමැතිය බලාපොරොත්තුවෙන්" value={submissions.filter(s=>s.status==="pending").length} icon="⇧"/><Stat label="දැනට පෙන්වන නිල Mappings" value={mappings.filter(m=>m.enabled&&m.connected).length} icon="▤"/></div><section className="panel"><h3>ඉක්මන් ක්‍රියා</h3><div className="quick-actions"><button type="button" onClick={()=>{setTab("teachers");window.scrollTo({top:0,behavior:"smooth"});}}>ගුරුවරයෙකු සොයන්න →</button><button type="button" onClick={()=>{setTab("mappingHub");window.scrollTo({top:0,behavior:"smooth"});}}>නිල Mapping කළමනාකරණය →</button><button type="button" onClick={()=>{setTab("mappingHub");window.scrollTo({top:0,behavior:"smooth"});}}>ගුරු යෝජනා සමාලෝචනය →</button></div></section></>}
  {tab==="subjects"&&<SubjectDatabase db={db} user={user} onError={setError} onNotice={setNotice}/>}
  {tab==="mappingHub"&&<MappingManagement db={db} user={user} subjects={subjects} onError={setError} onNotice={setNotice}/>}
  {tab==="teachers"&&<section className="panel"><div className="panel-head"><div><h3>ගුරුවරුන් සොයන්න</h3><p>Teacher ID, නම හෝ Email මඟින් සොයන්න.</p></div><span className="muted">{teachers.length} records</span></div><input className="search" placeholder="Teacher ID / නම / Email..." value={teacherQuery} onChange={e=>setTeacherQuery(e.target.value)}/><div className="table-wrap"><table><thead><tr><th>Teacher ID</th><th>නම</th><th>Email</th><th>විෂය</th><th>තත්ත්වය</th><th></th></tr></thead><tbody>{matchingTeachers.map(t=><tr key={t.id}><td>{t.teacherId||t.id}</td><td>{t.name||"—"}</td><td>{t.email||"—"}</td><td>{t.authorizedSubjectId||t.subjectId||"—"}</td><td><span className="tag">{t.status||"registered"}</span></td><td><button className="text-btn" onClick={()=>setSelectedTeacher(t)}>විස්තර</button></td></tr>)}</tbody></table>{!matchingTeachers.length&&<Empty text="ගැළපෙන ගුරුවරුන් හමු නොවීය."/ >}</div>{selectedTeacher&&<div className="detail"><button className="close" onClick={()=>setSelectedTeacher(null)}>×</button><h3>ගුරු විස්තර</h3><p><b>Teacher ID:</b> {selectedTeacher.teacherId||selectedTeacher.id}</p><p><b>නම:</b> {selectedTeacher.name||"—"}</p><p><b>Email:</b> {selectedTeacher.email||"—"}</p><p><b>අවසරලත් විෂය:</b> {selectedTeacher.authorizedSubjectId||"—"}</p></div>}</section>}
  {tab==="mappings"&&<section className="panel"><div className="panel-head"><div><h3>නිල Mapping කළමනාකරණය</h3><p>ගුරුවරුන්ගේ යෙදුම් වෙත බෙදාහරින මධ්‍යම නිල දත්ත.</p></div><button className="primary" onClick={openNew}>＋ Mapping එකක් එක් කරන්න</button></div><div className="toolbar"><select value={subjectId} onChange={e=>setSubjectId(e.target.value)}>{subjects.map(s=><option key={s.id} value={s.id}>{s.name||subjectNames[s.id]||s.id}</option>)}</select><div className="tabs"><button className={kind==="photo"?"selected":""} onClick={()=>setKind("photo")}>Photo</button><button className={kind==="video"?"selected":""} onClick={()=>setKind("video")}>Video</button></div><input className="search compact" placeholder="Mapping සොයන්න..." value={filter} onChange={e=>setFilter(e.target.value)}/><button className="outline" onClick={saveCategory}>＋ Category</button><button className="outline" onClick={exportAndroidBackup}>Export JSON</button><button className="outline" onClick={()=>importInputRef.current?.click()}>Import Android Backup</button><input ref={importInputRef} type="file" accept="application/json,.json" hidden onChange={importAndroidBackup}/></div><div className="category-chips">{categories.map(c=><span key={c.id} className="category-chip">{c.name}<button title="නම වෙනස් කරන්න" onClick={()=>renameCategory(c)}>✎</button><button title="මකන්න" onClick={()=>deleteCategory(c)}>×</button></span>)}</div><div className="table-wrap"><table><thead><tr><th>මාතෘකාව</th><th>Search Name</th><th>Category</th><th>තත්ත්වය</th><th>සම්බන්ධතාව</th><th>ක්‍රියා</th></tr></thead><tbody>{visibleMappings.map(m=><tr key={m.id}><td>{m.title||m.sinhalaPhrase||m.sinhalaTitle||"—"}</td><td>{m.searchName||m.englishQuery||"—"}</td><td>{categories.find(c=>c.id===m.categoryId)?.name||m.category||m.categoryId||"—"}</td><td><button className={"switch "+(m.enabled?"on":"")} onClick={()=>toggleMapping(m,"enabled")}>{m.enabled?"Enabled":"Disabled"}</button></td><td><button className={"switch "+(m.connected?"on":"")} onClick={()=>toggleMapping(m,"connected")}>{m.connected?"Connected":"Disconnected"}</button></td><td><button className="text-btn" onClick={()=>openEdit(m)}>සංස්කරණය</button><button className="danger-btn" onClick={()=>removeMapping(m)}>මකන්න</button></td></tr>)}</tbody></table>{!visibleMappings.length&&<Empty text="මෙම විෂයට තවම නිල Mappings නැත."/ >}</div></section>}
  {tab==="submissions"&&<section className="panel"><div className="panel-head"><div><h3>ගුරු Mapping යෝජනා</h3><p>අනුමත කළ පසු පමණක් නිල ගබඩාවට එක්වේ.</p></div></div>{submissions.filter(s=>s.status==="pending").map(s=><div className="submission" key={s.id}><div><b>{s.mapping?.title||s.title||"Untitled"}</b><p>{s.teacherId||s.teacherUid} · {s.subjectId} · {s.mapping?.type||"photo"}</p><small>{s.mapping?.searchName||s.mapping?.mediaUrl||""}</small></div><div><button className="primary small" onClick={()=>reviewSubmission(s,true)}>අනුමත කරන්න</button><button className="danger-btn" onClick={()=>reviewSubmission(s,false)}>ප්‍රතික්ෂේප</button></div></div>)}{!submissions.some(s=>s.status==="pending")&&<Empty text="අනුමැතිය බලාපොරොත්තුවෙන් යෝජනා නැත."/ >}</section>}
  {tab==="activity"&&<section className="panel"><div className="panel-head"><div><h3>පාලන ක්‍රියාකාරකම්</h3><p>Admin විසින් සිදුකළ වෙනස්කම්.</p></div></div><AuditList db={db}/></section>}
  </main>{modal&&<div className="modal-backdrop"><form className="modal" onSubmit={saveMapping}><button type="button" className="close" onClick={()=>setModal(false)}>×</button><h2>{editing?"Mapping සංස්කරණය":"නව නිල Mapping"}</h2><label>සිංහල මාතෘකාව<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label><label>English Search Name<input required value={form.searchName} onChange={e=>setForm({...form,searchName:e.target.value})}/></label><label>Category<select value={form.categoryId} onChange={e=>setForm({...form,categoryId:e.target.value})}><option value="">තෝරන්න</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>{kind==="photo"?"Target Photo URLs (උපරිම 4)":"Target Video URLs (උපරිම 4)"}{[1,2,3,4].map(n=><input key={n} type="url" placeholder={`${kind==="photo"?"Photo":"Video"} URL ${n}${n===1?" (අවශ්‍යයි)": " (විකල්ප)"}`} required={n===1} value={form[`url${n}`]} onChange={e=>setForm({...form,[`url${n}`]:e.target.value,mediaUrl:n===1?e.target.value:form.mediaUrl})}/>)}</label><div className="modal-actions"><button type="button" className="outline" onClick={()=>setModal(false)}>අවලංගු කරන්න</button><button className="primary" disabled={saving}>{saving?"සුරකිමින්...":"සුරකින්න"}</button></div></form></div>}</div>;
}
function Stat({label,value,icon}){return <div className="stat"><div className="stat-icon">{icon}</div><div><strong>{value}</strong><span>{label}</span></div></div>}
function Empty({text}){return <div className="empty">{text}</div>}
function AuditList({db}){const [items,setItems]=useState([]);useEffect(()=>{getDocs(query(collection(db,"adminAuditLogs"),orderBy("createdAt","desc"),limit(50))).then(s=>setItems(s.docs.map(d=>({id:d.id,...d.data()})))).catch(()=>{});},[db]);return items.length?<div className="audit-list">{items.map(i=><div key={i.id}><b>{i.action}</b><span>{i.adminEmail} · {i.target}</span></div>)}</div>:<Empty text="ක්‍රියාකාරකම් තවම නැත."/>}
function SetupScreen(){return <div className="login-page"><div className="login-card setup"><div className="logo">S</div><p className="kicker">SMV CONTROL CENTER</p><h1>Firebase සම්බන්ධතාව සකස් කළ යුතුයි</h1><p>වෙබ් යෙදුම Firebase Authentication සහ Firestore වෙත සම්බන්ධ වීමට Firebase Web App config එක අවශ්‍යයි.</p><ol><li>Firebase project: <b>sermon-vision-mapping</b></li><li>Web App config values පහත environment variables ලෙස යොදන්න.</li></ol><code>VITE_FIREBASE_API_KEY<br/>VITE_FIREBASE_AUTH_DOMAIN<br/>VITE_FIREBASE_PROJECT_ID<br/>VITE_FIREBASE_APP_ID</code><p>Client secret එකක් මෙහි අවශ්‍ය නැත.</p></div></div>}
createRoot(document.getElementById("root")).render(<App/>);
