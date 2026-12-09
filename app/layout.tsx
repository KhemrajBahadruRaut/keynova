import type { Metadata } from "next";
import { FeedbackProvider } from "@/components/ui/FeedbackProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "KeyNova Group | Massachusetts Real Estate",
  description: "Find your next home with KeyNova Group. Explore Massachusetts properties, connect with local agents, and get expert guidance on buying and selling.",
  icons: {
    icon: [
      {
        url: "/favicon-light.png",
        type: "image/png",
        sizes: "256x256",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/favicon-dark.png",
        type: "image/png",
        sizes: "256x256",
        media: "(prefers-color-scheme: dark)",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      data-coolstyles-extension="installed"
      data-coolstyles-extension-version="1.9.2"
    >
      <body className="min-h-full flex flex-col">
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
