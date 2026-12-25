export type Inquiry=Record<'name'|'email'|'company'|'phone'|'service'|'budget'|'details',string>;
export const limits={name:100,email:160,company:120,phone:40,service:120,budget:80,details:3000};
export function parseInquiry(get:(k:string)=>unknown,services:string[]):Inquiry|null{
 const d={} as Inquiry;
 for(const k of Object.keys(limits) as (keyof Inquiry)[]){const v=get(k);const s=typeof v==='string'?v.trim().slice(0,limits[k]):'';d[k]=k==='details'?s:s.replace(/[\r\n]+/g,' ');}
 const ok=d.name.length>=2&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(d.email)&&(!d.phone||/^\+?[0-9٠-٩ ()-]{6,}$/.test(d.phone))&&services.includes(d.service)&&d.details.length>=20;
 return ok?d:null;
}
const hits=new Map<string,number[]>();
export function limited(ip:string,now=Date.now(),max=5,windowMs=600_000){
 if(hits.size>5000)hits.clear();
 const recent=(hits.get(ip)||[]).filter(t=>now-t<windowMs);recent.push(now);hits.set(ip,recent);return recent.length>max;
}
