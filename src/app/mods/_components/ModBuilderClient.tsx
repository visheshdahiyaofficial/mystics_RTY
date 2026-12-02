'use client';

import dynamic from 'next/dynamic';

// The builder keeps drafts in localStorage, so render it only in the browser.
const ModBuilder = dynamic(() => import('./ModBuilder'), {
  ssr: false,
  loading: () => <p className="p-8 text-sm text-zinc-500">Loading Mod Builder…</p>,
});

export default function ModBuilderClient() {
  return <ModBuilder />;
}
