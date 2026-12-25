import type {MetadataRoute} from 'next';
import {getContent,locales,pageKeys} from '@/lib/content';
import {alternates,siteUrl} from '@/lib/seo';
export default function sitemap():MetadataRoute.Sitemap{
 const paths=['',...pageKeys.map(p=>`/${p}`),...getContent('en').projects.map(p=>`/work/${p.slug}`)];
 return locales.flatMap(l=>paths.map(path=>({url:`${siteUrl}/${l}${path}`,alternates:{languages:alternates(path)}})));
}
