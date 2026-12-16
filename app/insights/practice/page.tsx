import React, { Suspense } from 'react';
import InsightsPracticeClient from './InsightsPracticeClient';

export default function InsightsPracticePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-focus px-4 pt-20 text-center text-body-sm text-muted-foreground">
          Loading targeted questions…
        </div>
      }
    >
      <InsightsPracticeClient />
    </Suspense>
  );
}
