import type {Metadata} from 'next';
import type {Locale} from './content';
export const siteUrl=(process.env.NEXT_PUBLIC_SITE_URL||(process.env.VERCEL_PROJECT_PRODUCTION_URL?`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`:'http://localhost:3000')).replace(/\/$/,'');
export const alternates=(path:string)=>({en:`${siteUrl}/en${path}`,ar:`${siteUrl}/ar${path}`,'x-default':`${siteUrl}/en${path}`});
export function meta(locale:Locale,path:string,title:string,description:string):Metadata{
 const url=`${siteUrl}/${locale}${path}`;
 return {title,description,alternates:{canonical:url,languages:alternates(path)},openGraph:{type:'website',siteName:'NEXVORA',title:`${title} | NEXVORA`,description,url,locale:locale==='ar'?'ar_AR':'en_US',images:['/og']},twitter:{card:'summary_large_image'}};
}
