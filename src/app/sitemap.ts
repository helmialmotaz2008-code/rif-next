import type { MetadataRoute } from 'next';
export default function sitemap(): MetadataRoute.Sitemap {
 const base='https://rif-next.vercel.app';
 const routes=['','about','contact','privacy','terms','copyright'];
 return routes.map(route=>({url:route?base+'/'+route:base,lastModified:new Date(),changeFrequency:route?'monthly':'weekly',priority:route?0.6:1}));
}
