import { Construction } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';

export interface PlaceholderScreenProps {
  ticket: string;
  summary: string;
}

/** Stands in for a screen until its own ticket lands, so navigation is walkable end to end. */
export function PlaceholderScreen({ ticket, summary }: PlaceholderScreenProps) {
  return (
    <Card>
      <EmptyState
        icon={<Construction className="h-5 w-5" />}
        title={`${ticket} — not built yet`}
        description={summary}
      />
    </Card>
  );
}
