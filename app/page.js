'use client';
import dynamic from 'next/dynamic';

// Loaded client-side only: the app leans on localStorage for pause/resume and
// used-question tracking, which has no meaningful server-rendered equivalent.
const ExamApp = dynamic(() => import('./components/ExamApp'), { ssr: false });

export default function Page() {
  return <ExamApp />;
}
