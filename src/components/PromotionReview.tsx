"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ArrowRight, GraduationCap, History, ListOrdered, RefreshCw, Users } from "lucide-react";
import { nextGrade } from "@/lib/grade-order";
import { formatDateTime } from "@/lib/format";

type Target = {id:string; name:string; section:string; capacity?:number; count?:number};
type Source = {id:string; name:string; grade:string; section:string; count:number; suggested:string; targets:Target[]};
type Pupil = {id:string; admissionNo:string; rollNumber:string|null; moved:boolean; user:{name:string}};
type Plan = {session:string; sources:Source[]; grades:string[]; previous:string; order:string[];
  history:{kind:string;id:string; student:Pupil; actor:string; fromClass:string; toClass:string|null; movedAt:string}[]};

function sectionName(room:{name:string;section:string}) {
  return room.name.toUpperCase().endsWith(" "+room.section.toUpperCase()) ? room.name : room.name+" · "+room.section;
}

const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6";
const field = "mt-2 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-3 text-base font-medium text-slate-900 focus:ring-2 focus:ring-indigo-300";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const primary = "rounded-xl bg-indigo-700 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-40";

async function post(body:Record<string,unknown>) {
  const res = await fetch("/api/settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not complete the request.");
  return data;
}

export function PromotionReview({role}:{role:string}) {
  const teacher = role==="TEACHER";
  const [plan,setPlan] = useState<Plan>();
  const [revision,refresh] = useState(0);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [view,setView] = useState("move");
  const [busy,setBusy] = useState(false);
  const [sourceId,setSource] = useState("");
  useEffect(()=>{
    let live=true;
    setError("");
    post({action:"promotion_options"}).then(data=>{if(live) setPlan(data);})
      .catch(e=>{if(live) setError(e.message);});
    return ()=>{live=false;};
  },[revision]);

  function reload(message="") {
    setNotice(message);
    setPlan(undefined);
    refresh(i=>i+1);
  }
  async function save(body:Record<string,unknown>,message:string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post(body);
      reload(message);
    } catch(e) {
      setError(e instanceof Error ? e.message : "Refresh and check the register before retrying.");
    } finally {setBusy(false);}
  }
  const source=plan?.sources.find(r=>r.id===sourceId);
  return <div className="space-y-5 text-slate-900">
    <div className="relative flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-indigo-950 p-4 text-white sm:p-7">
      <div>
        <p className="text-sm font-semibold text-indigo-200">Academic session · {plan?.session || "…"}</p>
        <h2 className="mt-1 text-2xl font-bold">Class promotion</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-100">{teacher ?
          "Move students from your own class to the same section of the next grade. Ask the office about other moves." :
          "Start with the highest class to free seats. Move selected students in batches or graduate school leavers."}</p>
      </div>
      <button aria-label="Refresh" className={button+" max-sm:absolute max-sm:right-3 max-sm:top-3 max-sm:px-3"} disabled={busy} onClick={()=>reload()}><RefreshCw size={16}/> <span className="hidden sm:inline">Refresh</span></button>
    </div>
    {!teacher && <div className="grid grid-cols-3 gap-2 sm:flex">
      {([["move","Move students",Users],["order","Class order",ListOrdered],["history","Recent moves",History]] as const).map(([id,label,Icon])=>
        <button key={id} disabled={busy} aria-pressed={view===id} className={button+" max-sm:flex-col max-sm:px-1 max-sm:text-xs "+(view===id?"ring-2 ring-indigo-500":"")}
          onClick={()=>{setView(id);setNotice("");setError("");}}><Icon size={17}/>{label}</button>)}
    </div>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900">{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-900">{error} Refresh before retrying.</p>}
    {!plan && !error && <p role="status">Loading classes…</p>}
    {plan && <fieldset className="min-w-0 space-y-5" disabled={busy}>
      {view==="order" ? <Order plan={plan} admin={role==="ADMIN"} save={save}/> :
      view==="history" ? <section className={card}>
        <h3 className="text-lg font-bold">Latest 50 moves · {plan.session}</h3>
        {!plan.history.length && <p className="mt-3 text-slate-500">No moves recorded this session.</p>}
        {plan.history.map(h=><div key={h.id} className="mt-3 grid gap-2 border-t border-slate-100 pt-4 text-sm sm:grid-cols-3">
          <div><strong>{h.student.user.name}</strong><p>{h.student.admissionNo}</p></div>
          <div>{h.fromClass} → {h.kind==="REPEAT_FAILED"?"Repeat · Failed":h.kind==="REPEAT_OTHER"?"Repeat · Other":h.toClass || "Graduated"}</div><div>{h.actor}<p className="text-slate-500">{formatDateTime(h.movedAt)}</p></div>
        </div>)}
      </section> : !plan.sources.length ? <p className={card}>{teacher?"No class assigned to you as class teacher.":"Create classrooms in Academics first."}</p> :
      <Move key={sourceId} plan={plan} source={source} teacher={teacher} save={save} choose={id=>{setSource(id);setError("");setNotice("");}}/>}
    </fieldset>}
  </div>;
}

