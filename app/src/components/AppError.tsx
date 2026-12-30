import { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button';

/** A tab open across a deploy asks for chunks that are gone, and a reload fetches the new ones. */
export function AppError() {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background p-6 text-center text-foreground">
      <h1 className="text-2xl font-bold">This page didn&apos;t load</h1>
      <p className="max-w-md text-muted-foreground">
        The app may have updated since you opened it. Reload to try again.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button className="min-h-11" onClick={() => window.location.reload()}>Reload</Button>
        <Button asChild variant="outline" className="min-h-11">
          <a href="/">Home</a>
        </Button>
      </div>
    </div>
  );
}
