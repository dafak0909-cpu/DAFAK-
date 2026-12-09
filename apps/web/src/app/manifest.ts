export const dynamic = "force-static";
import type { MetadataRoute } from "next";
export default function manifest():MetadataRoute.Manifest{return {name:"دفعك | DAFAK",short_name:"DAFAK",description:"إدارة أعمالك وحساباتك التجارية",start_url:"/",display:"standalone",background_color:"#f5f7f8",theme_color:"#147D64",lang:"ar",dir:"rtl",icons:[{src:"/icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any"}]};}
