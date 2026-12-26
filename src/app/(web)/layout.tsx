import { ROUTES } from "@/lib/routes"
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "@/styles/globals.css";
import Navbar from "@/components/v2/navbar";
import Footer from "@/components/footer";
import { hasSuperAdmin } from "@/lib/setup";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { fetchWorkspaceNav } from "@/app/action/workspace-settings";
import { getServerTranslations } from "@/lib/i18n/server";

//eslint-disable-next-line @typescript-eslint/no-unused-vars
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

//eslint-disable-next-line @typescript-eslint/no-unused-vars
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const dynamic = "force-dynamic"

/** Builds the web section's default title and description, with the description in the visitor's locale. */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslations();
  return {
    title: "AevumFlow",
    description: t("media.site.description"),
  };
}

/** Main web layout that redirects to `/setup` until a super admin exists, then renders the v2 navbar, page content, and footer. */
export default async function WebLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  if (!(await hasSuperAdmin())) {
    redirect(ROUTES.setup);
  }

  const session = await getServerSession(authOptions).catch(() => null);
  const initialNav = session?.user ? await fetchWorkspaceNav().catch(() => null) : null;

  return (
    <>
      <div className="fixed inset-0 -z-10 h-full w-full bg-background bg-[linear-gradient(to_right,hsl(var(--muted))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--muted))_1px,transparent_1px)] bg-size-[4rem_4rem]"></div>
      <Navbar initialSignedIn={Boolean(session?.user)} initialNav={initialNav} />
      <div className="flex-1 container mx-auto px-4 sm:px-6 lg:px-8 relative">
        {children}
      </div>
      <Footer />
    </>
  );
}
