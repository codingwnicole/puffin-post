import { lazy, Suspense } from 'react';

export const lazyPage = (importFn: () => Promise<{ default: JSX.Element | React.ComponentType<any> }>) => {
  const Component = lazy(importFn);
  return (props: any) => (
    <Suspense fallback={null}>
      <Component {...props} />
    </Suspense>
  );
};