type Save = (body:Record<string,unknown>,message:string)=>Promise<void>;
function Order({plan,admin,save}:{plan:Plan;admin:boolean;save:Save}) {
  const start=[...new Set([...plan.order,...plan.grades])].filter(g=>plan.grades.includes(g));
  const [order,setOrder]=useState(start);
  const [reset,setReset]=useState(!plan.order.length);
  function swap(i:number,j:number) {
    const next=[...order];
    [next[i],next[j]]=[next[j],next[i]];
    setOrder(next);
    setReset(false);
  }
  const draft=reset?[]:order;
  const destination=(grade:string,list:string[])=>plan.grades.find(g=>nextGrade(grade,g,list)) || "No next grade";
  const changes=plan.grades.filter(g=>destination(g,draft)!==destination(g,plan.order));
  const dirty=JSON.stringify(draft)!==plan.previous;
  return <section className={card}>
    <h3 className="text-xl font-bold">Class order · कक्षा क्रम</h3>
    <p className="my-3 text-sm leading-6 text-slate-600">{admin?"Use the arrows to position local grades. Keep numbered classes in ascending order.":"Only the owner can edit this order."} Sections stay together. The standard order never skips a missing grade. A saved custom order links adjacent rows.</p>
    <p className="mb-3 text-sm font-medium text-indigo-700">{reset?"Standard progression":"Custom progression"}</p>
    {order.map((grade,i)=><div key={grade} className="flex flex-wrap items-center gap-3 border-t border-slate-100 py-3">
      <span className="w-7 text-center text-sm font-bold text-indigo-600">{i+1}</span>
      <div className="min-w-0 flex-1"><strong>{grade}</strong><p className="text-sm text-slate-500">Sections · {plan.sources.filter(s=>s.grade===grade).map(s=>s.section).join(", ")}</p></div>
      {admin && <div className="flex gap-2"><button className={button} aria-label={"Move "+grade+" up"} disabled={!i} onClick={()=>swap(i,i-1)}><ArrowUp size={16}/></button>
      <button className={button} aria-label={"Move "+grade+" down"} disabled={i===order.length-1} onClick={()=>swap(i,i+1)}><ArrowDown size={16}/></button></div>}
    </div>)}
    {admin && <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
      <label className="mb-3 flex items-center gap-2"><input type="checkbox" checked={!reset} onChange={e=>{setReset(!e.target.checked);if(!e.target.checked)setOrder(plan.grades);}}/>Use this exact list as the promotion order</label>
      <h4 className="font-bold">Impact on future promotions</h4>
      {changes.map(g=><p key={g} className="mt-2">{g} · {destination(g,plan.order)} → <strong>{destination(g,draft)}</strong></p>)}
      {!changes.length && <p className="mt-2">No change to current destinations.</p>}
      <p className="my-3">Updates the class list in Students and Academics. No pupil, attendance record or invoice is changed.</p>
      <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>{setOrder(plan.grades);setReset(true);}}>Use standard order</button>
        <button className={primary} disabled={!dirty || !order.length} onClick={()=>{
          if(window.confirm("Save this order for future promotions?\n"+(reset?"Standard order":order.join(" → "))))
            void save({action:"save_grade_order",previous:plan.previous,grades:plan.grades,order:draft},"Class order saved. No students moved.");
        }}>Save class order</button></div>
    </div>}
  </section>;
}

