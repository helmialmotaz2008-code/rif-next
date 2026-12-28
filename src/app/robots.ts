import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
 return {rules:{userAgent:'*',allow:'/'},sitemap:'https://rif-next.vercel.app/sitemap.xml'};
}
