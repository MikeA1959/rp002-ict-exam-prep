import './globals.css';

export const metadata = {
  title: 'RP002 - ICT Exam Prep',
  description: 'RP002_ICT_Exam_Prep proof-of-concept exam simulator (CISSP and Claude Certified Architect - Foundations), running on Next.js / Vercel.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-AU">
      <body>{children}</body>
    </html>
  );
}
