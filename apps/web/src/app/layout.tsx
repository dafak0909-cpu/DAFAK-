import type { Metadata } from "next";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
export const metadata: Metadata = { title: "دفعك | DAFAK", description: "إدارة أعمالك وحساباتك التجارية بسهولة | Manage your business with clarity" };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) { return <html lang="ar" dir="rtl"><body><ServiceWorkerRegister />{children}</body></html>; }
