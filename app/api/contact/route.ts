import nodemailer from 'nodemailer';
import {getContent} from '@/lib/content';
import {handleContact} from '@/lib/contact-handler';
import {isLimited} from '@/lib/rate-limit';
export const runtime='nodejs';
export function POST(req:Request){
  return handleContact(req,{
    env:process.env,
    services:l=>getContent(l).servicesList.map(x=>x.title),
    isLimited:ip=>isLimited(ip),
    send:(smtp,mail)=>nodemailer.createTransport({...smtp,connectionTimeout:10_000,greetingTimeout:10_000,socketTimeout:15_000,disableFileAccess:true,disableUrlAccess:true}).sendMail(mail),
  });
}
