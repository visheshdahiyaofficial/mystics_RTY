import type { Metadata } from 'next';
import Playground from './Playground';

export const metadata: Metadata = { title: 'NPC Playground · Smart NPC harness' };

export default function Page() {
  return <Playground />;
}
