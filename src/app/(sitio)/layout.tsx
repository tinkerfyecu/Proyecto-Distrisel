import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { AnalyticsTracker } from "@/components/analytics-tracker";
import { SiteFooter } from "@/components/site-footer";
import { hasApiKey } from "@/lib/ai";
import { geminiDemoActivo } from "@/lib/asistente/gemini";
import { ChatWidget } from "@/components/chat/chat-widget";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/db";

/** Shell del sitio público: cabecera, pie y asistente virtual. */
export default async function SitioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, settings] = await Promise.all([
    getCurrentUser(),
    Promise.resolve(getSettings()),
  ]);

  return (
    <div className="flex min-h-screen flex-col">
      {/* `useSearchParams` obliga a un límite de Suspense; no pinta nada. */}
      <Suspense fallback={null}>
        <AnalyticsTracker />
      </Suspense>
      <SiteHeader user={user} />
      <main id="contenido" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      {settings.chatbot_enabled === "1" && (
        <ChatWidget
          assistantName={settings.chatbot_name || "Selva"}
          greeting={settings.chatbot_greeting || "¿En qué le puedo ayudar?"}
          iaDisponible={hasApiKey() || (geminiDemoActivo() && !user)}
          proveedorIA={geminiDemoActivo() && !user ? "gemini" : "anthropic"}
          user={
            user ? { name: user.name, email: user.email } : null
          }
        />
      )}
    </div>
  );
}
