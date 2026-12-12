import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Dilip Central Academy — Mandu, Ramgarh | School ERP",
  description:
    "Dilip Central Academy (Mandu, Ramgarh, Jharkhand) School Management ERP for admissions, UDISE+, itemized fees, transport billing, attendance, exams, certificates, and payroll.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900">
        {children}
      </body>
    </html>
  );
}
