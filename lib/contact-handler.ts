import {readLimited} from './body.ts';
import {parseInquiry} from './validate.ts';
export const MAX_BODY=25_000;
export type Smtp={host:string;port:number;secure:boolean;auth:{user:string;pass:string}};
export type Mail={from:string;to:string;replyTo:string;subject:string;text:string};
export type Deps={env:Record<string,string|undefined>;services:(l:'en'|'ar')=>string[];send:(s:Smtp,m:Mail)=>Promise<unknown>;isLimited:(ip:string)=>Promise<boolean>};
const clean=(v:FormDataEntryValue|null,max=3000)=>typeof v==='string'?v.trim().slice(0,max):'';

export async function handleContact(req:Request,{env,services,send,isLimited}:Deps):Promise<Response>{
  try{
    const origin=req.headers.get('origin'),host=req.headers.get('host');
    if(origin&&URL.parse(origin)?.host!==host)return Response.json({error:'Forbidden'},{status:403});
    // x-real-ip is set by Vercel; x-forwarded-for is the fallback for other proxies.
    const ip=req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0].trim()||'unknown';
    if(await isLimited(ip))return Response.json({error:'Too many requests.'},{status:429});
    const type=req.headers.get('content-type')||'';
    if(!/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(type))return Response.json({error:'Unsupported content type'},{status:415});
    const body=await readLimited(req,MAX_BODY);
    if(!body)return Response.json({error:'Request too large'},{status:413});
    let form:FormData;
    try{form=await new Response(body,{headers:{'content-type':type}}).formData();}catch{return Response.json({error:'Invalid form data'},{status:400});}
    if([...form.values()].some(v=>typeof v!=='string'))return Response.json({error:'File uploads are not accepted'},{status:400});
    if(clean(form.get('website'),200))return Response.json({ok:true}); // honeypot
    if(!(Number(form.get('elapsed'))>=3000))return Response.json({error:'Please try again.'},{status:429});
    const locale=form.get('locale')==='ar'?'ar':'en';
    const data=parseInquiry(k=>form.get(k),services(locale));
    if(!data)return Response.json({error:'Please check the required fields.'},{status:400});
    const {name,email,company,phone,service,budget,details}=data;
    const {SMTP_HOST,SMTP_PORT,SMTP_SECURE,SMTP_USER,SMTP_PASS,CONTACT_TO,CONTACT_FROM}=env;
    if(!SMTP_HOST||!SMTP_PORT||!SMTP_USER||!SMTP_PASS||!CONTACT_TO||!CONTACT_FROM)return Response.json({error:'Contact service is not configured.'},{status:503});
    const subject=`NEXVORA project inquiry — ${name}`;
    const text=[`Name: ${name}`,`Email: ${email}`,`Company: ${company||'-'}`,`Phone: ${phone||'-'}`,`Service: ${service}`,`Budget: ${budget||'-'}`,`Language: ${locale}`,'',`Project details:\n${details}`].join('\n');
    await send({host:SMTP_HOST,port:Number(SMTP_PORT),secure:SMTP_SECURE==='true',auth:{user:SMTP_USER,pass:SMTP_PASS}},{from:CONTACT_FROM,to:CONTACT_TO,replyTo:email,subject,text});
    return Response.json({ok:true});
  }catch(error){console.error('Contact form error:',error instanceof Error?error.message:'unknown');return Response.json({error:'Unable to process inquiry.'},{status:500});}
}
