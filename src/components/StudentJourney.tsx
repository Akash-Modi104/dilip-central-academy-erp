"use client";

import {useState} from "react";
import {ArrowUpRight, BookOpen, GraduationCap, MapPin, Repeat2, School} from "lucide-react";
import {formatDate, todayISO} from "@/lib/format";

type Milestone = {id:string; kind:string; session:string; fromClass:string; toClass:string|null; movedAt:string};
type Profile = {id:string; name:string; admissionNo:string; admissionDate:string|null; enrollmentStatus:string; classroom?:{name:string}|null; movements:Milestone[]};
const titles:Record<string,string>={
  ADMITTED:"Joined school", IMPORTED:"Register imported", PROMOTED:"Promoted", GRADUATED:"Graduated",
  REPEAT_FAILED:"Repeated class · Failed final result", REPEAT_OTHER:"Repeated class · Other reason",
  REASSIGNED:"Class or section changed", STATUS_ACTIVE:"Reactivated", STATUS_PENDING:"Enrollment pending",
  STATUS_WITHDRAWN:"Withdrawn", STATUS_GRADUATED:"Graduated", STATUS_TC_ISSUED:"Transfer certificate issued",
  TC_ISSUED:"Transfer certificate issued", TC_REVOKED:"Transfer certificate revoked",
};

export function journeyRows(p:Profile) {
  const entries = [...(p.movements || [])];
  if(p.admissionDate && !entries.some(m=>m.kind.endsWith("ADMITTED") || m.kind==="IMPORTED"))
    entries.push({id:"joined",kind:"ADMITTED",movedAt:p.admissionDate,fromClass:"",toClass:null,session:""});
  return entries.sort((a,b)=>a.movedAt.localeCompare(b.movedAt)).map(m=>{
    const kind=m.kind==="LEGACY"?(m.toClass?"PROMOTED":"GRADUATED"):m.kind.replace(/^REGISTER_/,"");
    const detail=kind.startsWith("REPEAT") ? m.fromClass+" · Stayed in the same class" :
      [m.fromClass,m.toClass].filter(Boolean).join(" → ") || "Joining class not recorded";
    return {...m,kind,title:titles[kind] || "School record",detail,paper:m.kind.startsWith("REGISTER_")};
  });
}

export function StudentJourney({student,owner,reload}:{student:Profile;owner:boolean;reload:()=>void}) {
  const events=journeyRows(student);
  const [expanded,setExpanded]=useState(false);
  const visible=expanded?events:events.slice(-3);
  return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-indigo-950 to-indigo-800 px-5 py-5 text-white">
      <div><h3 className="flex items-center gap-2 text-lg font-bold"><BookOpen size={20}/> School journey</h3>
        <p className="mt-1 text-sm text-indigo-100">विद्यार्थी का सफ़र · {student.admissionNo}</p></div>
      <div className="text-sm"><p>{student.admissionDate?"Joined "+formatDate(student.admissionDate):"Joining date not recorded"}</p>
        <p>{events.filter(e=>e.kind==="PROMOTED").length} promotions · {events.filter(e=>e.kind.startsWith("REPEAT")).length} repeats</p></div>
    </div>
    <div className="p-5">
      {events.length>3 && <button className="mb-4 text-sm font-bold text-indigo-700" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {expanded?"Show latest 3":"Show complete history ("+events.length+")"}</button>}
      <ol className="relative space-y-4 before:absolute before:inset-y-4 before:left-[19px] before:w-0.5 before:bg-indigo-100">
        {visible.map((e,i)=>{
          const repeat=e.kind.startsWith("REPEAT");
          const Icon=repeat?Repeat2:e.kind==="ADMITTED"?School:e.kind==="GRADUATED"?GraduationCap:ArrowUpRight;
          return <li key={e.id} className="journey-step relative flex items-start gap-3" style={{animationDelay:i*45+"ms"}}>
            <span className={"grid h-10 w-10 shrink-0 place-items-center rounded-full ring-4 ring-white "+(repeat?"bg-amber-100 text-amber-800":"bg-indigo-100 text-indigo-700")}><Icon size={20}/></span>
            <div className="min-w-0 flex-1 rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="flex flex-wrap justify-between gap-1"><strong className="text-sm text-slate-900">{e.title}</strong>
                <time dateTime={e.movedAt} className="text-xs font-medium text-slate-600">{formatDate(e.movedAt)} {e.session && " · "+e.session}</time></div>
              <p className="mt-1 break-words text-sm text-slate-700">{e.detail}</p>
              {e.paper && <p className="mt-1 text-xs font-medium text-indigo-700">Paper register</p>}
            </div>
          </li>;
        })}
        <li className="relative flex items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-teal-700 text-white ring-4 ring-white"><MapPin size={20}/></span>
          <div className="text-sm text-teal-900"><strong>Current record</strong><p>{student.classroom?.name || "No classroom"} · {student.enrollmentStatus.replaceAll("_"," ")}</p></div></li>
      </ol>
      <p className="mt-4 text-xs text-slate-500">Only recorded decisions are shown. Exam marks alone do not decide promotion.</p>
      {owner && <RegisterEntry student={student} reload={reload}/>}
    </div>
  </section>;
}

function RegisterEntry({student,reload}:{student:Profile;reload:()=>void}) {
  const [kind,setKind]=useState("PROMOTED");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const input="mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2.5";
  return <details className="mt-4 border-t border-slate-100 pt-4 text-sm">
    <summary className="cursor-pointer font-semibold text-indigo-700">Add past record from paper register</summary>
    <p className="my-3 leading-6">Use the original date. April to March determines the session. This entry leaves current class and bills unchanged.</p>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{
      e.preventDefault();
      const values=Object.fromEntries(new FormData(e.currentTarget));
      if(busy || !confirm("Add permanent "+titles[kind]+" record for "+student.name+" ("+student.admissionNo+") on "+values.date+"?"))return;
      setBusy(true);setError("");
      try {
        const res=await fetch("/api/profiles",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...values,kind,studentId:student.id})});
        const data=await res.json();
        if(res.ok) reload(); else setError(data.error || "Could not save.");
      } catch {setError("Reload the profile to check the record before retrying.");}
      finally {setBusy(false);}
    }}>
      <label>Event<select className={input} value={kind} onChange={e=>setKind(e.target.value)}>
        <option value="PROMOTED">Promotion</option><option value="REPEAT_FAILED">Repeat · Failed</option>
        <option value="REPEAT_OTHER">Repeat · Other</option>
        {!student.movements.some(m=>m.kind.endsWith("ADMITTED")) && <option value="ADMITTED">Joining details</option>}
      </select></label>
      <label className="min-w-0">Event date<input name="date" type="date" required min="1900-04-01" max={todayISO()} className={input}/></label>
      <label>Class and section<input name="origin" maxLength={100} required pattern=".*\S.*" className={input}/></label>
      {kind==="PROMOTED" && <label>Promoted to<input name="destination" maxLength={100} required pattern=".*\S.*" className={input}/></label>}
      {error && <p role="alert" className="text-rose-700 sm:col-span-2">{error}</p>}
      <button disabled={busy} className="rounded-lg bg-indigo-700 px-4 py-3 font-semibold text-white sm:col-span-2">Save register entry</button>
    </form>
  </details>;
}
