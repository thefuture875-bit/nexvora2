'use client';
import { useRef, useState } from 'react';
import type { Locale } from '@/lib/content';
import { getContent } from '@/lib/content';
export default function ContactForm({locale}:{locale:Locale}) {
  const c=getContent(locale).contact; const services=getContent(locale).servicesList;
  const [status,setStatus]=useState<'idle'|'sending'|'success'|'error'>('idle');
  const [code,setCode]=useState(0);
  const ar=locale==='ar';
  const reasons:Record<number,string>={400:ar?'راجع الحقول: وصف المشروع 20 حرفًا على الأقل، ورقم الهاتف أرقام فقط.':'Check the fields: details need at least 20 characters and the phone number digits only.',429:ar?'محاولات كثيرة أو سريعة. انتظر قليلًا ثم أعد المحاولة.':'Too many or too fast attempts. Wait a little and try again.',503:ar?'خدمة المراسلة غير مفعّلة بعد، ولم تُرسل رسالتك.':'The contact service is not set up yet, so your message was not sent.'};
  const started=useRef(Date.now());
  async function submit(e:React.FormEvent<HTMLFormElement>) { e.preventDefault(); setStatus('sending'); setCode(0); const form=e.currentTarget; const data=new FormData(form); data.set('locale',locale); data.set('elapsed',String(Date.now()-started.current));
    try { const res=await fetch('/api/contact',{method:'POST',body:data}); if(!res.ok){setCode(res.status);setStatus('error');return;} setStatus('success'); form.reset(); }
    catch { setStatus('error'); }
  }
  return <form className="contact-form" onSubmit={submit}>
    <div className="form-row"><label>{c.name}<input name="name" required minLength={2} maxLength={100} autoComplete="name" /></label><label>{c.email}<input name="email" type="email" dir="ltr" required maxLength={160} autoComplete="email" /></label></div>
    <div className="form-row"><label>{c.company}<input name="company" maxLength={120} autoComplete="organization" /></label><label>{c.phone}<input name="phone" type="tel" dir="ltr" maxLength={40} autoComplete="tel" /></label></div>
    <div className="form-row"><label>{c.service}<select name="service" required defaultValue=""><option value="" disabled>{c.choose}</option>{services.map(s=><option key={s.title} value={s.title}>{s.title}</option>)}</select></label><label>{c.budget}<input name="budget" maxLength={80} /></label></div>
    <label>{c.details}<textarea name="details" rows={6} required minLength={20} maxLength={3000}/></label>
    <label className="honeypot" aria-hidden="true">{c.honeypot}<input name="website" tabIndex={-1} autoComplete="off" /></label>
    <button className="button" type="submit" disabled={status==='sending'}>{status==='sending'?c.sending:c.send}</button>
    <p className="form-privacy">{c.privacy}</p>
    {status==='success'&&<p className="form-message success" role="status">{c.success}</p>}
    {status==='error'&&<p className="form-message error" role="alert">{reasons[code]||c.failure}</p>}
  </form>;
}
