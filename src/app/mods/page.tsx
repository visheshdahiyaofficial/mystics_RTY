import type { Metadata } from 'next';
import ModBuilder from './_components/ModBuilderClient';

export const metadata: Metadata = {
  title: 'Mod Builder · Smart NPC',
  description: 'Design Smart NPC personas for existing games and export a mod config.',
};

export default function ModsPage() {
  return <ModBuilder />;
}
