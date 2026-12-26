import {meta} from '@/lib/seo';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {getContent,isLocale,locales,pageKeys,type PageKey} from '@/lib/content';
import SectionTitle from '@/components/SectionTitle';
import ServiceGrid from '@/components/ServiceGrid';
import ProjectGrid from '@/components/ProjectGrid';
import ContactForm from '@/components/ContactForm';
export const dynamicParams = true;

export function generateStaticParams(){return locales.flatMap(locale=>pageKeys.map(page=>({locale,page})));}
export async function generateMetadata({params}:{params:Promise<{locale:string;page:string}>}):Promise<Metadata>{const {locale,page}=await params;if(!isLocale(locale)||!pageKeys.includes(page as PageKey))return {};const c=getContent(locale),key=page as PageKey;return meta(locale,`/${page}`,c.nav[key],c[key].intro);}
export default async function ContentPage({params}:{params:Promise<{locale:string;page:string}>}){const {locale,page}=await params;if(!isLocale(locale)||!pageKeys.includes(page as PageKey))notFound();const c=getContent(locale);const key=page as PageKey;
if(key==='about')return <main className="page-main"><section className="page-hero container"><SectionTitle as="h1" eyebrow="NEXVORA" title={c.about.title} description={c.about.intro}/></section><section className="section container"><div className="card-grid three-grid"><article className="info-card"><span className="eyebrow">01</span><h2>{c.about.visionTitle}</h2><p>{c.about.vision}</p></article><article className="info-card"><span className="eyebrow">02</span><h2>{c.about.missionTitle}</h2><p>{c.about.mission}</p></article><article className="info-card"><span className="eyebrow">03</span><h2>{c.about.valuesTitle}</h2><ul>{c.about.values.map(x=><li key={x}>{x}</li>)}</ul></article></div></section></main>;
if(key==='services')return <main className="page-main"><section className="page-hero container"><SectionTitle as="h1" eyebrow={locale==='ar'?'قدراتنا':'CAPABILITIES'} title={c.services.title} description={c.services.intro}/></section><section className="section container"><ServiceGrid locale={locale}/><aside className="notice"><strong>{c.services.noteTitle}</strong><p>{c.services.note}</p></aside></section></main>;
if(key==='portfolio')return <main className="page-main"><section className="page-hero container"><SectionTitle as="h1" eyebrow={locale==='ar'?'مفاهيم مختارة':'SELECTED CONCEPTS'} title={c.portfolio.title} description={c.portfolio.intro}/></section><section className="section container"><ProjectGrid locale={locale}/></section></main>;
return <main className="page-main"><section className="page-hero container"><SectionTitle as="h1" eyebrow={locale==='ar'?'تواصل معنا':'GET IN TOUCH'} title={c.contact.title} description={c.contact.intro}/></section><section className="section container contact-layout"><div className="contact-aside"><span className="eyebrow">NEXVORA</span><h2>{locale==='ar'?'كل مشروع يبدأ بحوار واضح.':'Every project starts with a clear conversation.'}</h2><p>{locale==='ar'?'املأ النموذج وسنستخدم التفاصيل لفهم احتياجك.':'Use the form to tell us what you need. We will use these details to understand your inquiry.'}</p>{process.env.NEXT_PUBLIC_CONTACT_EMAIL&&<p><a href={`mailto:${process.env.NEXT_PUBLIC_CONTACT_EMAIL}`} dir="ltr">{process.env.NEXT_PUBLIC_CONTACT_EMAIL}</a></p>}</div><ContactForm locale={locale}/></section></main>;
}