function Move({plan,teacher,source,choose,save}:{plan:Plan;teacher:boolean;source?:Source;choose:(id:string)=>void;save:Save}) {
  const [targetId,setTarget]=useState(source?.suggested || "");
  const [roster,setRoster]=useState<Pupil[]>();
  const [error,setError]=useState("");
  const [ids,setIds]=useState<string[]>([]);
  const [query,setQuery]=useState("");
  const [merge,setMerge]=useState(false);
  const [review,setReview]=useState<{revision:string;changed?:number;missing?:number}|null>(null);
  const [checking,setChecking]=useState(false);
  const [checkError,setCheckError]=useState("");
  const [sort,setSort]=useState("roll");
  const [only,setOnly]=useState(false);
  const graduating=targetId==="graduate";
  const repeat=targetId==="REPEAT_FAILED" || targetId==="REPEAT_OTHER" ? targetId : undefined;
  const target=source?.targets.find(t=>t.id===targetId);
  const destination=repeat ? (repeat==="REPEAT_FAILED"?"Repeat · Failed":"Repeat · Other") : graduating?"Graduated":target?.name;
  const seats=target?.capacity===undefined?undefined:Math.max(0,target.capacity-(target.count||0));
  const over=seats!==undefined && ids.length>seats;
  const occupied=!!target?.count;
  useEffect(()=>{
    if(!source) return;
    let live=true;
    post({action:"promotion_roster",fromClassroomId:source.id}).then(data=>{
      if(!live) return;
      if(data.session!==plan.session) setError("Session changed. Refresh to continue.");
      else setRoster(data.roster);
    }).catch(e=>{if(live)setError(e.message);});
    return ()=>{live=false;};
  },[source,plan.session]);
  const selected=new Set(ids);
  const shown=(roster||[]).filter(p=>review?selected.has(p.id):(!only||selected.has(p.id)) &&
    [p.user.name,p.rollNumber,p.admissionNo].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const value=(p:Pupil)=>sort==="name"?p.user.name:sort==="roll"?p.rollNumber||"~":p.admissionNo;
  shown.sort((a,b)=>value(a).localeCompare(value(b),"en",{numeric:true}));
  const eligible=shown.filter(p=>!p.moved);
  const left=(roster?.length||0)-(repeat?0:ids.length);
  const ready=!!destination && ids.length>0 && !over && (!occupied||merge);
  const payload = {repeat,studentIds:ids,fromClassroomId:source?.id,toClassroomId:target?.id||"",markGraduated:graduating,allowMerge:merge,expectedOrder:plan.previous,expectedSession:plan.session};
  async function check() {
    setChecking(true);
    setCheckError("");
    try {
      setReview(await post({action:"preview_promotion",...payload}));
    } catch(e) {setCheckError(e instanceof Error ? e.message : "Could not check the move.");}
    finally {setChecking(false);}
  }
  return <fieldset disabled={checking} className="min-w-0 space-y-5">
    <section className={card}>
      <h3 className="text-lg font-bold">1. Choose classes &amp; sections</h3>
      <div className="mt-4 grid min-w-0 items-center gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <label className="min-w-0 text-sm font-semibold">Current class · अभी की कक्षा
          <select aria-label="Current class" disabled={!!review||checking} value={source?.id||""} className={field} onChange={e=>choose(e.target.value)}>
            <option value="">Select a class and section</option>
            {plan.sources.map(r=><option key={r.id} value={r.id}>{sectionName(r)} ({r.count})</option>)}
          </select>
        </label>
        <ArrowRight className="mx-auto hidden text-indigo-500 md:mt-6 md:block"/>
        <label className="min-w-0 text-sm font-semibold">Destination · अगली कक्षा
          <select aria-label="Destination" className={field} value={targetId} disabled={!source||!!review||checking}
            onChange={e=>{setTarget(e.target.value);setMerge(false);setIds([]);setOnly(false);}}>
            <option value="">Choose destination</option>
            {source?.targets.map(t=><option key={t.id} value={t.id}>{sectionName(t)}{t.id===source.suggested?" ✓":""}{t.capacity!==undefined?" · "+Math.max(0,t.capacity-(t.count||0))+" seats":""}</option>)}
            {!teacher && <optgroup label="Other decisions">
              <option value="REPEAT_FAILED">Repeat · Failed final result</option>
              <option value="REPEAT_OTHER">Repeat · Other reason</option>
              <option value="graduate">Graduate · Leave school</option>
            </optgroup>}
          </select>
        </label>
      </div>
      {source && <p className="mt-4 rounded-xl bg-indigo-50 p-4 text-sm leading-6 text-indigo-950">
        {repeat?"Only record an approved final decision. Students remain active in this class and cannot be promoted again this session. Leave undecided students unselected.":
          graduating?"Selected students will leave the active register and have no classroom. Use only for students completing school.":
          !source.targets.length?teacher?"No single matching section. Ask the principal or owner.":"No next class found. Check Class order, create the next section in Academics, or graduate school leavers.":
          target?.id===source.suggested?"Suggested from the grade order and matching section. Check final results before selecting students.":
          "Choose the destination section yourself. Changing it clears your selection."}
      </p>}
    </section>
    {error && !destination && <p role="alert">{error}</p>}
    {source && destination && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className={card}>
        <h3 className="text-lg font-bold">{review?"Review every selected student":"2. Select students · विद्यार्थी चुनें"}</h3>
        {!review && <>
          <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
            <input type="search" className={field} placeholder="Name, roll or admission number" aria-label="Find pupil" value={query} onChange={e=>setQuery(e.target.value)}/>
            <select className={field} aria-label="Sort roster" value={sort} onChange={e=>setSort(e.target.value)}><option value="roll">Roll number</option><option value="name">Name</option><option value="adm">Admission no.</option></select>
          </div>
          <div className="my-3 flex flex-wrap items-center gap-4 text-sm font-semibold text-indigo-700">
            <button disabled={!eligible.length} onClick={()=>setIds([...new Set([...ids,...eligible.map(p=>p.id)])])}>Select visible ({eligible.length})</button>
            <button onClick={()=>{setIds([]);setOnly(false);}}>Clear all</button>
            <label className="flex items-center gap-2"><input type="checkbox" checked={only} onChange={e=>setOnly(e.target.checked)}/> Selected only</label>
          </div>
        </>}
        {!roster ? <p role="status">{error||"Loading students…"}</p> : !shown.length ? <p className="py-6 text-slate-500">{roster.length?"No matching students.":"No active students in this class."}</p> :
          <div className="mt-3 max-h-[55vh] divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200">
            {shown.map(p=><label key={p.id} className={"flex items-center gap-3 px-4 py-3 "+(selected.has(p.id)?"bg-indigo-50":"hover:bg-slate-50")}>
              {!review && <input type="checkbox" className="h-5 w-5 shrink-0 accent-indigo-700" disabled={p.moved} checked={selected.has(p.id)}
                onChange={e=>setIds(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/>}
              <span className="min-w-0 break-words"><strong>{p.user.name}</strong><span className="block text-sm text-slate-500">Roll {p.rollNumber||"—"} · {p.admissionNo}</span>
                {p.moved && <span className="text-sm text-amber-800">Decision recorded this session</span>}</span>
            </label>)}
          </div>}
      </section>
      <aside className={card+" space-y-4 xl:sticky xl:top-20"}>
        <h3 className="flex items-center gap-2 font-bold"><GraduationCap className="text-indigo-600"/>3. Review changes</h3>
        <p className="rounded-xl bg-slate-50 p-4 font-semibold">{source.name} → {destination}</p>
        <dl className="space-y-3 text-sm">
          {[["Selected",ids.length],["Staying in class",left],...(seats!==undefined?[["Available seats",seats],["After move",String((target?.count||0)+ids.length)+" / "+target?.capacity]]:[])].map(([label,n])=>
            <div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="font-bold">{n}</dd></div>)}
        </dl>
        {over && <p role="alert" className="text-sm text-rose-700">Select {ids.length-(seats||0)} fewer students or choose another section.</p>}
        {occupied && !review && <label className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950"><input className="h-5 w-5 shrink-0" type="checkbox" checked={merge} onChange={e=>setMerge(e.target.checked)}/>Join the {target?.count} students already in this section</label>}
        <p className="text-sm leading-6 text-slate-600">{repeat?"Class, attendance and fee rules stay unchanged.":graduating?"These students leave the active register. Existing bills and attendance stay on record.":"Existing bills and attendance stay on record. Future fees follow the new class. Unselected students stay here."}</p>
        {checkError && <p role="alert" className="text-sm text-rose-700">{checkError}</p>}
        {review && review.changed!==undefined && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <strong>Monthly fee review</strong>
          <p>Different billing terms · {review.changed}</p>
          <p>Missing fee rules · {review.missing}</p>
        </div>}
        {review && <button className={button+" w-full"} onClick={()=>setReview(null)}>Edit selection</button>}
        <button className={primary+" w-full"} disabled={!ready} onClick={()=>{
          if(!review){void check();return;}
          if(window.confirm(plan.session+" · "+source.name+" → "+destination+"\n"+(repeat?"Confirm this final result for "+ids.length+" students? They will stay in this class.":"Confirm moving "+ids.length+" students? "+left+" will remain."))){
            void save({action:"promote_class",...payload,revision:review.revision},
              repeat ? destination+" recorded for "+ids.length+" students in "+source.name+"." : ids.length+" moved from "+source.name+" to "+destination+".");
          }
        }}>{checking?"Checking…":review?(repeat?"Confirm repeat":graduating?"Confirm graduation":"Confirm promotion"):"Review selection"} ({ids.length})</button>
      </aside>
    </div>}
  </fieldset>;
}
