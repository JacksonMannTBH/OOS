import { AppBadge } from "@/components/AppBadge";
import { SettingsHomeButton } from "@/components/SettingsHomeButton";

export default function TabsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <div id="main-content">{children}</div>
      <SettingsHomeButton />
      <AppBadge />
    </>
  );
}
