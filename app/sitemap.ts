import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// /sitemap.xml: halaman hitung mundur + halaman daftar game. Game sendiri
// dibuka lewat ?game=<id> di halaman utama, jadi tidak punya URL terpisah.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/games`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
  ];
}
